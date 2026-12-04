import "server-only";
import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerSupabase } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { avisar } from "@/lib/avisos/enviar";
import { nombreVisible } from "@/lib/club/nombre-socio";
import { formatearFechaMadrid } from "@/lib/fecha-madrid";
import { etiquetaJornada } from "@/lib/convocatorias/avisos";
import { avisoCocheNuevo, avisoDeCoche } from "./avisos";
import { columnaDeEvento, type Evento } from "./evento";
import {
  asistenciasDeJornada,
  destinatariosCocheNuevo,
  limpiezaTrasPublicar,
  participantesDeJornada,
  type CuentaConFicha,
  type JornadaParaCoches,
} from "./jornada";
import type { Asistencia, Aviso, Cambio, Estado } from "@/lib/torneos/coches";

/**
 * Lo que tocan la base de las acciones de coches, compartido por los torneos
 * (`torneos/facv/actions.ts`, la asistencia) y por las acciones de coches
 * (`coches/actions.ts`, torneos y jornadas). Vive aquí y no en un fichero "use server"
 * porque allí TODA exportación sería una acción llamable desde el navegador.
 *
 * NINGUNA función de aquí comprueba permisos: lo hace la acción que la llama, antes.
 */

type Cliente = SupabaseClient;

async function clienteDeUsuario(): Promise<Cliente> {
  return (await createServerSupabase()) as unknown as Cliente;
}

/** Una jornada vista desde los coches: reglas (`JornadaParaCoches`) + lo que hace falta para nombrarla. */
export type InfoJornada = {
  jornada: JornadaParaCoches;
  teamId: string;
  equipoNombre: string;
  rival: string;
  fechaHora: string | null;
};

/**
 * Lee la jornada, su convocatoria PUBLICADA y los capitanes del equipo. Con el cliente
 * de usuario basta (la RLS deja a cualquier vinculado leer jornadas, convocatorias
 * publicadas y capitanes); la limpieza tras publicar pasa el admin.
 */
export async function leerJornadaParaCoches(
  matchId: string,
  cliente?: Cliente
): Promise<InfoJornada | null> {
  const db = cliente ?? (await clienteDeUsuario());
  const { data: match } = await db
    .from("matches")
    .select("id, team_id, es_local, estado, rival, fecha_hora, teams(nombre)")
    .eq("id", matchId)
    .maybeSingle();
  if (!match) return null;

  const [{ data: lineup }, { data: capitanes }] = await Promise.all([
    db
      .from("lineups")
      .select("id, lineup_boards(player_id)")
      .eq("match_id", matchId)
      .eq("estado", "publicada")
      .maybeSingle(),
    db.from("team_captains").select("player_id").eq("team_id", match.team_id),
  ]);

  const equipo = match.teams as unknown as { nombre: string } | { nombre: string }[] | null;
  const equipoNombre = (Array.isArray(equipo) ? equipo[0]?.nombre : equipo?.nombre) ?? "Equipo";
  const tableros = (lineup?.lineup_boards ?? []) as unknown as { player_id: string }[];

  return {
    jornada: {
      esLocal: Boolean(match.es_local),
      estado: match.estado as string,
      convocados: lineup ? tableros.map((t) => t.player_id) : null,
      capitanes: (capitanes ?? []).map((c) => c.player_id as string),
    },
    teamId: match.team_id as string,
    equipoNombre,
    rival: match.rival as string,
    fechaHora: (match.fecha_hora as string | null) ?? null,
  };
}

/** "Fomento de Gandia B @ Alzira (09 de enero)": igual que los avisos de convocatoria. */
export function nombreDeJornada(info: InfoJornada): string {
  return etiquetaJornada({
    equipoNombre: info.equipoNombre,
    esLocal: info.jornada.esLocal,
    rival: info.rival,
    fechaTexto: info.fechaHora
      ? formatearFechaMadrid(info.fechaHora, { day: "2-digit", month: "long" })
      : null,
  });
}

/**
 * Estado completo de coches de un evento, tal como lo espera el módulo de reglas.
 *
 * - Torneo: las asistencias son las de `tournament_attendance`.
 * - Jornada: no hay asistencias; cada participante (convocado o capitán) cuenta como
 *   `voy` (`asistenciasDeJornada`), así las reglas nunca piden escribir una asistencia.
 *
 * Por defecto con el cliente de usuario: la RLS ya deja que cualquier socio vinculado lo
 * vea (es un viaje en grupo).
 */
export async function leerEstado(
  evento: Evento,
  opciones: { participantes?: string[]; cliente?: Cliente } = {}
): Promise<Estado> {
  const db = opciones.cliente ?? (await clienteDeUsuario());
  const columna = columnaDeEvento(evento);
  const [{ data: coches }, { data: asientos }, asistencias] = await Promise.all([
    db
      .from("cars")
      .select("id, conductor_id, plazas, hora_salida, punto_salida")
      .eq(columna, evento.id),
    db.from("car_seats").select("car_id, player_id").eq(columna, evento.id),
    evento.tipo === "torneo"
      ? db
          .from("tournament_attendance")
          .select("player_id, estado")
          .eq("tournament_id", evento.id)
          .then(({ data }) =>
            Object.fromEntries((data ?? []).map((a) => [a.player_id, a.estado as Asistencia]))
          )
      : Promise.resolve(asistenciasDeJornada(opciones.participantes ?? [])),
  ]);

  return {
    coches: (coches ?? []).map((c) => ({
      id: c.id,
      conductorId: c.conductor_id,
      plazas: c.plazas,
      horaSalida: c.hora_salida,
      puntoSalida: c.punto_salida,
    })),
    asientos: (asientos ?? []).map((a) => ({ cocheId: a.car_id, playerId: a.player_id })),
    asistencias,
  };
}

/**
 * Aplica la lista de cambios que devuelve el módulo de reglas.
 *
 * Por defecto con el cliente de USUARIO a propósito, para que la RLS siga siendo la
 * barrera: un socio solo puede escribir su propia asistencia y su propio asiento, y solo
 * el conductor puede borrar su coche. Si una acción intentara algo que no le toca, la
 * base de datos lo rechaza aunque la lógica de aquí se equivoque. El cliente admin solo
 * lo pasa `liberarCochesTrasPublicar` (ver allí por qué).
 */
export async function aplicar(
  cambios: Cambio[],
  evento: Evento,
  cliente?: Cliente
): Promise<string | null> {
  const db = cliente ?? (await clienteDeUsuario());
  const ahora = new Date().toISOString();

  for (const c of cambios) {
    if (c.tipo === "asistencia") {
      // Las jornadas no tienen asistencia (ir = estar convocado): las reglas no lo
      // piden nunca porque todos los participantes ya van (`asistenciasDeJornada`).
      // Si llegara, es un fallo de lógica: mejor parar que escribir en otra tabla.
      if (evento.tipo !== "torneo") return "No se pudo guardar el cambio.";
      const { error } = await db.from("tournament_attendance").upsert(
        { tournament_id: evento.id, player_id: c.playerId, estado: c.estado, updated_at: ahora },
        { onConflict: "tournament_id,player_id" }
      );
      if (error) return error.message;
    } else if (c.tipo === "ocupar_plaza") {
      const { error } = await db
        .from("car_seats")
        .insert({ car_id: c.cocheId, player_id: c.playerId });
      // El trigger de la migración 0010 puede rechazarlo si otra persona ha
      // cogido la plaza entre la comprobación y esta escritura. Su mensaje ya es
      // legible, así que se devuelve tal cual.
      if (error) return error.message;
    } else if (c.tipo === "liberar_plaza") {
      const { error } = await db
        .from("car_seats")
        .delete()
        .eq("car_id", c.cocheId)
        .eq("player_id", c.playerId);
      if (error) return error.message;
    } else if (c.tipo === "borrar_coche") {
      const { error } = await db
        .from("cars")
        .delete()
        .eq("id", c.cocheId)
        .eq(columnaDeEvento(evento), evento.id);
      if (error) return error.message;
    }
  }
  return null;
}

/**
 * Manda los avisos de coches que devuelve el módulo de reglas: a quien pierde su plaza,
 * a quien se queda sin coche o (jornadas) al conductor que ha salido de la convocatoria.
 * El nombre distingue esta función de `avisar()` (`@/lib/avisos/enviar`), que es la que
 * de verdad guarda y envía.
 *
 * Cliente de servicio porque hay que traducir fichas a cuentas de usuario, y la RLS de
 * `profiles` no deja a un socio leer la de otro — con razón.
 *
 * **Nunca puede hacer fallar la operación que lo dispara**: la plaza ya está liberada
 * aunque el push no salga, igual que en el aviso de vinculación.
 */
export async function avisarDeCoches(
  avisos: Aviso[],
  evento: Evento,
  nombreEvento: string
): Promise<void> {
  if (avisos.length === 0) return;
  try {
    const admin = createAdminClient();
    const fichas = [...new Set(avisos.map((a) => a.destinatarioId))];
    const pasajeros = [
      ...new Set(avisos.flatMap((a) => (a.tipo === "plaza_liberada" ? [a.pasajeroId] : []))),
    ];
    const { data: perfiles } = await admin
      .from("profiles")
      .select("id, player_id")
      .in("player_id", fichas);
    // Solo hacen falta nombres para "X ya no va...": los demás avisos no nombran a
    // nadie (y así no se lanza un `.in()` vacío).
    const { data: jugadores } =
      pasajeros.length > 0
        ? await admin.from("players").select("id, nombre, apodo").in("id", pasajeros)
        : { data: [] };
    const cuentaPorFicha = new Map((perfiles ?? []).map((p) => [p.player_id, p.id]));
    // El MOTE si lo tiene: es como le conoce el conductor en el club.
    const nombrePorFicha = new Map(
      (jugadores ?? []).map((j) => [j.id as string, nombreVisible(j)])
    );

    for (const aviso of avisos) {
      const cuenta = cuentaPorFicha.get(aviso.destinatarioId);
      // Sin cuenta vinculada no hay a quién avisar: hay socios que no usan la app.
      if (!cuenta) continue;

      const nombrePasajero =
        aviso.tipo === "plaza_liberada" ? (nombrePorFicha.get(aviso.pasajeroId) ?? null) : null;
      // Texto, tipo y enlace (a la ficha del torneo o a la jornada) salen de `avisoDeCoche`.
      await avisar([cuenta], avisoDeCoche(aviso, { evento, nombreEvento, nombrePasajero }));
    }
  } catch {
    // Silencio a propósito: ver comentario de arriba.
  }
}

/** Nombre del evento para los avisos. */
export async function nombreDeEvento(evento: Evento, info?: InfoJornada | null): Promise<string> {
  if (evento.tipo === "jornada") {
    const datos = info ?? (await leerJornadaParaCoches(evento.id));
    return datos ? nombreDeJornada(datos) : "la jornada";
  }
  const db = await clienteDeUsuario();
  const { data } = await db
    .from("tournaments")
    .select("nombre")
    .eq("id", evento.id)
    .single();
  return (data?.nombre as string | undefined) ?? "el torneo";
}

/** Pantallas que enseñan los coches de este evento. */
export function refrescarEvento(evento: Evento): void {
  if (evento.tipo === "torneo") {
    revalidatePath("/club/torneos/facv");
    revalidatePath(`/club/torneos/facv/${evento.id}`);
    revalidatePath("/");
  } else {
    revalidatePath(`/club/jornadas/${evento.id}`);
  }
}

/**
 * "X lleva coche a <jornada> · N plazas", a los convocados (no al conductor). A quién,
 * exactamente, lo decide `destinatariosCocheNuevo` (bajas y fichas de prueba fuera).
 *
 * Cliente de servicio: leer las cuentas de otros socios. Nunca hace fallar la acción: el
 * coche ya está ofrecido aunque el aviso no salga.
 */
export async function avisarCocheNuevo(
  matchId: string,
  info: InfoJornada,
  conductorId: string,
  plazas: number
): Promise<void> {
  try {
    const convocados = info.jornada.convocados ?? [];
    if (convocados.length === 0) return;
    const admin = createAdminClient();
    const [{ data: perfiles }, { data: conductor }, equipo] = await Promise.all([
      admin
        .from("profiles")
        .select("id, player_id, players(activo, de_prueba)")
        .in("player_id", convocados),
      admin.from("players").select("nombre, apodo").eq("id", conductorId).maybeSingle(),
      // `teams.de_prueba` es de la migración 0055. Si la consulta falla (sin aplicar),
      // el equipo cuenta como de verdad: es lo que son todos hasta entonces.
      admin.from("teams").select("de_prueba").eq("id", info.teamId).maybeSingle(),
    ]);

    type Fila = {
      id: string;
      player_id: string | null;
      players: { activo: boolean | null; de_prueba: boolean | null } | { activo: boolean | null; de_prueba: boolean | null }[] | null;
    };
    const cuentas: CuentaConFicha[] = ((perfiles ?? []) as unknown as Fila[]).flatMap((p) => {
      const ficha = Array.isArray(p.players) ? p.players[0] : p.players;
      if (!p.player_id || !ficha) return [];
      return [{ userId: p.id, playerId: p.player_id, activo: ficha.activo, dePrueba: ficha.de_prueba }];
    });

    const destinatarios = destinatariosCocheNuevo(cuentas, {
      convocados,
      conductorId,
      equipoDePrueba: equipo.error ? false : equipo.data?.de_prueba === true,
    });
    if (destinatarios.length === 0) return;

    await avisar(
      destinatarios,
      avisoCocheNuevo({
        matchId,
        conductor: nombreVisible(conductor),
        jornada: nombreDeJornada(info),
        plazas,
      })
    );
  } catch {
    // Silencio a propósito: ver comentario de arriba.
  }
}

/**
 * Tras PUBLICAR una convocatoria (`publicarConvocatoria`): quien va en un coche de esa
 * jornada o lo conduce y ya no es participante (ni convocado ni capitán) pierde su plaza,
 * y se avisa (reglas en `limpiezaTrasPublicar`).
 *
 * CLIENTE ADMIN, y solo por eso esta función no se puede llamar desde cualquier sitio:
 * el capitán NO puede, por la RLS de la 0010, borrar el asiento de otro ni su coche
 * ("asiento libera interesado" / "coche gestiona su conductor"). La acción que la llama
 * ya ha comprobado que quien publica es capitán de esa jornada o admin
 * (`puedeGestionar`) y que la publicación ha salido bien; solo entonces se usa.
 *
 * Nunca hace fallar la publicación (ya está hecha): un error aquí se queda en silencio y
 * los coches quedan como estaban.
 */
export async function liberarCochesTrasPublicar(matchId: string): Promise<void> {
  try {
    const admin = createAdminClient() as unknown as Cliente;
    const info = await leerJornadaParaCoches(matchId, admin);
    if (!info) return;
    const evento: Evento = { tipo: "jornada", id: matchId };
    const estado = await leerEstado(evento, { cliente: admin });
    if (estado.coches.length === 0) return;

    const { cambios, avisos } = limpiezaTrasPublicar(estado, participantesDeJornada(info.jornada));
    if (cambios.length === 0 && avisos.length === 0) return;

    // Carrera aceptada (como en `borrarCoche`): quien se suba a un coche vacío de un
    // conductor que ha salido entre la lectura y el borrado pierde la plaza sin aviso.
    const error = await aplicar(cambios, evento, admin);
    if (error) return;

    await avisarDeCoches(avisos, evento, nombreDeJornada(info));
    refrescarEvento(evento);
  } catch {
    // Silencio a propósito: ver comentario de arriba.
  }
}
