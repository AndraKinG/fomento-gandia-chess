import { createAdminClient } from "@/lib/supabase/admin";
import { equiposDelMismoMundo } from "@/lib/club/equipos-de-prueba";
import { leerEquiposDePrueba } from "@/lib/club/equipos-de-prueba-bd";
import { normalizaNombre, urlCalendarioFACV } from "@/lib/import/facv-calendario";
import { AVISO_SIN_CALENDARIO, idCalendarioFACV } from "@/lib/import/facv-config";
import { avisoRivalDistinto, mismoRival, type FilaRivalDistinto } from "@/lib/import/mismo-rival";
import {
  parseClasificacionFACV,
  parseEnlacesClasificacionFACV,
  parseResultadosFACV,
} from "@/lib/import/facv-resultados";
import { calcularMarcador, formatearPunto } from "@/lib/marcador";
import { formatearFechaMadrid } from "@/lib/fecha-madrid";
import { registrarErrorUnaVez } from "@/lib/errores/registrar";
import {
  esUrlDeChessResults,
  fetchConLimite,
  LIMITE_PAGINA_GRANDE_MS,
  motivoHttp,
} from "@/lib/import/red";

type Sufijo = "A" | "B" | "C";

/** Mismo criterio que `facv-calendario-apply.ts` (duplicado a propósito: cada
 * módulo de import es autocontenido). */
function sufijoEquipo(nombre: string): Sufijo {
  const n = normalizaNombre(nombre);
  if (n.endsWith(" b")) return "B";
  if (n.endsWith(" c")) return "C";
  return "A";
}

export type ResultadoSyncResultados = {
  actualizados: number;
  omitidos: number;
  standingsActualizados: number;
  discrepancias: string[];
  avisos: string[];
  /** Fallos puntuales (escritura en BD) que NO abortan el resto de la sync:
   * el resto de encuentros/grupos se sigue procesando (éxito parcial). */
  errores: string[];
  /** Solo se rellena cuando NO se pudo hacer nada en absoluto (temporada sin
   * activar, calendario no descargable, etc.) — nunca por un fallo parcial,
   * que se reporta en `errores` conservando lo que sí se completó. */
  error?: string;
};

export type EntradaDecisionEncuentro = {
  /** Marcador oficial de FACV, orientado ya del punto de vista de este club. */
  marcadorPropioFACV: number;
  marcadorRivalFACV: number;
  /** Resultados por tablero (vista del club) YA guardados por el capitán,
   * en el orden que sea — solo importa la suma y el recuento. Vacío si no
   * hay convocatoria o el capitán no ha anotado ningún resultado todavía. */
  resultadosTablero: number[];
  /** Nº de tableros de la convocatoria publicada (0 si no hay). */
  totalTableros: number;
  marcadorPropioExistente: number | null;
  marcadorRivalExistente: number | null;
};

export type DecisionEncuentro =
  | { escribir: true; marcadorPropio: number; marcadorRival: number }
  | {
      escribir: false;
      // Revisión final 1C, item 5: el encuentro se marca 'jugado' aunque no
      // se escriba ningún marcador — ver el comentario extenso más abajo.
      marcarJugado: boolean;
      discrepancia: { nuestro: number; rival: number } | null;
    };

/** Por qué un marcador de la FACV no cuenta (ver `marcadorFACVCuenta`). */
export type MotivoMarcadorFACV = "futura" | "sin-fecha" | "no-suma";

/**
 * ¿Vale el marcador que da la FACV para esta jornada? (Interclubs 2027, punto 12.)
 *
 * Solo si la jornada YA HA EMPEZADO (`fecha_hora` anterior a ahora) y el marcador SUMA
 * LOS TABLEROS DEL EQUIPO (4½ + 3½ = 8). Antes valía cualquier "X - Y": un "0 - 0" en
 * una jornada por jugar se guardaba como marcador y la jornada pasaba a "jugado" —y a
 * una jugada ya no se le puede publicar convocatoria—. Sin fecha no se puede saber si
 * ya pasó, así que tampoco cuenta.
 *
 * PURA: `ahora` se pasa para poder probarla.
 */
export function marcadorFACVCuenta(e: {
  marcadorLocal: number;
  marcadorVisitante: number;
  fechaHora: string | null;
  numTableros: number;
  ahora: Date;
}): { cuenta: true } | { cuenta: false; motivo: MotivoMarcadorFACV } {
  if (!e.fechaHora) return { cuenta: false, motivo: "sin-fecha" };
  const inicio = new Date(e.fechaHora).getTime();
  if (Number.isNaN(inicio)) return { cuenta: false, motivo: "sin-fecha" };
  if (inicio >= e.ahora.getTime()) return { cuenta: false, motivo: "futura" };
  if (Math.abs(e.marcadorLocal + e.marcadorVisitante - e.numTableros) > 1e-9) {
    return { cuenta: false, motivo: "no-suma" };
  }
  return { cuenta: true };
}

/** La jornada tal como se nombra en la discrepancia de marcadores. */
export type JornadaDiscrepancia = {
  matchId: string;
  equipo: string;
  ronda: number;
  rival: string;
  fechaHora: string | null;
};

/**
 * Lo que se lee en Admin → Errores cuando los tableros COMPLETOS del capitán no suman
 * lo mismo que el marcador de la FACV. Medios con "½" y la fecha en hora de Madrid.
 */
export function mensajeDiscrepancia(
  j: JornadaDiscrepancia,
  capitan: { nuestro: number; rival: number },
  facv: { nuestro: number; rival: number }
): string {
  const fecha = formatearFechaMadrid(j.fechaHora, { day: "2-digit", month: "2-digit", year: "numeric" });
  return (
    `Interclubs: el marcador del capitán (${formatearPunto(capitan.nuestro)} – ${formatearPunto(capitan.rival)}) ` +
    `no coincide con el de la FACV (${formatearPunto(facv.nuestro)} – ${formatearPunto(facv.rival)}) en ` +
    `${j.equipo}, ronda ${j.ronda} contra ${j.rival} (${fecha}). Se queda el del capitán.`
  );
}

/**
 * La firma de esa discrepancia: UNA POR JORNADA (lleva el id del encuentro) y sin los
 * marcadores, para que si el capitán corrige un tablero y sigue sin cuadrar no sea un
 * fallo nuevo. Se registra con `registrarErrorUnaVez`: las sincronizaciones siguientes
 * no suman ni vuelven a avisar, aunque se haya marcado como resuelta.
 */
export function claveDiscrepancia(j: JornadaDiscrepancia): string {
  return `Interclubs: marcador del capitán distinto del de la FACV | ${j.equipo} R${j.ronda} | ${j.matchId}`;
}

/**
 * Decisión PURA (sin I/O) de qué hacer con un encuentro al sincronizar
 * resultados FACV: si el capitán ya anotó resultados por tablero, ESOS
 * prevalecen siempre (nunca se pisan) — si además están completos, se
 * compara la suma contra el marcador de FACV y se señala como discrepancia
 * si no coincide. Si no hay ningún resultado por tablero, se rellena el
 * marcador con el dato de FACV, salvo que ya se hubiera completado en una
 * sync anterior (no se vuelve a tocar).
 */
export function decidirEncuentro(entrada: EntradaDecisionEncuentro): DecisionEncuentro {
  const {
    marcadorPropioFACV,
    marcadorRivalFACV,
    resultadosTablero,
    totalTableros,
    marcadorPropioExistente,
    marcadorRivalExistente,
  } = entrada;

  if (resultadosTablero.length > 0) {
    const marcador = calcularMarcador(resultadosTablero, totalTableros);
    if (marcador.completos === marcador.total) {
      if (marcador.nuestro !== marcadorPropioFACV) {
        return {
          escribir: false,
          marcarJugado: false,
          discrepancia: { nuestro: marcador.nuestro, rival: marcador.rival },
        };
      }
      return { escribir: false, marcarJugado: false, discrepancia: null };
    }
    // Finding 5 (revisión final 1C): boards INCOMPLETOS (el capitán aún está
    // anotando) pero FACV ya tiene marcador — el encuentro SÍ se jugó. Antes
    // de este fix, este caso devolvía `discrepancia: null` sin ninguna otra
    // señal, y `sincronizarResultadosFACVCore` solo tocaba `matches.estado`
    // en la rama `escribir: true`: el encuentro se quedaba en 'pendiente'
    // para siempre, aunque FACV ya lo diera por jugado, hasta que el capitán
    // completase el último tablero. Se marca 'jugado' aquí (nunca se toca
    // marcador ni board_results: el capitán completará los resultados que
    // faltan) y el llamador añade un aviso nombrando el encuentro.
    return { escribir: false, marcarJugado: true, discrepancia: null };
  }

  if (marcadorPropioExistente !== null || marcadorRivalExistente !== null) {
    return { escribir: false, marcarJugado: false, discrepancia: null }; // ya se completó en una sync anterior
  }

  return { escribir: true, marcadorPropio: marcadorPropioFACV, marcadorRival: marcadorRivalFACV };
}

/**
 * Lógica interna (sin gate de autorización) de la sync de resultados y
 * clasificación FACV (Task 8, Fase 1C — cron de viernes). Descarga la MISMA
 * página del calendario que la sync de jornadas (T5-1B) y:
 *
 *  1. Marcadores: para cada encuentro YA JUGADO en FACV (desde 2027: con la fecha ya
 *     pasada y un marcador que suma los tableros del equipo, `marcadorFACVCuenta`;
 *     si no, se ignora y la jornada sigue pendiente), si el equipo NO
 *     tiene resultados por tablero anotados por el capitán, rellena
 *     `matches.marcador_propio/marcador_rival` (orientados por `es_local`) y
 *     marca `estado = 'jugado'`. Solo completa marcadores VACÍOS: un re-sync
 *     no pisa un ajuste manual posterior. Si el encuentro SÍ tiene
 *     resultados por tablero (el capitán ya los anotó), esos PREVALECEN
 *     siempre — la sync no los toca — pero, si están completos, compara el
 *     marcador que resulta de sumarlos contra el marcador oficial de FACV: si
 *     no coinciden, se añade una discrepancia al resultado (aviso, no error:
 *     el dato del capitán es el que se queda) y se apunta UNA VEZ por jornada en
 *     Admin → Errores (`registrarErrorUnaVez`, firma `claveDiscrepancia`).
 *  2. Clasificación: por cada uno de los 3 grupos del club, sigue el enlace
 *     "Clasificación" (chess-results, art=46, sin `&rd=`) que la propia
 *     página del calendario enlaza junto al grupo, y REEMPLAZA por completo
 *     las filas de `standings` de ese equipo (marca `es_nuestro` en la fila
 *     del club).
 *
 * NO exportar directamente desde una acción de servidor sin comprobar antes
 * que quien invoca es admin (ver `src/app/admin/equipos/actions.ts`).
 */
export async function sincronizarResultadosFACVCore(): Promise<ResultadoSyncResultados> {
  const vacio: ResultadoSyncResultados = {
    actualizados: 0,
    omitidos: 0,
    standingsActualizados: 0,
    discrepancias: [],
    avisos: [],
    errores: [],
  };

  try {
    const admin = createAdminClient();

    const { data: season, error: seasonErr } = await admin
      .from("seasons").select("id, calendario_id_facv").eq("activa", true).maybeSingle();
    if (seasonErr) {
      return { ...vacio, error: `No se pudo leer la temporada activa: ${seasonErr.message}` };
    }
    if (!season) return { ...vacio, error: "No hay ninguna temporada activa" };
    // Sin el id del calendario de ESTA temporada no se pide nada (ver `idCalendarioFACV`):
    // la página de otro año casaría sus marcadores con nuestras jornadas por la ronda.
    const idCalendario = idCalendarioFACV(season);
    if (idCalendario === null) return { ...vacio, avisos: [AVISO_SIN_CALENDARIO] };

    const [{ data: todosLosEquipos }, equiposDePrueba] = await Promise.all([
      admin.from("teams").select("id, nombre, num_tableros").eq("season_id", season.id),
      leerEquiposDePrueba(admin),
    ]);
    // Sin los equipos de prueba (0055): no están en la FACV, y uno llamado "ENSAYO" no
    // lleva sufijo B/C, así que pasaría por el equipo A (y por su nombre base). Si no se
    // sabe cuáles son, no se sincroniza: el lunes siguiente se vuelve a intentar.
    if (equiposDePrueba === null) {
      return { ...vacio, error: "No se pudo saber qué equipos son de prueba; no se ha sincronizado nada" };
    }
    const equipos = equiposDelMismoMundo(todosLosEquipos ?? [], equiposDePrueba, false);
    if (equipos.length === 0) {
      return { ...vacio, error: "No hay equipos dados de alta en la temporada activa" };
    }

    const equipoIdPorSufijo = new Map<Sufijo, { id: string; nombre: string; numTableros: number }>();
    for (const eq of equipos) {
      equipoIdPorSufijo.set(sufijoEquipo(eq.nombre), {
        id: eq.id,
        nombre: eq.nombre,
        numTableros: eq.num_tableros as number,
      });
    }
    const equipoA = equipos.find((e) => sufijoEquipo(e.nombre) === "A");
    const nombreBase = equipoA?.nombre ?? equipos[0].nombre.replace(/ [BC]$/i, "");

    const pagina = await fetchConLimite(urlCalendarioFACV(idCalendario), { limiteMs: LIMITE_PAGINA_GRANDE_MS });
    if (!pagina.ok) {
      return { ...vacio, error: `No se pudo descargar el calendario (${motivoHttp(pagina.status)})` };
    }
    const htmlCalendario = await pagina.text();

    const resultados = parseResultadosFACV(htmlCalendario, nombreBase);
    if (resultados.length === 0) {
      return { ...vacio, error: "La página no contiene encuentros del club (¿rediseño de la web FACV?)" };
    }

    // --- 1. Marcadores ---

    const idsEquipos = equipos.map((e) => e.id);
    const { data: existentes } = await admin
      .from("matches")
      .select("id, team_id, ronda, estado, es_local, fecha_hora, rival, marcador_propio, marcador_rival")
      .in("team_id", idsEquipos);
    const existentePorClave = new Map(
      (existentes ?? []).map((m) => [`${m.team_id}/${m.ronda}`, m])
    );

    // Resultados por tablero ya anotados por el capitán, por match_id
    // (batch: una consulta por tabla en vez de una por encuentro).
    const idsMatches = (existentes ?? []).map((m) => m.id);
    const { data: lineups } = idsMatches.length > 0
      ? await admin.from("lineups").select("id, match_id").eq("estado", "publicada").in("match_id", idsMatches)
      : { data: [] };
    const idsLineups = (lineups ?? []).map((l) => l.id);
    const { data: boards } = idsLineups.length > 0
      ? await admin.from("lineup_boards").select("id, lineup_id").in("lineup_id", idsLineups)
      : { data: [] };
    const idsBoards = (boards ?? []).map((b) => b.id);
    const { data: boardResults } = idsBoards.length > 0
      ? await admin.from("board_results").select("lineup_board_id, resultado").in("lineup_board_id", idsBoards)
      : { data: [] };

    const lineupIdPorMatch = new Map((lineups ?? []).map((l) => [l.match_id as string, l.id as string]));
    const boardsPorLineup = new Map<string, string[]>();
    for (const b of boards ?? []) {
      const lista = boardsPorLineup.get(b.lineup_id as string) ?? [];
      lista.push(b.id as string);
      boardsPorLineup.set(b.lineup_id as string, lista);
    }
    const resultadoPorBoard = new Map((boardResults ?? []).map((r) => [r.lineup_board_id as string, r.resultado as number]));

    // Éxito parcial: los contadores se acumulan durante TODO el recorrido y
    // nunca se resetean; un fallo puntual (escritura en BD de un encuentro
    // concreto) se guarda en `errores` y se sigue con el resto — no aborta
    // la sync entera perdiendo lo ya escrito (ver finding 1, fix round 1).
    let actualizados = 0;
    let omitidos = 0;
    const discrepancias: string[] = [];
    const errores: string[] = [];
    // Revisión final 1C, item 5: se declara aquí (antes solo existía para la
    // sección de clasificación, más abajo) porque el bucle de marcadores
    // también necesita avisar cuando marca un encuentro 'jugado' sin poder
    // escribir el marcador (boards incompletos, ver `decidirEncuentro`).
    const avisos: string[] = [];
    const ahora = new Date();
    const rivalDistinto: FilaRivalDistinto[] = [];

    for (const r of resultados) {
      if (r.marcadorLocal === null || r.marcadorVisitante === null) continue; // sin jugar todavía

      const esLocal = normalizaNombre(r.local).includes(normalizaNombre(nombreBase));
      const nombreEquipoFila = esLocal ? r.local : r.visitante;
      const equipo = equipoIdPorSufijo.get(sufijoEquipo(nombreEquipoFila));
      if (!equipo) {
        omitidos++;
        continue;
      }

      const existente = existentePorClave.get(`${equipo.id}/${r.ronda}`);
      if (!existente) {
        omitidos++; // sin jornada creada todavía (sincroniza antes el calendario)
        continue;
      }

      const rival = nombreEquipoFila === r.local ? r.visitante : r.local;

      // DEFENSA EN PROFUNDIDAD: la fila tiene que ser contra el MISMO rival que la jornada
      // guardada. Si no, es de otra temporada (o de otro calendario): no se toca nada y
      // se cuenta en el resumen (ver `mismoRival`).
      if (!mismoRival(existente.rival as string | null, rival)) {
        rivalDistinto.push({
          equipo: equipo.nombre,
          ronda: r.ronda,
          rivalFACV: rival,
          rivalApp: (existente.rival as string | null) ?? "—",
        });
        omitidos++;
        continue;
      }

      // Punto 12: el marcador de una jornada que no ha llegado, o que no suma los
      // tableros del equipo, NO cuenta: ni se guarda ni pasa la jornada a "jugado".
      const valido = marcadorFACVCuenta({
        marcadorLocal: r.marcadorLocal,
        marcadorVisitante: r.marcadorVisitante,
        fechaHora: existente.fecha_hora as string | null,
        numTableros: equipo.numTableros,
        ahora,
      });
      if (!valido.cuenta) {
        // La futura es lo normal (la FACV puede poner "0 - 0" antes de jugarse): en
        // silencio, como las que llevan "-". Las otras dos se cuentan en el resumen.
        if (valido.motivo === "no-suma") {
          avisos.push(
            `${equipo.nombre} ronda ${r.ronda} (vs ${rival}): la FACV da ${formatearPunto(r.marcadorLocal)} – ` +
              `${formatearPunto(r.marcadorVisitante)}, que no suma los ${equipo.numTableros} tableros del equipo; se ignora`
          );
        } else if (valido.motivo === "sin-fecha") {
          avisos.push(
            `${equipo.nombre} ronda ${r.ronda} (vs ${rival}): la jornada no tiene fecha y no se puede saber si ya se ` +
              `jugó; se ignora el marcador de la FACV hasta que la tenga`
          );
        }
        continue;
      }

      const marcadorPropioFACV = esLocal ? r.marcadorLocal : r.marcadorVisitante;
      const marcadorRivalFACV = esLocal ? r.marcadorVisitante : r.marcadorLocal;

      const idsTableroDeEsteMatch = boardsPorLineup.get(lineupIdPorMatch.get(existente.id) ?? "") ?? [];
      const resultadosTablero = idsTableroDeEsteMatch
        .map((id) => resultadoPorBoard.get(id))
        .filter((v): v is number => v !== undefined);

      const decision = decidirEncuentro({
        marcadorPropioFACV,
        marcadorRivalFACV,
        resultadosTablero,
        totalTableros: idsTableroDeEsteMatch.length,
        marcadorPropioExistente: existente.marcador_propio,
        marcadorRivalExistente: existente.marcador_rival,
      });

      if (!decision.escribir) {
        if (decision.discrepancia) {
          const jornada: JornadaDiscrepancia = {
            matchId: existente.id as string,
            equipo: equipo.nombre,
            ronda: r.ronda,
            rival,
            fechaHora: existente.fecha_hora as string | null,
          };
          // Una fila y un aviso por jornada, aunque la sync pase por ella cada semana
          // (ver `claveDiscrepancia`). Nunca lanza.
          await registrarErrorUnaVez({
            origen: "servidor",
            ruta: "/club/jornadas/[id]",
            mensaje: mensajeDiscrepancia(jornada, decision.discrepancia, {
              nuestro: marcadorPropioFACV,
              rival: marcadorRivalFACV,
            }),
            clave: claveDiscrepancia(jornada),
          });
          discrepancias.push(
            `${equipo.nombre} ronda ${r.ronda} (vs ${rival}): ` +
              `el capitán registró ${formatearPunto(decision.discrepancia.nuestro)}–${formatearPunto(decision.discrepancia.rival)}, ` +
              `FACV registra ${formatearPunto(marcadorPropioFACV)}–${formatearPunto(marcadorRivalFACV)} — ` +
              `se mantiene el resultado por tablero, revisa la discrepancia`
          );
        }
        // Revisión final 1C, item 5: boards incompletos pero FACV confirma
        // que el encuentro se jugó — se marca 'jugado' SIN tocar marcador ni
        // board_results (esos siguen siendo cosa del capitán). Se evita el
        // update si ya estaba 'jugado' (nada que hacer, evita ruido/reintentos).
        if (decision.marcarJugado && existente.estado !== "jugado") {
          const { error } = await admin
            .from("matches")
            .update({ estado: "jugado" as const })
            .eq("id", existente.id);
          if (error) {
            errores.push(
              `${equipo.nombre} ronda ${r.ronda}: FACV confirma el resultado pero no se pudo marcar como jugado (${error.message})`
            );
          } else {
            avisos.push(
              `${equipo.nombre} ronda ${r.ronda} (vs ${rival}): ` +
                `FACV confirma el resultado (${formatearPunto(marcadorPropioFACV)}–${formatearPunto(marcadorRivalFACV)}) pero el capitán ` +
                `solo anotó ${resultadosTablero.length}/${idsTableroDeEsteMatch.length} tableros; se marca la jornada como jugada sin ` +
                `tocar el marcador — completa los resultados que faltan`
            );
          }
        }
        continue;
      }

      const { error } = await admin
        .from("matches")
        .update({
          marcador_propio: decision.marcadorPropio,
          marcador_rival: decision.marcadorRival,
          estado: "jugado" as const,
        })
        .eq("id", existente.id);
      if (error) {
        errores.push(`${equipo.nombre} ronda ${r.ronda}: no se pudo guardar el marcador (${error.message})`);
        continue;
      }
      actualizados++;
    }
    const avisoRival = avisoRivalDistinto(rivalDistinto);
    if (avisoRival) avisos.push(avisoRival);

    // --- 2. Clasificación ---

    const grupoToSufijo = new Map<string, Sufijo>();
    for (const r of resultados) {
      if (grupoToSufijo.has(r.grupo)) continue;
      const esLocal = normalizaNombre(r.local).includes(normalizaNombre(nombreBase));
      const nombreEquipoFila = esLocal ? r.local : r.visitante;
      grupoToSufijo.set(r.grupo, sufijoEquipo(nombreEquipoFila));
    }

    const enlaces = parseEnlacesClasificacionFACV(htmlCalendario, nombreBase);
    let standingsActualizados = 0;

    for (const enlace of enlaces) {
      const sufijo = grupoToSufijo.get(enlace.grupo);
      const equipo = sufijo ? equipoIdPorSufijo.get(sufijo) : undefined;
      if (!equipo) continue;

      // El enlace viene del HTML de la FACV, no de nosotros: solo se sigue si de
      // verdad apunta a chess-results (ver esUrlDeChessResults).
      if (!esUrlDeChessResults(enlace.url)) {
        avisos.push(`${equipo.nombre}: el enlace de clasificación no apunta a chess-results (${enlace.url})`);
        continue;
      }

      let paginaClasif: Response;
      try {
        paginaClasif = await fetchConLimite(enlace.url);
      } catch {
        avisos.push(`${equipo.nombre}: no se pudo descargar la clasificación de chess-results`);
        continue;
      }
      if (!paginaClasif.ok) {
        avisos.push(`${equipo.nombre}: chess-results devolvió ${motivoHttp(paginaClasif.status)} al pedir la clasificación`);
        continue;
      }

      const filas = parseClasificacionFACV(await paginaClasif.text());
      if (filas.length === 0) {
        avisos.push(`${equipo.nombre}: la página de chess-results no tiene clasificación (¿rediseño?)`);
        continue;
      }

      const nombreEquipoNorm = normalizaNombre(equipo.nombre);
      const filasStandings = filas.map((f) => ({
        team_id: equipo.id,
        posicion: f.posicion,
        club: f.club,
        puntos: f.puntos,
        es_nuestro: normalizaNombre(f.club) === nombreEquipoNorm,
      }));

      const resultadoReemplazo = await reemplazarStandingsEquipo(admin, equipo, filasStandings);
      if (!resultadoReemplazo.ok) {
        errores.push(resultadoReemplazo.mensaje);
        continue;
      }
      standingsActualizados++;
    }

    return { actualizados, omitidos, standingsActualizados, discrepancias, avisos, errores };
  } catch {
    return { ...vacio, error: "Error al procesar la sync de resultados FACV" };
  }
}

type AdminClient = ReturnType<typeof createAdminClient>;
type FilaStandingInsert = {
  team_id: string;
  posicion: number;
  club: string;
  puntos: number;
  es_nuestro: boolean;
};

/**
 * Reemplaza por completo las filas de `standings` de un equipo, de forma
 * recuperable: borrar+insertar no es atómico (una caída entre medias deja la
 * clasificación vacía), así que se guardan las filas PREVIAS antes de borrar
 * y, si el insert de las nuevas falla, se restauran (mismo patrón que el
 * reemplazo de tableros de convocatoria, ver
 * `src/app/equipos/[id]/convocatoria/actions.ts`). Si la restauración
 * también falla, el error resultante es un fallo compuesto bien audible: la
 * clasificación de ese equipo puede haber quedado vacía y hay que revisarla
 * a mano.
 */
async function reemplazarStandingsEquipo(
  admin: AdminClient,
  equipo: { id: string; nombre: string },
  filasNuevas: FilaStandingInsert[]
): Promise<{ ok: true } | { ok: false; mensaje: string }> {
  if (filasNuevas.length === 0) {
    return { ok: false, mensaje: `${equipo.nombre}: la clasificación nueva viene vacía, no se aplica` };
  }
  const posiciones = new Set(filasNuevas.map((f) => f.posicion));
  if (posiciones.size !== filasNuevas.length) {
    return { ok: false, mensaje: `${equipo.nombre}: la clasificación nueva tiene posiciones duplicadas, no se aplica` };
  }

  const { data: previas, error: previasError } = await admin
    .from("standings")
    .select("team_id, posicion, club, puntos, es_nuestro")
    .eq("team_id", equipo.id);
  if (previasError) {
    return { ok: false, mensaje: `${equipo.nombre}: no se pudo leer la clasificación anterior (${previasError.message})` };
  }

  const { error: deleteError } = await admin.from("standings").delete().eq("team_id", equipo.id);
  if (deleteError) {
    return { ok: false, mensaje: `${equipo.nombre}: ${deleteError.message}` };
  }

  const { error: insertError } = await admin.from("standings").insert(filasNuevas);
  if (!insertError) return { ok: true };

  if ((previas ?? []).length > 0) {
    const filasRestauracion = (previas ?? []).map((f) => ({
      team_id: f.team_id as string,
      posicion: f.posicion as number,
      club: f.club as string,
      puntos: f.puntos as number,
      es_nuestro: f.es_nuestro as boolean,
    }));
    const { error: restoreError } = await admin.from("standings").insert(filasRestauracion);
    if (restoreError) {
      return {
        ok: false,
        mensaje:
          `${equipo.nombre}: ${insertError.message} — además falló restaurar la clasificación anterior ` +
          `(${restoreError.message}); la clasificación de este equipo puede haber quedado vacía, revisar a mano`,
      };
    }
  }

  return {
    ok: false,
    mensaje: `${equipo.nombre}: ${insertError.message} (se restauró la clasificación anterior)`,
  };
}
