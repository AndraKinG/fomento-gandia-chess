import { createAdminClient } from "@/lib/supabase/admin";
import { fechaMadrid, limitesDiaMadrid } from "@/lib/fecha-madrid";
import { normalizaNombre } from "@/lib/import/facv-calendario";
import { bloqueDe, calcularIndices, calcularInicios } from "@/lib/validador/contexto";
import type { ConfigEquipo, ContextoClub, JugadorOrden } from "@/lib/validador/tipos";
import { ordenDesdeFilas, type FilaOrden } from "@/lib/convocatorias/orden";
import { equiposDelMismoMundo, ordenDelMismoMundo } from "@/lib/club/equipos-de-prueba";
import { leerEquiposDePrueba } from "@/lib/club/equipos-de-prueba-bd";

// SOLO SERVIDOR: usa el cliente admin (service role), que salta la RLS. NUNCA
// importar este módulo desde un Client Component ni desde código que se
// ejecute en el navegador (editor en vivo): las actions de servidor (Task 5)
// deben verificar autorización (admin o capitán del equipo) ANTES de llamar
// a `cargarContextoValidacion`, igual que el resto de `src/lib/import/*-apply.ts`.

type EquipoFila = {
  id: string;
  nombre: string;
  categoria: string;
  margen_elo: number | null;
  num_tableros: number;
};

/** Datos de la propia jornada, ya resueltos (Task 5, actions): evita que cada
 * action tenga que repetir su propia consulta a `matches`/`teams` solo para
 * saber si es local, el estado, la fecha o el nombre del equipo/rival. */
export type MatchInfo = {
  esLocal: boolean;
  estado: string;
  fechaHora: string | null;
  teamId: string;
  equipoNombre: string;
  rival: string;
  // Revisión final 1C, item 7d: el push de convocatoria incluye sede/rival
  // además de la hora (ver `notificarConvocados`, equipos/[id]/convocatoria/actions.ts).
  sede: string | null;
};

/**
 * Un fallo al cargar el contexto cuyo mensaje SÍ se puede enseñar tal cual (en
 * castellano y sin datos internos). Los demás fallos se resumen en "Encuentro no
 * encontrado" (ver `mensajeErrorContexto`).
 */
export class ErrorDeContexto extends Error {}

/** Mensaje de la acción cuando `cargarContextoValidacion` falla. */
export function mensajeErrorContexto(e: unknown): string {
  return e instanceof ErrorDeContexto ? e.message : "Encuentro no encontrado";
}

/** Resultado listo para pasar directamente a `validar()`/`validarContexto()`
 * (ver `src/lib/validador`). */
export type ContextoValidacion = {
  orden: JugadorOrden[];
  config: ConfigEquipo;
  ctx: ContextoClub;
  match: MatchInfo;
};

/**
 * Carga desde BD todo lo que necesita el validador (Tasks 2-3) para revisar
 * la convocatoria de `matchId`: el orden de fuerza del club, la
 * ConfigEquipo del equipo de esa jornada y el ContextoClub (bloques,
 * alineaciones de la misma fecha, misma sede y contadores del 50%).
 *
 * Server-only, solo lectura: no escribe nada en BD. Usa el cliente admin
 * porque necesita leer datos de VARIOS equipos del club (incluidos
 * borradores de otros capitanes) para las comprobaciones cruzadas de R7/R8,
 * algo que la RLS de `lineups` no permite a un capitán normal.
 */
export async function cargarContextoValidacion(matchId: string): Promise<ContextoValidacion> {
  const admin = createAdminClient();

  const { data: match, error: matchError } = await admin
    .from("matches")
    .select("id, team_id, fecha_hora, es_local, estado, rival, sede")
    .eq("id", matchId)
    .single();
  if (matchError || !match) {
    throw new Error(`No se encontró la jornada ${matchId}`);
  }

  const { data: equipoActual, error: equipoActualError } = await admin
    .from("teams")
    .select("id, season_id, num_tableros, margen_elo")
    .eq("id", match.team_id)
    .single();
  if (equipoActualError || !equipoActual) {
    throw new Error(`No se encontró el equipo de la jornada ${matchId}`);
  }

  // --- Equipos de la temporada, orden fijo A→B→C por NOMBRE ---------------
  // NO se ordena por `categoria`: es texto libre no jerárquico ("1ª
  // Autonómica Sur" vs. "2ª Autonómica" no son comparables de forma fiable
  // como cadenas, y dos equipos de la MISMA categoría textual no tendrían
  // orden alguno). El NOMBRE sí codifica la jerarquía por convención del
  // club (import FACV, Tasks 1B-T2/1B-T4): el equipo A es el nombre base
  // ("Fomento de Gandia"), el B añade el sufijo " B" y el C el sufijo " C".
  // Ordenar alfabéticamente por nombre basta, porque el nombre base es
  // siempre PREFIJO (más corto, por tanto "menor") de los sufijados, y
  // dentro de los sufijados "B" < "C" en el mismo punto de comparación.
  const [{ data: equiposTemporada, error: equiposError }, equiposDePrueba] = await Promise.all([
    admin
      .from("teams")
      .select("id, nombre, categoria, margen_elo, num_tableros")
      .eq("season_id", equipoActual.season_id)
      .order("nombre", { ascending: true }),
    leerEquiposDePrueba(admin),
  ]);
  if (equiposError || !equiposTemporada || equiposTemporada.length === 0) {
    throw new Error("No se pudieron cargar los equipos de la temporada");
  }
  // EL ENSAYO VA APARTE (equipos de prueba, 0055). Un equipo de verdad se valida solo
  // con los equipos y las fichas de verdad: "ENSAYO" iría por orden alfabético delante
  // de "Fomento de Gandia" y movería los bloques de todos. Y el de prueba, solo con lo
  // de prueba: su capitán no puede convocar (ni avisar) a un socio de verdad, porque
  // fuera del orden de fuerza el validador lo rechaza. Si no se sabe qué equipos son
  // de prueba, no se valida nada (sin la 0055 son ninguno, ver `leerEquiposDePrueba`).
  if (equiposDePrueba === null) {
    // Un fallo de lectura pasajero, no una jornada que no existe: se dice tal cual.
    throw new ErrorDeContexto(
      "No se pudo comprobar qué equipos son de prueba. Prueba otra vez en un momento."
    );
  }
  const equipoEsDePrueba = equiposDePrueba.has(match.team_id as string);
  const equipos = equiposDelMismoMundo(equiposTemporada as EquipoFila[], equiposDePrueba, equipoEsDePrueba);

  const equipoIndice = equipos.findIndex((e) => e.id === match.team_id);
  if (equipoIndice === -1) {
    throw new Error(`El equipo ${match.team_id} no pertenece a la temporada activa`);
  }
  const totalEquipos = equipos.length;
  const numTablerosPorEquipo = equipos.map((e) => e.num_tableros);
  const teamIdAIndice = new Map(equipos.map((e, i) => [e.id, i]));
  const configPorTeamId = new Map<string, ConfigEquipo>(
    equipos.map((e) => [
      e.id,
      {
        margenElo: e.margen_elo,
        numTableros: e.num_tableros,
        // Ver comentario más abajo (config del equipo validado): SIEMPRE
        // false, también para los equipos ajenos combinados en R8/52.4.
        permitirInversionDentroMargen: false,
      },
    ])
  );

  // --- División autonómica (art. 51.5.c) -----------------------------------
  // Heurística sobre texto libre (`categoria` no es un campo estructurado de
  // "nivel de liga"): se considera división autonómica si, normalizado sin
  // acentos y en minúsculas, contiene "autonomic" (cubre 1ª/2ª/3ª Autonómica,
  // cualquier redacción) o "division de honor". Si la FACV cambia la
  // redacción o el admin escribe la categoría de otra forma y el check
  // falla, el propio admin puede corregirlo simplemente renombrando
  // `categoria` para que contenga una de esas palabras clave — no hace
  // falta ningún cambio de código ni un campo booleano nuevo.
  const esDivisionAutonomica = equipos.map((e) => {
    const cat = normalizaNombre(e.categoria);
    return cat.includes("autonomic") || cat.includes("division de honor");
  });

  // --- Orden de fuerza del club ---------------------------------------------
  const { data: filasOrden, error: ordenError } = await admin
    .from("force_order")
    .select(
      "player_id, numero, bis_index, elo_oficial, players(nombre, apodo, elo_fide, elo_feda, elo_otro, excepcion_tecnificacion, excepcion_veterano, activo, de_prueba)"
    )
    .eq("season_id", equipoActual.season_id);
  if (ordenError || !filasOrden) {
    throw new Error("No se pudo cargar el orden de fuerza de la temporada");
  }

  // Orden COMPLETO, bajas incluidas y marcadas (`deBaja`): los bloques A/B/C se cuentan
  // sobre el documento entero, y la baja solo deja de ser elegible. Ver `ordenDesdeFilas`.
  // Solo las fichas del mismo mundo que el equipo (ver arriba, "EL ENSAYO VA APARTE").
  const orden: JugadorOrden[] = ordenDesdeFilas(
    ordenDelMismoMundo(filasOrden as unknown as FilaOrden[], equipoEsDePrueba)
  );

  const config: ConfigEquipo = {
    margenElo: equipoActual.margen_elo,
    numTableros: equipoActual.num_tableros,
    // Fase 1C-T4: SIEMPRE false por ahora. El RGC es ambiguo entre la
    // lectura estricta del art. 51.2 y la lectura "a contrario" del art.
    // 52.3 (ver el comentario extenso en `ConfigEquipo.permitirInversionDentroMargen`,
    // tipos.ts) y la FACV no ha confirmado (a 2026) cuál prevalece para las
    // ligas reales. Hasta que la Task 8 (pasada integral) lo verifique
    // empíricamente contra la liga real, este loader adopta SIEMPRE la
    // postura segura (estricta, sin excepción) — no hay forma de que un
    // capitán o admin active el modo permisivo desde la UI todavía.
    permitirInversionDentroMargen: false,
  };

  // --- Alineaciones de la misma fecha (arts. 54-55) y misma sede (52.4) ----
  let alineacionesMismaFecha: ContextoClub["alineacionesMismaFecha"] = [];
  let mismaSede: ContextoClub["mismaSede"] = [];

  const diaMadrid = match.fecha_hora ? fechaMadrid(match.fecha_hora as string) : null;
  if (diaMadrid) {
    const { desde, hasta } = limitesDiaMadrid(diaMadrid);
    const { data: matchesMismaFecha, error: matchesMismaFechaError } = await admin
      .from("matches")
      .select("id, team_id, es_local")
      .in(
        "team_id",
        equipos.map((e) => e.id)
      )
      .gte("fecha_hora", desde)
      .lt("fecha_hora", hasta);
    if (matchesMismaFechaError) {
      throw new Error("No se pudieron cargar las jornadas de la misma fecha");
    }

    const otrasJornadas = (matchesMismaFecha ?? []).filter((m) => m.id !== match.id);

    if (otrasJornadas.length > 0) {
      // Se incluyen lineups en borrador Y publicadas: para las comprobaciones
      // cruzadas (R7 "mismo jugador dos actas" y R8 "misma sede") importa la
      // alineación PROPUESTA en tiempo real, no solo la ya cerrada — dos
      // capitanes pueden estar editando a la vez y conviene avisarles antes
      // de publicar, no solo auditar después.
      const { data: lineupsMismaFecha, error: lineupsError } = await admin
        .from("lineups")
        .select("id, match_id, estado, lineup_boards(tablero, player_id)")
        .in(
          "match_id",
          otrasJornadas.map((m) => m.id)
        )
        .in("estado", ["borrador", "publicada"]);
      if (lineupsError) {
        throw new Error("No se pudieron cargar las alineaciones de la misma fecha");
      }

      type LineupFila = {
        match_id: string;
        estado: string;
        lineup_boards: { tablero: number; player_id: string }[] | null;
      };
      const lineups = (lineupsMismaFecha ?? []) as unknown as LineupFila[];
      const jornadaPorId = new Map(otrasJornadas.map((m) => [m.id, m]));

      // Revisión final 1C, item 2: se propaga `estado` (borrador/publicada)
      // de la lineup de origen — el validador (R7, `contexto.ts`) lo usa para
      // degradar a "aviso" un solape contra un BORRADOR ajeno todavía
      // editable, y mantener "error" bloqueante solo contra una convocatoria
      // ya PUBLICADA de otro equipo.
      alineacionesMismaFecha = lineups.map((l) => {
        const jornada = jornadaPorId.get(l.match_id)!;
        return {
          equipoIndice: teamIdAIndice.get(jornada.team_id)!,
          playerIds: (l.lineup_boards ?? []).map((b) => b.player_id),
          estado: l.estado === "publicada" ? "publicada" : "borrador",
        };
      });

      // Misma sede (art. 52.4): solo si ESTA jornada es local Y la otra
      // jornada del club, ese mismo día, también lo es (ambos equipos
      // jugando en el mismo sitio). Si esta jornada es visitante, el club no
      // controla la sede del rival y el 52.4 no aplica (mismaSede = []).
      if (match.es_local) {
        const jornadasLocalesMismaSede = otrasJornadas.filter((m) => m.es_local);
        mismaSede = jornadasLocalesMismaSede.flatMap((m) => {
          const lineup = lineups.find((l) => l.match_id === m.id);
          if (!lineup) return [];
          const idxOtroEquipo = teamIdAIndice.get(m.team_id);
          const configOtroEquipo = configPorTeamId.get(m.team_id);
          if (idxOtroEquipo === undefined || !configOtroEquipo) return [];
          return [
            {
              equipoIndice: idxOtroEquipo,
              alineacion: (lineup.lineup_boards ?? []).map((b) => ({
                tablero: b.tablero,
                playerId: b.player_id,
              })),
              config: configOtroEquipo,
              // Ídem alineacionesMismaFecha: propaga el estado para que R8
              // (52.4, `validarMismaSede`) degrade a aviso las infracciones
              // cuyo origen sea un borrador ajeno todavía editable.
              estado: (lineup.estado === "publicada" ? "publicada" : "borrador") as "borrador" | "publicada",
            },
          ];
        });
      }
    }
  }

  // --- Regla del 50% (art. 51.3): vecesEnSuperior + rondasJugadasPorEquipo -
  // Revisión final 1C, item 1: el DENOMINADOR (rondasJugadasPorEquipo) cuenta
  // encuentros con estado 'jugado' de cada equipo, tal cual — el 51.3 habla
  // de "rondas jugadas", no de "rondas con convocatoria publicada en la app".
  // Antes de este fix, el denominador solo incrementaba dentro del bucle de
  // `lineupsPublicadas`, así que un encuentro jugado SIN lineup publicada en
  // la app (p. ej. datos históricos importados, o una jornada jugada antes de
  // que el club empezara a usar el editor de convocatorias) no contaba en la
  // base de ninguna ronda, desinflando el % real de cualquier jugador que
  // hubiera subido en esa ronda.
  //
  // LIMITACIÓN DE BACKFILL (numerador): `vecesEnSuperior` (más abajo) SÍ sigue
  // dependiendo de que exista una lineup 'publicada' para poder saber QUÉ
  // jugadores concretos jugaron esa ronda y en qué equipo de origen. Una
  // ronda jugada sin lineup publicada en la app entra en el denominador
  // (cuenta como "ronda jugada" del equipo) pero no puede aportar NADA al
  // numerador de ningún jugador (no hay forma de saber quién jugó arriba sin
  // el registro de tableros) — el % del art. 51.3 quedaría entonces
  // ligeramente subestimado para esa ronda en concreto, nunca sobreestimado.
  // No hay forma de corregir esto sin una fuente adicional de datos
  // (backfill manual o import de actas históricas), fuera del alcance de 1C.
  const rondasJugadasPorEquipo = new Array<number>(totalEquipos).fill(0);
  const vecesEnSuperior: Record<string, number> = {};

  const { data: matchesJugados, error: matchesJugadosError } = await admin
    .from("matches")
    .select("id, team_id")
    .in(
      "team_id",
      equipos.map((e) => e.id)
    )
    .eq("estado", "jugado");
  if (matchesJugadosError) {
    throw new Error("No se pudieron cargar las jornadas jugadas de la temporada");
  }

  for (const m of matchesJugados ?? []) {
    const idx = teamIdAIndice.get(m.team_id);
    if (idx !== undefined) rondasJugadasPorEquipo[idx] += 1;
  }

  if (matchesJugados && matchesJugados.length > 0) {
    const { data: lineupsJugados, error: lineupsJugadosError } = await admin
      .from("lineups")
      .select("match_id, lineup_boards(player_id)")
      .in(
        "match_id",
        matchesJugados.map((m) => m.id)
      )
      .eq("estado", "publicada");
    if (lineupsJugadosError) {
      throw new Error("No se pudieron cargar las alineaciones publicadas de jornadas jugadas");
    }

    type LineupJugadaFila = { match_id: string; lineup_boards: { player_id: string }[] | null };
    const lineupsPublicadas = (lineupsJugados ?? []) as unknown as LineupJugadaFila[];
    const jornadaJugadaPorId = new Map(matchesJugados.map((m) => [m.id, m]));

    // Bloque de ORIGEN de cada jugador según el orden de fuerza actual y el
    // tamaño de bloque actual de cada equipo — misma lógica que usa el
    // validador en vivo (`bloqueDe`, `contexto.ts`), reexportada desde allí
    // para no triplicarla en un tercer módulo.
    const indicePorId = calcularIndices(orden);
    const inicios = calcularInicios(numTablerosPorEquipo);

    for (const lineup of lineupsPublicadas) {
      const jornada = jornadaJugadaPorId.get(lineup.match_id);
      if (!jornada) continue;
      const idxEquipoJornada = teamIdAIndice.get(jornada.team_id);
      if (idxEquipoJornada === undefined) continue;

      // NOTA: el denominador (rondasJugadasPorEquipo) ya se cuenta arriba,
      // directamente sobre `matchesJugados`, sin pasar por esta lineup — ver
      // el comentario extenso más arriba (LIMITACIÓN DE BACKFILL). Aquí solo
      // se calcula el NUMERADOR (vecesEnSuperior).
      for (const board of lineup.lineup_boards ?? []) {
        const idxJugador = indicePorId.get(board.player_id);
        if (idxJugador === undefined) continue; // ya no está en el orden de fuerza actual
        const bloqueOrigen = bloqueDe(idxJugador, numTablerosPorEquipo, inicios);
        if (bloqueOrigen === null) continue; // bis fuera de bloque: sin equipo de origen
        if (idxEquipoJornada < bloqueOrigen) {
          // Jugó esta ronda en un equipo de índice MENOR (categoría
          // superior) que su equipo de origen actual.
          vecesEnSuperior[board.player_id] = (vecesEnSuperior[board.player_id] ?? 0) + 1;
        }
      }
    }
  }

  const ctx: ContextoClub = {
    equipoIndice,
    totalEquipos,
    numTablerosPorEquipo,
    esDivisionAutonomica,
    alineacionesMismaFecha,
    mismaSede,
    vecesEnSuperior,
    rondasJugadasPorEquipo,
  };

  return {
    orden,
    config,
    ctx,
    match: {
      esLocal: match.es_local as boolean,
      estado: match.estado as string,
      fechaHora: match.fecha_hora as string | null,
      teamId: match.team_id as string,
      equipoNombre: equipos[equipoIndice].nombre,
      rival: match.rival as string,
      sede: match.sede as string | null,
    },
  };
}
