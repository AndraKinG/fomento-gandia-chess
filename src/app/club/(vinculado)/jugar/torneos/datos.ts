import type { SupabaseClient } from "@supabase/supabase-js";
import type { RondaJugada } from "@/lib/club/clasificacion";
import { recalcular, type PartidaElo } from "@/lib/club/elo";
import { nombreDeFila } from "@/lib/club/nombre-socio";
import type { Incomparecencia } from "@/lib/club/situacion";
import type { Firma, Valor } from "@/lib/torneos/resultado-jugadores";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Cliente = SupabaseClient<any, "public", any>;

export type TorneoInterno = {
  id: string;
  nombre: string;
  sistema: "liguilla" | "suizo";
  estado: "inscripcion" | "en_curso" | "terminado";
  rondasTotales: number | null;
  fechaInicio: string | null;
  notas: string | null;
  /** Cuenta que lo creó (0015). null si esa cuenta ya no existe. */
  creadoPor: string | null;
  /**
   * Dónde se organiza (migración 0050). `chesspairings` = presencial, emparejado y
   * puntuado allí; aquí la pantalla es SOLO LECTURA para no tener dos clasificaciones.
   */
  organizadoEn: "app" | "chesspairings";
  /** Su página pública en ChessPairings, si se organiza allí. */
  urlPublica: string | null;
  /** Sorteo de color de la ronda 1 (migración 0058). null = aún no sorteado. */
  colorInicial: "blancas" | "negras" | null;
  /** Descansos pedidos de medio punto por jugador (0060). */
  byesMedioPunto: number;
  /** En las últimas N rondas un descanso pedido vale 0 (0060). */
  rondasFinalesSinBye: number;
  /** Descansos pedidos ("no vengo a la ronda X"), de todos (0060). */
  descansosPedidos: { ficha: string; ronda: number }[];
  /** Torneo por parejas (0062): se empareja y se clasifica por parejas. */
  porParejas: boolean;
  /** Cadencia (0023): de ella sale la modalidad y el ELO con el que se siembra. */
  baseMin: number;
  incrementoS: number;
  /** Las parejas del torneo (0062), en orden de creación. Vacío si no es por parejas. */
  parejas: { id: string; nombre: string }[];
  inscritos: {
    ficha: string;
    nombre: string;
    eloInicial: number;
    /** Número de emparejamiento (0058). null = aún sin orden inicial. */
    tpn: number | null;
    /** ELO con el que se ordenó (0058). null = no tenía. */
    eloSiembra: number | null;
    /** Primera ronda en la que se le empareja (0060). 1 salvo incorporación tardía. */
    entraEnRonda: number;
    /** Primera ronda en la que ya NO se le empareja (0060). null = sigue. */
    retiradoDesde: number | null;
    /** Su pareja y su tablero, en un torneo por parejas (0062). */
    pareja: string | null;
    tablero: 1 | 2 | null;
  }[];
  rondas: (RondaJugada & {
    id: string;
    /** Cuándo se juega la ronda (migración 0037). null = sin hora puesta. */
    fechaHora: string | null;
    pares: {
      id: string;
      mesa: number;
      gameId: string | null;
      /** Resultado apuntado por un jugador y sin confirmar todavía (migración 0057). */
      resultadoPropuesto: Valor | null;
      /** FICHA de quien lo propuso. */
      propuestoPor: string | null;
      /** Cómo se dio por bueno el resultado. null en los de antes de la 0057. */
      firma: Firma | null;
      /** FICHA de quien lo firmó (el rival, el jugador solo o el de la junta). */
      firmadoPor: string | null;
      /** Quién no se presentó (0060). null = se jugó (o aún no hay resultado). */
      incomparecencia: Incomparecencia | null;
    }[];
  })[];
};

/**
 * Lee un torneo interno completo: inscritos, rondas y emparejamientos.
 *
 * Compartido por las acciones y las pantallas para que las dos vean exactamente
 * lo mismo. Si la pantalla leyera por su cuenta, podría enseñar una clasificación
 * calculada con datos distintos de los que usó el emparejador.
 *
 * UN FALLO AL LEER NO ES "NO HAY NADA" (fallo del 2026-12-06): antes se ignoraban los
 * errores, y un corte puntual al leer los emparejamientos dejaba las rondas vacías —el
 * emparejador sacaba una ronda con revanchas, como si nadie hubiera jugado—. Ahora
 * LANZA: quien llama se para (las acciones devuelven un error; la pantalla, la de error).
 * null solo significa que el torneo no existe.
 */
export async function leerTorneo(
  supabase: Cliente,
  id: string
): Promise<TorneoInterno | null> {
  const { data: t, error: errorTorneo } = await supabase
    .from("club_tournaments")
    .select(
      "id, nombre, sistema, estado, rondas_totales, fecha_inicio, notas, creado_por, organizado_en, url_publica, color_inicial, byes_medio_punto, rondas_finales_sin_bye, por_parejas, base_min, incremento_s"
    )
    .eq("id", id)
    .maybeSingle();
  if (errorTorneo) throw new Error(`No se ha podido leer el torneo: ${errorTorneo.message}`);
  if (!t) return null;

  const [
    { data: inscritos, error: errorInscritos },
    { data: rondas, error: errorRondas },
    { data: pedidos, error: errorPedidos },
    { data: parejas, error: errorParejas },
  ] = await Promise.all([
    supabase
      .from("club_tournament_players")
      .select("player_id, elo_inicial, tpn, elo_siembra, entra_en_ronda, retirado_desde, team_id, tablero, players(nombre, apodo)")
      .eq("tournament_id", id)
      .order("elo_inicial", { ascending: false }),
    supabase
      .from("club_rounds")
      .select("id, numero, descansa_id, fecha_hora")
      .eq("tournament_id", id)
      .order("numero"),
    supabase.from("club_tournament_byes").select("player_id, ronda").eq("tournament_id", id).order("ronda"),
    supabase.from("club_tournament_teams").select("id, nombre").eq("tournament_id", id).order("created_at"),
  ]);
  const errorLista = errorInscritos ?? errorRondas ?? errorPedidos ?? errorParejas;
  if (errorLista) throw new Error(`No se ha podido leer el torneo: ${errorLista.message}`);

  const idsRondas = (rondas ?? []).map((r) => r.id);
  const { data: pares, error: errorPares } =
    idsRondas.length > 0
      ? await supabase
          .from("club_pairings")
          .select(
            "id, round_id, mesa, blancas_id, negras_id, resultado, game_id, resultado_propuesto, propuesto_por, firma, firmado_por, incomparecencia"
          )
          .in("round_id", idsRondas)
          .order("mesa")
      : { data: [], error: null };
  if (errorPares) throw new Error(`No se ha podido leer el torneo: ${errorPares.message}`);

  return {
    id: t.id,
    nombre: t.nombre,
    sistema: t.sistema,
    estado: t.estado,
    rondasTotales: t.rondas_totales,
    fechaInicio: t.fecha_inicio,
    notas: t.notas,
    creadoPor: t.creado_por ?? null,
    organizadoEn: t.organizado_en === "chesspairings" ? "chesspairings" : "app",
    urlPublica: (t.url_publica as string | null) ?? null,
    colorInicial:
      t.color_inicial === "blancas" || t.color_inicial === "negras" ? t.color_inicial : null,
    byesMedioPunto: t.byes_medio_punto ?? 2,
    rondasFinalesSinBye: t.rondas_finales_sin_bye ?? 1,
    descansosPedidos: (pedidos ?? []).map((p) => ({ ficha: p.player_id as string, ronda: p.ronda as number })),
    porParejas: t.por_parejas === true,
    baseMin: (t.base_min as number | null) ?? 10,
    incrementoS: (t.incremento_s as number | null) ?? 5,
    parejas: (parejas ?? []).map((p) => ({ id: p.id as string, nombre: p.nombre as string })),
    inscritos: (inscritos ?? []).map((i) => ({
      ficha: i.player_id,
      nombre: nombreDeFila(i.players),
      eloInicial: i.elo_inicial,
      tpn: i.tpn ?? null,
      eloSiembra: i.elo_siembra ?? null,
      entraEnRonda: i.entra_en_ronda ?? 1,
      retiradoDesde: i.retirado_desde ?? null,
      pareja: (i.team_id as string | null) ?? null,
      tablero: i.tablero === 1 || i.tablero === 2 ? i.tablero : null,
    })),
    rondas: (rondas ?? []).map((r) => {
      const suyos = (pares ?? []).filter((p) => p.round_id === r.id);
      return {
        id: r.id,
        numero: r.numero,
        fechaHora: r.fecha_hora ?? null,
        descansa: r.descansa_id,
        emparejamientos: suyos.map((p) => ({
          blancas: p.blancas_id,
          negras: p.negras_id,
          resultado: p.resultado as "1" | "0.5" | "0" | null,
          incomparecencia: (p.incomparecencia as Incomparecencia | null) ?? null,
        })),
        pares: suyos.map((p) => ({
          id: p.id,
          mesa: p.mesa,
          gameId: p.game_id,
          resultadoPropuesto: (p.resultado_propuesto as Valor | null) ?? null,
          propuestoPor: (p.propuesto_por as string | null) ?? null,
          firma: (p.firma as Firma | null) ?? null,
          firmadoPor: (p.firmado_por as string | null) ?? null,
          incomparecencia: (p.incomparecencia as Incomparecencia | null) ?? null,
        })),
      };
    }),
  };
}

export type FilaRanking = {
  ficha: string;
  nombre: string;
  elo: number;
  partidas: number;
  eloOficial: number;
};

/**
 * Ranking de ELO interno del club.
 *
 * Se calcula recorriendo TODAS las partidas con resultado de TODOS los torneos
 * internos, en orden de juego, y no se guarda en ninguna tabla. Es la decisión del
 * módulo de ELO: si se acumulara, corregir el resultado de una ronda antigua
 * dejaría el ranking mal para siempre.
 *
 * A escala de club (unos cuantos torneos al año) recorrer todo es instantáneo.
 */
export async function leerRanking(supabase: Cliente): Promise<FilaRanking[]> {
  const [{ data: torneos }, { data: inscritos }] = await Promise.all([
    supabase
      .from("club_tournaments")
      .select("id, created_at")
      .order("created_at"),
    supabase
      .from("club_tournament_players")
      .select("player_id, elo_inicial, tournament_id, players(nombre, apodo, de_prueba)"),
  ]);

  const idsTorneos = (torneos ?? []).map((t) => t.id);
  if (idsTorneos.length === 0) return [];

  const { data: rondas } = await supabase
    .from("club_rounds")
    .select("id, numero, tournament_id")
    .in("tournament_id", idsTorneos)
    .order("numero");

  const idsRondas = (rondas ?? []).map((r) => r.id);
  const { data: pares } =
    idsRondas.length > 0
      ? await supabase
          .from("club_pairings")
          .select("round_id, blancas_id, negras_id, resultado")
          .in("round_id", idsRondas)
          .not("resultado", "is", null)
          // Una incomparecencia no es una partida: no mueve el ELO del club (0060).
          .is("incomparecencia", null)
      : { data: [] };

  // Orden de juego: por torneo (fecha de creación) y dentro de él por ronda.
  const ordenTorneo = new Map(idsTorneos.map((id, i) => [id, i]));
  const rondaPorId = new Map((rondas ?? []).map((r) => [r.id, r]));
  const partidas: PartidaElo[] = (pares ?? [])
    .map((p) => ({ p, r: rondaPorId.get(p.round_id) }))
    .filter((x) => x.r)
    .sort(
      (a, b) =>
        (ordenTorneo.get(a.r!.tournament_id) ?? 0) -
          (ordenTorneo.get(b.r!.tournament_id) ?? 0) ||
        a.r!.numero - b.r!.numero
    )
    .map(({ p }) => ({
      blancas: p.blancas_id,
      negras: p.negras_id,
      resultado: p.resultado as "1" | "0.5" | "0",
    }));

  // ELO de partida de cada uno: el de su primera inscripción, que es de donde
  // arrancó su historia en el club.
  const inicial: Record<string, number> = {};
  const nombres = new Map<string, string>();
  const oficial: Record<string, number> = {};
  // Posición del torneo del que salió el ELO de partida elegido para cada uno,
  // para poder quedarse con el más antiguo. Sin guardarla no hay con qué comparar.
  const desdeTorneo = new Map<string, number>();

  // LA FICHA DE PRUEBAS NO ENTRA EN EL RANKING DEL CLUB (migración 0040), y este es
  // el sitio donde más importa: si el propietario prueba un torneo con resultados, la
  // ficha se ganaría un ELO de club que vería todo el mundo — y ese torneo ya no se
  // puede borrar, porque tener resultados es justo lo que lo impide. Se descarta aquí,
  // en el único sitio que decide quién sale en el ranking, y no en cada pantalla.
  const dePrueba = new Set(
    (inscritos ?? [])
      .filter((i) => (i.players as unknown as { de_prueba?: boolean } | null)?.de_prueba)
      .map((i) => i.player_id as string)
  );

  for (const i of (inscritos ?? []).filter((i) => !dePrueba.has(i.player_id))) {
    nombres.set(
      i.player_id,
      nombreDeFila(i.players)
    );
    const posicion = ordenTorneo.get(i.tournament_id) ?? 0;
    // El ELO oficial de referencia: el de su inscripción más reciente.
    const anteriorOficial = desdeTorneo.get(i.player_id + ":oficial") ?? -1;
    if (posicion >= anteriorOficial) {
      oficial[i.player_id] = i.elo_inicial;
      desdeTorneo.set(i.player_id + ":oficial", posicion);
    }
    // El ELO de partida del ranking: el del torneo MÁS ANTIGUO en el que entró,
    // que es donde arranca su historia en el club.
    const anterior = desdeTorneo.get(i.player_id);
    if (anterior === undefined || posicion < anterior) {
      inicial[i.player_id] = i.elo_inicial;
      desdeTorneo.set(i.player_id, posicion);
    }
  }

  const estado = recalcular(partidas, inicial);

  return Object.entries(estado)
    // `recalcular` recorre las partidas, así que puede devolver a la ficha de pruebas
    // aunque no esté en `inicial`: se vuelve a descartar aquí, que es la salida.
    .filter(([ficha]) => !dePrueba.has(ficha))
    .map(([ficha, e]) => ({
      ficha,
      nombre: nombres.get(ficha) ?? "Socio",
      elo: e.elo,
      partidas: e.partidas,
      eloOficial: oficial[ficha] ?? e.elo,
    }))
    .sort((a, b) => b.elo - a.elo || a.nombre.localeCompare(b.nombre));
}
