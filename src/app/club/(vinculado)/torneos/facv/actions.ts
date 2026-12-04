"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { avisar } from "@/lib/avisos/enviar";
import { esJunta } from "@/lib/auth/es-admin";
import { sesionVerificada } from "@/lib/auth/sesion";
import { formatearRangoFechas } from "@/lib/torneos/fechas";
import { leerEvento } from "@/lib/coches/evento";
import {
  aplicar,
  avisarDeCoches,
  leerEstado,
  nombreDeEvento,
  refrescarEvento,
} from "@/lib/coches/servidor";
import {
  efectosDeCambiarAsistencia,
  puedeCambiarAsistencia,
  type Asistencia,
} from "@/lib/torneos/coches";

// Acciones de los torneos de fuera: la asistencia ("¿vas?") y crear/borrar torneos a
// mano. Las de COCHES (ofrecer, apuntarse, bajarse, quitar) están en
// `club/(vinculado)/coches/actions.ts`, comunes a torneos y jornadas; lo que tocan la
// base, compartido con la asistencia, en `src/lib/coches/servidor.ts`.

type Resultado = { error?: string };

const ASISTENCIAS: Asistencia[] = ["voy", "no_voy", "duda"];

/**
 * Avisa al club de que **alguien ha abierto plan** para un torneo.
 *
 * Un torneo del calendario de la FACV es invisible hasta que el primer socio dice
 * que va; ese momento es el que interesa contar, porque es cuando el resto puede
 * sumarse y organizar los coches. Del segundo en adelante no se avisa: sería
 * ruido y la gente silenciaría las notificaciones.
 *
 * Nunca hace fallar la operación: la asistencia ya está guardada aunque el push
 * no salga.
 */
async function avisarPrimerApuntado(
  tournamentId: string,
  quienId: string
): Promise<void> {
  try {
    const admin = createAdminClient();
    const [{ data: asistencias }, { data: torneo }] = await Promise.all([
      admin
        .from("tournament_attendance")
        .select("player_id, estado")
        .eq("tournament_id", tournamentId)
        .in("estado", ["voy", "duda"]),
      admin
        .from("tournaments")
        .select("nombre, fecha_inicio, fecha_fin, lugar, de_interes")
        .eq("id", tournamentId)
        .single(),
    ]);

    // Solo si es el primero, y solo si el torneo no estaba ya en la lista del
    // club por decisión del admin (en ese caso ya se avisó al marcarlo).
    const otros = (asistencias ?? []).filter((a) => a.player_id !== quienId);
    if (otros.length > 0 || !torneo || torneo.de_interes) return;

    const { data: yo } = await admin
      .from("players")
      .select("nombre")
      .eq("id", quienId)
      .single();

    const { data: perfiles } = await admin
      .from("profiles")
      .select("id")
      .not("player_id", "is", null)
      .neq("player_id", quienId);
    const ids = (perfiles ?? []).map((p) => p.id);
    if (ids.length === 0) return;

    await avisar(ids, {
      tipo: "torneo_primer_apuntado",
      titulo: `${yo?.nombre ?? "Un socio"} va a un torneo`,
      cuerpo: `${torneo.nombre}, ${formatearRangoFechas(torneo.fecha_inicio, torneo.fecha_fin)}${torneo.lugar ? ` en ${torneo.lugar}` : ""}. ¿Te apuntas?`,
      url: `/club/torneos/facv/${tournamentId}`,
    });
  } catch {
    // Silencio a propósito: ver comentario de arriba.
  }
}

// ---------------------------------------------------------------------------
// Acciones
// ---------------------------------------------------------------------------

/**
 * "¿Vas a este torneo?". Pasar a `no_voy` libera la plaza de coche que tuviera y
 * avisa al conductor (regla 3 de la spec).
 */
export async function marcarAsistencia(
  tournamentId: string,
  estado: Asistencia
): Promise<Resultado> {
  if (!ASISTENCIAS.includes(estado)) return { error: "Estado no válido" };
  // `sesionVerificada()` (pregunta a Supabase si la sesión sigue viva): esto escribe.
  const sesion = await sesionVerificada();
  if (!sesion?.playerId) return { error: "No tienes una ficha vinculada" };
  const yo = { playerId: sesion.playerId };

  const valido = leerEvento({ tipo: "torneo", id: tournamentId });
  if (!valido) return { error: "Ese torneo no existe." };
  const evento = { tipo: "torneo" as const, id: valido.id };

  const estadoTorneo = await leerEstado(evento);

  // Un conductor con pasajeros no puede escurrirse diciendo que no va: tiene que
  // borrar su coche a propósito, para que sus pasajeros se enteren.
  const permiso = puedeCambiarAsistencia(yo.playerId, estado, estadoTorneo);
  if (!permiso.puede) {
    return {
      error: `Llevas ${permiso.pasajeros} ${permiso.pasajeros === 1 ? "pasajero" : "pasajeros"} en tu coche. Bórralo primero para que puedan buscar sitio en otro.`,
    };
  }

  const { cambios, avisos } = efectosDeCambiarAsistencia(yo.playerId, estado, estadoTorneo);

  const error = await aplicar(cambios, evento);
  if (error) return { error };

  await avisarDeCoches(avisos, evento, await nombreDeEvento(evento));
  // Si acaba de abrir plan donde no había nadie, se lo cuenta al club.
  if (estado === "voy" || estado === "duda") {
    await avisarPrimerApuntado(tournamentId, yo.playerId);
  }
  // LA PORTADA TAMBIÉN SE REHACE, y por eso está aquí: desde el 2026-08-13 enseña los
  // torneos con gente apuntada, así que decir "voy" cambia lo que ve todo el club, no
  // solo esta pantalla.
  //
  // NO se escribe ninguna marca `de_interes` al apuntarse, y hubo un intento fallido
  // de hacerlo ese mismo día: la lista de Torneos ya calcula "esto interesa" de las
  // asistencias justamente para que no se quede encendido cuando el último se baja
  // (ver la cabecera de `torneos/facv/page.tsx`). Escribir la marca resucitaba ese
  // problema y, con la portada contando gente, no aportaba nada.
  revalidatePath("/club");
  refrescarEvento(evento);
  return {};
}

/**
 * Crea un torneo que no está en el calendario oficial de la FACV: amistosos,
 * torneos de otras federaciones, cosas puntuales.
 *
 * Permitido a **junta y admin**, no a cualquier socio: es raro que haga falta
 * —los 147 del calendario oficial ya están importados— y así la lista no se llena
 * de entradas duplicadas o mal escritas que alguien tenga que limpiar. Para ir a
 * un torneo del calendario no hace falta crear nada: basta decir que vas.
 */
export async function crearTorneoManual(datos: {
  nombre: string;
  fechaInicio: string;
  fechaFin?: string;
  lugar?: string;
  organizador?: string;
}): Promise<Resultado> {
  if (!(await esJunta())) return { error: "No autorizado" };

  const nombre = datos.nombre.trim();
  if (!nombre) return { error: "Ponle un nombre al torneo." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datos.fechaInicio)) {
    return { error: "La fecha de inicio no es válida." };
  }
  const fechaFin = datos.fechaFin?.trim() || datos.fechaInicio;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaFin)) {
    return { error: "La fecha de fin no es válida." };
  }
  if (fechaFin < datos.fechaInicio) {
    return { error: "El torneo no puede acabar antes de empezar." };
  }

  // Quién lo crea se guarda para que pueda deshacerlo él mismo (`borrarTorneoManual`).
  // La sesión hace falta aquí y no solo el `esJunta()` de arriba, que no dice quién es.
  const sesion = await sesionVerificada();

  const admin = createAdminClient();
  const { error } = await admin.from("tournaments").insert({
    nombre,
    fecha_inicio: datos.fechaInicio,
    fecha_fin: fechaFin,
    lugar: datos.lugar?.trim() || null,
    organizador: datos.organizador?.trim() || null,
    origen: "manual",
    creado_por: sesion?.userId ?? null,
    // Un torneo que alguien se toma la molestia de crear a mano es, por
    // definición, uno al que el club va: aparece en la lista desde el principio
    // sin esperar a que nadie se apunte.
    de_interes: true,
  });
  if (error) return { error: error.message };

  revalidatePath("/club/torneos/facv");
  revalidatePath("/club/admin/torneos");
  revalidatePath("/club");
  return {};
}

/**
 * Borra un torneo creado a mano. Lo puede borrar QUIEN LO CREÓ (y cualquier admin).
 *
 * POR QUÉ EXISTE (pedido del propietario, 2026-08-11): borrar un torneo solo se podía
 * desde el panel de admin, escondido dentro del formulario de editar, y solo siendo
 * admin. Quien se equivocaba al crearlo no podía deshacerlo desde donde lo había
 * creado. Un torneo mal escrito o de prueba lo ve todo el club en su lista, así que
 * el arreglo tiene que estar a mano.
 *
 * LOS DEL CALENDARIO DE LA FACV NO SE BORRAN, y no es una cuestión de permisos: los
 * trae la sincronización semanal, así que borrar uno lo haría reaparecer el viernes.
 * Para quitarlo de la lista está el interruptor "de interés" del panel de admin.
 *
 * Se lleva por delante las asistencias y los coches del torneo (cascada de la 0010).
 * Es lo correcto —sin torneo no hay a dónde ir— y es lo que hace que quien lo borra
 * tenga que ver antes cuánta gente hay apuntada, que es trabajo de la pantalla.
 */
export async function borrarTorneoManual(tournamentId: string): Promise<Resultado> {
  const sesion = await sesionVerificada();
  if (!sesion?.esJunta) return { error: "No autorizado" };

  const admin = createAdminClient();
  const { data: torneo } = await admin
    .from("tournaments")
    .select("id, origen, creado_por")
    .eq("id", tournamentId)
    .maybeSingle();
  if (!torneo) return { error: "Ese torneo ya no existe." };

  if (torneo.origen !== "manual") {
    return {
      error:
        "Este torneo viene del calendario de la FACV: no se borra, se sincroniza solo. Quítale 'de interés' desde el panel.",
    };
  }
  // `creado_por` es null en los torneos creados antes de la 0038: esos solo los borra
  // un admin, porque no hay forma de saber de quién eran.
  if (!sesion.esAdmin && torneo.creado_por !== sesion.userId) {
    return { error: "Solo puede borrarlo quien lo creó." };
  }

  const { error } = await admin.from("tournaments").delete().eq("id", tournamentId);
  if (error) return { error: error.message };

  revalidatePath("/club/torneos/facv");
  revalidatePath("/club/admin/torneos");
  revalidatePath("/club");
  return {};
}
