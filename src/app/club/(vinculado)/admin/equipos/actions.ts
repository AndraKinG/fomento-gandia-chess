"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { esAdmin } from "@/lib/auth/es-admin";
import {
  sincronizarCalendarioFACVCore,
  type ResultadoSyncCalendario,
} from "@/lib/import/facv-calendario-apply";
import { sincronizarResultadosFACVCore, type ResultadoSyncResultados } from "@/lib/import/facv-resultados-apply";
import { sincronizarActasCore, type ResumenSyncActas } from "@/lib/import/chessresults-apply";
import { offsetMadrid } from "@/lib/import/facv-calendario";
import { pedirDisponibilidadSemana } from "@/lib/push/disponibilidad";
import { parsearIdCalendario } from "@/lib/import/facv-config";
import { motivoNoCambiarTableros, validarEdicionEquipo } from "@/lib/equipos/editar-equipo";
import { equiposDelMismoMundo } from "@/lib/club/equipos-de-prueba";
import { leerEquiposDePrueba } from "@/lib/club/equipos-de-prueba-bd";

type Resultado = { ok?: string; error?: string };

const MARGENES_VALIDOS = ["", "100", "200"] as const;

/** Da de alta un equipo en la temporada activa. */
export async function crearEquipo(formData: FormData): Promise<Resultado> {
  if (!(await esAdmin())) return { error: "Solo el admin puede hacer esto" };

  const nombre = String(formData.get("nombre") ?? "").trim();
  const categoria = String(formData.get("categoria") ?? "").trim();
  const margenRaw = String(formData.get("margen_elo") ?? "");
  const numTablerosRaw = String(formData.get("num_tableros") ?? "");

  if (!nombre) return { error: "El nombre del equipo no puede estar vacío" };
  if (!categoria) return { error: "La categoría no puede estar vacía" };
  if (!MARGENES_VALIDOS.includes(margenRaw as (typeof MARGENES_VALIDOS)[number])) {
    return { error: "Margen de ELO no válido" };
  }
  const margenElo = margenRaw === "" ? null : Number(margenRaw);

  const numTableros = Number(numTablerosRaw);
  if (!Number.isInteger(numTableros) || numTableros < 1) {
    return { error: "Número de tableros no válido" };
  }

  const admin = createAdminClient();
  const { data: season } = await admin
    .from("seasons").select("id").eq("activa", true).maybeSingle();
  if (!season) {
    return { error: "No hay temporada activa. Créala primero desde ELO de los socios." };
  }

  const { error } = await admin.from("teams").insert({
    season_id: season.id,
    nombre,
    categoria,
    margen_elo: margenElo,
    num_tableros: numTableros,
  });
  if (error) {
    if (error.code === "23505") {
      return { error: "Ya existe un equipo con ese nombre en esta temporada" };
    }
    return { error: error.message };
  }
  revalidatePath("/club/admin/equipos");
  return { ok: `Equipo "${nombre}" creado` };
}

/**
 * Cambia nombre, categoría, margen de ELO y número de tableros de un equipo (Interclubs
 * 2027, punto 10). Vale para cualquier equipo, también los de prueba (`de_prueba`).
 *
 * LO QUE LLEGA SE VALIDA AQUÍ (`validarEdicionEquipo`), no en el formulario: una acción
 * de servidor se puede llamar desde el navegador con lo que sea.
 *
 * EL NÚMERO DE TABLEROS NO SE CAMBIA con convocatorias publicadas en la temporada (ver
 * `motivoNoCambiarTableros`): se rechaza la edición entera, para que no se guarde la
 * mitad sin que el admin lo sepa.
 */
export async function editarEquipo(
  teamId: string,
  datos: { nombre?: string; categoria: string; margenElo: number | null; numTableros: 4 | 8 }
): Promise<Resultado> {
  if (!(await esAdmin())) return { error: "Solo el admin puede hacer esto" };
  if (typeof teamId !== "string" || !teamId) return { error: "Equipo no válido" };

  const entrada: Record<string, unknown> = datos && typeof datos === "object" ? datos : {};
  const validacion = validarEdicionEquipo({
    nombre: entrada.nombre,
    categoria: entrada.categoria,
    margenElo: entrada.margenElo,
    numTableros: entrada.numTableros,
  });
  if ("error" in validacion) return { error: validacion.error };
  const nuevos = validacion.datos;

  const admin = createAdminClient();
  const { data: equipo, error: leerErr } = await admin
    .from("teams").select("id, season_id, num_tableros").eq("id", teamId).maybeSingle();
  if (leerErr) return { error: leerErr.message };
  if (!equipo) return { error: "Ese equipo ya no existe. Recarga la página." };

  if (equipo.num_tableros !== nuevos.numTableros) {
    // Las convocatorias publicadas de TODA la temporada: los bloques del orden de
    // fuerza se calculan con los tableros de todos los equipos. Pero solo los del MISMO
    // MUNDO (ver `equiposDelMismoMundo`): el validador cuenta los bloques de un equipo de
    // verdad sin los de prueba y al revés, así que la convocatoria publicada del ensayo
    // no debe bloquear cambiar los tableros de un equipo de verdad.
    const [{ data: equiposTemporada, error: equiposErr }, equiposDePrueba] = await Promise.all([
      admin.from("teams").select("id").eq("season_id", equipo.season_id),
      leerEquiposDePrueba(admin),
    ]);
    if (equiposErr) return { error: equiposErr.message };
    if (equiposDePrueba === null) {
      return { error: "No se pudo comprobar qué equipos son de prueba. Prueba otra vez en un momento." };
    }
    const mismoMundo = equiposDelMismoMundo(
      (equiposTemporada ?? []) as { id: string }[],
      equiposDePrueba,
      equiposDePrueba.has(teamId)
    );
    const { data: publicadas, error: publicadasErr } = await admin
      .from("lineups")
      .select("id, matches!inner(team_id)")
      .eq("estado", "publicada")
      .in("matches.team_id", mismoMundo.map((e) => e.id));
    if (publicadasErr) return { error: publicadasErr.message };
    const equiposConPublicada = (publicadas ?? []).map(
      (l) => (l.matches as unknown as { team_id: string }).team_id
    );
    const motivo = motivoNoCambiarTableros({
      actual: equipo.num_tableros as number,
      nuevo: nuevos.numTableros,
      publicadasDelEquipo: equiposConPublicada.filter((id) => id === teamId).length,
      publicadasDeLaTemporada: equiposConPublicada.length,
    });
    if (motivo) return { error: motivo };
  }

  const { error } = await admin
    .from("teams")
    .update({
      ...(nuevos.nombre !== undefined ? { nombre: nuevos.nombre } : {}),
      categoria: nuevos.categoria,
      margen_elo: nuevos.margenElo,
      num_tableros: nuevos.numTableros,
    })
    .eq("id", teamId);
  if (error) {
    if (error.code === "23505") {
      return { error: "Ya existe un equipo con ese nombre en esta temporada" };
    }
    return { error: error.message };
  }

  revalidatePath("/club/admin/equipos");
  revalidatePath("/club/equipos", "layout");
  return { ok: "Equipo guardado" };
}

/** Elimina un equipo, salvo que ya tenga jornadas creadas. */
export async function eliminarEquipo(teamId: string): Promise<Resultado> {
  if (!(await esAdmin())) return { error: "Solo el admin puede hacer esto" };
  const admin = createAdminClient();

  const { count, error: countErr } = await admin
    .from("matches")
    .select("id", { count: "exact", head: true })
    .eq("team_id", teamId);
  if (countErr) return { error: countErr.message };
  if (count && count > 0) {
    return { error: "No se puede eliminar un equipo que ya tiene jornadas creadas" };
  }

  const { error } = await admin.from("teams").delete().eq("id", teamId);
  if (error) return { error: error.message };
  revalidatePath("/club/admin/equipos");
  return { ok: "Equipo eliminado" };
}

/** Nombra a una ficha capitana de un equipo. */
export async function nombrarCapitan(teamId: string, playerId: string): Promise<Resultado> {
  if (!(await esAdmin())) return { error: "Solo el admin puede hacer esto" };
  if (!playerId) return { error: "Selecciona una ficha" };

  const admin = createAdminClient();
  const { error } = await admin
    .from("team_captains").insert({ team_id: teamId, player_id: playerId });
  if (error) {
    if (error.code === "23505") return { error: "Esa ficha ya es capitana de este equipo" };
    return { error: error.message };
  }
  revalidatePath("/club/admin/equipos");
  return { ok: "Capitán nombrado" };
}

/** Retira a una ficha de capitán de un equipo. */
export async function quitarCapitan(teamId: string, playerId: string): Promise<Resultado> {
  if (!(await esAdmin())) return { error: "Solo el admin puede hacer esto" };
  const admin = createAdminClient();
  const { error } = await admin
    .from("team_captains").delete().eq("team_id", teamId).eq("player_id", playerId);
  if (error) return { error: error.message };
  revalidatePath("/club/admin/equipos");
  return { ok: "Capitán retirado" };
}

/**
 * Descarga el calendario público de Interclubs FACV y sincroniza las
 * jornadas (`matches`) de cada equipo A/B/C de la temporada activa.
 * Acción de servidor gateada por sesión admin.
 */
export async function sincronizarCalendarioFACV(): Promise<ResultadoSyncCalendario> {
  if (!(await esAdmin())) {
    return {
      creadas: 0, actualizadas: 0, omitidas: 0, respetados: 0, ignoradas: 0,
      error: "Solo el admin puede hacer esto",
    };
  }
  const resultado = await sincronizarCalendarioFACVCore();
  if (!resultado.error) revalidatePath("/club/admin/equipos");
  return resultado;
}

/**
 * Descarga marcadores y clasificación de la FACV (misma página del
 * calendario + los enlaces de chess-results que enlaza por grupo) y
 * sincroniza `matches`/`standings` de la temporada activa. Acción de
 * servidor gateada por sesión admin (ver `sincronizarResultadosFACVCore`
 * para el detalle de qué respeta y qué sobreescribe).
 */
export async function sincronizarResultadosFACV(): Promise<ResultadoSyncResultados> {
  if (!(await esAdmin())) {
    return {
      actualizados: 0, omitidos: 0, standingsActualizados: 0, discrepancias: [], avisos: [], errores: [],
      error: "Solo el admin puede hacer esto",
    };
  }
  const resultado = await sincronizarResultadosFACVCore();
  if (!resultado.error) {
    revalidatePath("/club/admin/equipos");
    revalidatePath("/club/equipos");
  }
  return resultado;
}

/**
 * Descarga de chess-results el acta tablero a tablero de todas las jornadas y la
 * guarda en `match_boards`. Acción de servidor gateada por sesión admin.
 *
 * Es lo que hace que la pantalla de una jornada jugada tenga algo que enseñar: sin
 * esto solo hay marcador global, que es lo único que publica el calendario FACV.
 */
export async function sincronizarActas(): Promise<ResumenSyncActas> {
  if (!(await esAdmin())) {
    return {
      jornadas: 0, tableros: 0, vinculados: 0, omitidos: 0, nombresSinFicha: [], avisos: [],
      error: "Solo el admin puede hacer esto",
    };
  }
  const resultado = await sincronizarActasCore();
  if (!resultado.error) {
    revalidatePath("/club/admin/equipos");
    // Las actas se ven en el detalle de cada jornada, y son muchas rutas para
    // revalidarlas una a una: se revalida el prefijo entero.
    revalidatePath("/club/jornadas", "layout");
  }
  return resultado;
}

/** Da de alta manualmente una jornada de un equipo (respaldo del importador FACV). */
export async function crearJornada(formData: FormData): Promise<Resultado> {
  if (!(await esAdmin())) return { error: "Solo el admin puede hacer esto" };

  const teamId = String(formData.get("team_id") ?? "");
  const rondaRaw = String(formData.get("ronda") ?? "");
  const fechaRaw = String(formData.get("fecha") ?? "").trim();
  const rival = String(formData.get("rival") ?? "").trim();
  const esLocalRaw = String(formData.get("es_local") ?? "");
  const sede = String(formData.get("sede") ?? "").trim();

  if (!teamId) return { error: "Selecciona un equipo" };
  const ronda = Number(rondaRaw);
  if (!Number.isInteger(ronda) || ronda < 1) return { error: "Ronda no válida" };
  if (!rival) return { error: "El rival no puede estar vacío" };
  if (esLocalRaw !== "true" && esLocalRaw !== "false") {
    return { error: "Indica si el equipo juega como local o visitante" };
  }

  // El input datetime-local llega en hora local de Madrid sin zona horaria;
  // se le añade el offset correspondiente antes de guardarlo en la columna
  // timestamptz (mismo criterio que la sincronización FACV).
  const fechaHora = fechaRaw ? `${fechaRaw}${offsetMadrid(fechaRaw)}` : null;

  const admin = createAdminClient();
  const { error } = await admin.from("matches").insert({
    team_id: teamId,
    ronda,
    fecha_hora: fechaHora,
    rival,
    es_local: esLocalRaw === "true",
    sede: sede || null,
    // estado se deja al valor por defecto de la columna ('pendiente'): la
    // sincronización de resultados jugados es responsabilidad de otra tarea.
  });
  if (error) {
    if (error.code === "23505") return { error: "Ese equipo ya tiene una jornada en esa ronda" };
    return { error: error.message };
  }
  revalidatePath("/club/admin/equipos");
  return { ok: `Jornada ${ronda} creada` };
}

/**
 * "Pedir disponibilidad ahora (próximos 7 días)": lo mismo que manda el cron del lunes,
 * a mano. Existe para la PRIMERA SEMANA de temporada (el calendario FACV sale el 4-ene,
 * un lunes ya pasado, y la primera jornada es el 9-ene) y para cuando la FACV cambia una
 * fecha después del lunes. Mismos destinatarios que el cron: fichas activas y de verdad,
 * jornadas de equipos de verdad (ver `pedirDisponibilidadSemana`).
 */
export async function pedirDisponibilidadAhora(): Promise<Resultado> {
  if (!(await esAdmin())) return { error: "Solo el admin puede hacer esto" };
  const r = await pedirDisponibilidadSemana(7);
  if (r.jornadas.length === 0) {
    return { ok: "No hay jornadas en los próximos 7 días: no se ha mandado ningún aviso." };
  }
  if (r.destinatarios > 0 && r.notificados === 0) {
    return { error: "No se pudo guardar ningún aviso. Mira Admin → Errores y vuelve a probar." };
  }
  const jornadas = r.jornadas.length === 1 ? "1 jornada" : `${r.jornadas.length} jornadas`;
  const avisos = r.notificados === 1 ? "1 aviso enviado" : `${r.notificados} avisos enviados`;
  return { ok: `Disponibilidad pedida: ${avisos} (${jornadas}).` };
}

/**
 * Guarda el id del calendario FACV de la temporada ACTIVA (`seasons.calendario_id_facv`,
 * migración 0055). Es lo que usan el calendario, los resultados y las actas para saber
 * qué página de la FACV pedir; vacío = sin dato, y entonces NO se sincroniza nada de eso
 * (no hay id de respaldo: ver `idCalendarioFACV`).
 *
 * SOLO LA ACTIVA y no la de `temporadaDeAdmin`: fuera de temporada esta pantalla enseña
 * la última terminada, y cambiarle el id a una temporada cerrada no sirve para nada (los
 * importadores solo miran la activa).
 */
export async function guardarIdCalendario(formData: FormData): Promise<Resultado> {
  if (!(await esAdmin())) return { error: "Solo el admin puede hacer esto" };

  const id = parsearIdCalendario(String(formData.get("calendario_id_facv") ?? ""));
  if (id === undefined) {
    return {
      error:
        "El id del calendario tiene que ser un número (o pega la URL entera del calendario de la FACV).",
    };
  }

  const admin = createAdminClient();
  const { data: season } = await admin
    .from("seasons").select("id, nombre").eq("activa", true).maybeSingle();
  if (!season) {
    return { error: "No hay temporada activa. Ábrela primero desde ELO de los socios." };
  }

  const { error } = await admin
    .from("seasons").update({ calendario_id_facv: id }).eq("id", season.id);
  if (error) return { error: error.message };

  revalidatePath("/club/admin/equipos");
  return {
    ok:
      id === null
        ? `Id del calendario borrado de "${season.nombre}": hasta que lo vuelvas a poner no se sincronizan ni el calendario, ni los resultados, ni las actas.`
        : `Id del calendario de "${season.nombre}" guardado: ${id}. Ya puedes importar el calendario.`,
  };
}
