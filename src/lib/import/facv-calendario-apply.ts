import { createAdminClient } from "@/lib/supabase/admin";
import {
  avisoJornadasIgnoradas,
  fechaInicioTemporada,
  filtrarJornadasDesde,
  normalizaNombre,
  offsetMadrid,
  parseCalendarioFACV,
  urlCalendarioFACV,
} from "@/lib/import/facv-calendario";
import { AVISO_SIN_CALENDARIO, idCalendarioFACV } from "@/lib/import/facv-config";
import { fetchConLimite, LIMITE_PAGINA_GRANDE_MS, motivoHttp } from "@/lib/import/red";

type Sufijo = "A" | "B" | "C";

/** Lo que devuelve la sincronización del calendario (acción de Admin y cron semanal). */
export type ResultadoSyncCalendario = {
  creadas: number;
  actualizadas: number;
  omitidas: number;
  respetados: number;
  /** Jornadas anteriores al inicio de la temporada: no se han tocado (ver `filtrarJornadasDesde`). */
  ignoradas: number;
  porEquipo?: Record<string, number>;
  /** Texto para el resumen si se han ignorado jornadas viejas. No es un error: lo demás se aplica. */
  aviso?: string;
  error?: string;
};

const SIN_CAMBIOS = { creadas: 0, actualizadas: 0, omitidas: 0, respetados: 0, ignoradas: 0 } as const;

/**
 * Sufijo de equipo (A/B/C) a partir de un nombre de club/equipo: " B" al
 * final → equipo B, " C" al final → C, cualquier otro caso → A (equipo
 * principal, sin sufijo). Mapeo exacto por sufijo, mismo criterio tanto para
 * los nombres que llegan de la página FACV ("Fomento de Gandía B") como para
 * los nombres de `teams` en la propia base de datos ("Fomento de Gandia B").
 */
function sufijoEquipo(nombre: string): Sufijo {
  const n = normalizaNombre(nombre);
  if (n.endsWith(" b")) return "B";
  if (n.endsWith(" c")) return "C";
  return "A";
}

/**
 * Lógica interna (sin gate de autorización) que descarga la página pública
 * del calendario de Interclubs FACV, la parsea y sincroniza `matches` de
 * cada equipo (A/B/C) de la temporada activa: crea las jornadas que no
 * existan (con estado inicial 'pendiente') y actualiza rival/es_local/fecha
 * de las que ya estén (upsert por `(team_id, ronda)`), sin tocar su estado.
 * Las jornadas ya marcadas como 'jugado' se respetan por completo (ni
 * siquiera se actualiza rival/fecha): sincronizar el resultado real de una
 * jornada jugada es responsabilidad del importador de resultados (fuera del
 * alcance de esta tarea), y un re-sync de calendario no debe pisar ajustes
 * que el capitán haya hecho sobre un encuentro ya jugado.
 *
 * JORNADAS VIEJAS (Interclubs 2027): las fechadas antes del inicio de la temporada
 * (`seasons.inicio`, o su `created_at` si no lo tiene) se ignoran y se cuentan en
 * `ignoradas` + `aviso`. Es la red contra un número de calendario que se ha quedado
 * en el de la temporada pasada: sin ella, las jornadas de 2026 entrarían en la 2027.
 *
 * NO exportar directamente desde una acción de servidor sin comprobar antes
 * que quien invoca es admin (ver `src/app/admin/equipos/actions.ts`).
 */
export async function sincronizarCalendarioFACVCore(): Promise<ResultadoSyncCalendario> {
  try {
    const admin = createAdminClient();

    const { data: season, error: seasonErr } = await admin
      .from("seasons").select("id, calendario_id_facv, inicio, created_at").eq("activa", true).maybeSingle();
    if (seasonErr) {
      return {
        ...SIN_CAMBIOS,
        error: `No se pudo leer la temporada activa: ${seasonErr.message}`,
      };
    }
    if (!season) {
      return { ...SIN_CAMBIOS, error: "No hay ninguna temporada activa" };
    }
    // Sin el id del calendario de ESTA temporada no se pide nada: no hay id de respaldo
    // (ver `idCalendarioFACV`). Es un aviso y no un error: el admin aún no lo ha puesto.
    const idCalendario = idCalendarioFACV(season);
    if (idCalendario === null) return { ...SIN_CAMBIOS, aviso: AVISO_SIN_CALENDARIO };

    // Sin los equipos de prueba (0055): no están en la FACV, y uno llamado "ENSAYO" no
    // tiene sufijo B/C, así que pasaría por el equipo A y le quitaría sus jornadas.
    // Importa más desde que esto corre solo cada semana (ver sync-semanal.ts).
    const { data: equipos } = await admin
      .from("teams").select("id, nombre").eq("season_id", season.id).eq("de_prueba", false);
    if (!equipos || equipos.length === 0) {
      return {
        ...SIN_CAMBIOS,
        error: "No hay equipos dados de alta en la temporada activa; créalos primero",
      };
    }

    const equipoIdPorSufijo = new Map<Sufijo, { id: string; nombre: string }>();
    for (const eq of equipos) {
      equipoIdPorSufijo.set(sufijoEquipo(eq.nombre), { id: eq.id, nombre: eq.nombre });
    }

    // Nombre base para buscar en la página FACV (sin sufijo " B"/" C"): el del
    // equipo A si existe, o si no el de cualquier otro quitándole el sufijo.
    const equipoA = equipos.find((e) => sufijoEquipo(e.nombre) === "A");
    const nombreBase = equipoA?.nombre ?? equipos[0].nombre.replace(/ [BC]$/i, "");

    const pagina = await fetchConLimite(urlCalendarioFACV(idCalendario), { limiteMs: LIMITE_PAGINA_GRANDE_MS });
    if (!pagina.ok) {
      return {
        ...SIN_CAMBIOS,
        error: `No se pudo descargar el calendario (${motivoHttp(pagina.status)})`,
      };
    }

    const todas = parseCalendarioFACV(await pagina.text(), nombreBase);
    if (todas.length === 0) {
      return {
        ...SIN_CAMBIOS,
        error: "La página no contiene encuentros del club (¿rediseño de la web FACV?)",
      };
    }

    // Fuera las jornadas de antes del inicio de la temporada (ver la cabecera).
    const { aceptadas: jornadas, ignoradas } = filtrarJornadasDesde(
      todas,
      fechaInicioTemporada(season)
    );
    const aviso = avisoJornadasIgnoradas(ignoradas) ?? undefined;

    // Jornadas ya existentes de los equipos de la temporada, indexadas por
    // "team_id/ronda" para decidir insert vs. update sin una consulta por fila.
    // Se incluye el estado para poder respetar (no tocar) los encuentros ya
    // jugados: ver más abajo.
    const idsEquipos = equipos.map((e) => e.id);
    const { data: existentes } = await admin
      .from("matches").select("id, team_id, ronda, estado").in("team_id", idsEquipos);
    const existentePorClave = new Map(
      (existentes ?? []).map((m) => [`${m.team_id}/${m.ronda}`, m])
    );

    let creadas = 0;
    let actualizadas = 0;
    let omitidas = 0;
    let respetados = 0;
    const porEquipo: Record<string, number> = {};

    for (const j of jornadas) {
      const esLocal = normalizaNombre(j.local).includes(normalizaNombre(nombreBase));
      const nombreEquipoFila = esLocal ? j.local : j.visitante;
      const rival = esLocal ? j.visitante : j.local;
      const equipo = equipoIdPorSufijo.get(sufijoEquipo(nombreEquipoFila));
      if (!equipo) {
        omitidas++; // no hay equipo dado de alta para ese sufijo: se ignora la jornada
        continue;
      }

      // Las fechas de FACV son hora local de Madrid, sin zona horaria: se les
      // añade aquí el offset correspondiente (invierno/verano) para que se
      // guarden correctamente en la columna timestamptz.
      const fechaHora = j.fecha ? `${j.fecha}${offsetMadrid(j.fecha)}` : null;

      // Campos que sí puede tocar la sincronización FACV. `estado` queda
      // fuera a propósito: en el UPDATE no debe pisarlo (ver más abajo) y en
      // el INSERT se fija explícitamente a "pendiente".
      const camposComunes = {
        team_id: equipo.id,
        ronda: j.ronda,
        rival,
        es_local: esLocal,
        fecha_hora: fechaHora,
      };

      const clave = `${equipo.id}/${j.ronda}`;
      const existente = existentePorClave.get(clave);

      if (existente?.estado === "jugado") {
        // FACV no debe pisar resultados ni ajustes del capitán en encuentros
        // ya jugados: se respeta la fila tal cual está.
        respetados++;
        continue;
      }

      if (existente) {
        // Sin `estado` en el payload: un re-sync no debe revertir a
        // "pendiente" un encuentro que el capitán ya haya ajustado por otra
        // vía, ni pisar cualquier otro estado intermedio.
        const { error } = await admin.from("matches").update(camposComunes).eq("id", existente.id);
        if (error) return { creadas, actualizadas, omitidas, respetados, ignoradas, aviso, error: error.message };
        actualizadas++;
      } else {
        const { error } = await admin
          .from("matches")
          .insert({ ...camposComunes, estado: "pendiente" as const });
        if (error) return { creadas, actualizadas, omitidas, respetados, ignoradas, aviso, error: error.message };
        creadas++;
      }
      porEquipo[equipo.nombre] = (porEquipo[equipo.nombre] ?? 0) + 1;
    }

    return { creadas, actualizadas, omitidas, respetados, ignoradas, porEquipo, aviso };
  } catch {
    return { ...SIN_CAMBIOS, error: "Error al procesar el calendario FACV" };
  }
}
