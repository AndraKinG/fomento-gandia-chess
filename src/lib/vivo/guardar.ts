import "server-only";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { aPgn, type Estado } from "@/lib/vivo/partida";
import { difundirChat, difundirPartida, difundirTorneo } from "@/lib/vivo/difundir";

/**
 * Lo que hace falta para GUARDAR un cambio en una partida en vivo y rematarlo: el mapeo
 * entre la fila y el estado, escribir y avisar a la mesa, apuntar en el chat y cerrar
 * el emparejamiento del torneo.
 *
 * POR QUÉ ESTÁ AQUÍ Y NO EN `jugar/actions.ts`, donde nació: aquel fichero es
 * `"use server"`, y en un fichero así TODA función exportada es una acción de servidor
 * que cualquiera puede llamar desde el navegador con los argumentos que quiera.
 * Exportar `cerrarEnElTorneo` desde allí para usarla en el cron habría dejado a
 * cualquier socio apuntarse un resultado en el torneo. Este módulo es de servidor
 * normal: lo importan las acciones (que comprueban quién eres antes de llamarlo) y el
 * cierre automático de partidas abandonadas (`abandonadas.ts`, desde el cron).
 *
 * NO COMPRUEBA PERMISOS: escribe con la clave de servicio lo que le digan. Esa
 * comprobación es de quien llama, y por eso nada de aquí puede acabar en un fichero
 * `"use server"` ni en un componente de cliente.
 */

/** Fila tal como se guarda, para no repetir el mapeo en cada acción. */
export type Fila = {
  id: string;
  /** Cuándo se abrió la mesa. Es la referencia del cron cuando nadie ha movido. */
  creada_en: string;
  blancas_id: string;
  negras_id: string;
  jugadas: string[];
  turno: "w" | "b";
  blancas_ms: number;
  negras_ms: number;
  base_ms: number;
  incremento_ms: number;
  ultima_jugada_en: string | null;
  resultado: string | null;
  motivo: string | null;
  /** Cuándo acabó (la pone `aFila` y el cierre sin jugada). */
  terminada_en?: string | null;
  club_pairing_id: string | null;
  /** La partida del repositorio donde se guardó, si alguien la guardó (0059). */
  game_id: string | null;
  tablas_ofrecidas_por: string | null;
  vuelta_pedida_por: string | null;
};

export function aEstado(f: Fila): Estado {
  return {
    jugadas: f.jugadas ?? [],
    cadencia: { baseMs: f.base_ms, incrementoMs: f.incremento_ms },
    reloj: {
      blancasMs: f.blancas_ms,
      negrasMs: f.negras_ms,
      turno: f.turno,
      ultimaJugadaEn: f.ultima_jugada_en ? Date.parse(f.ultima_jugada_en) : null,
    },
    resultado: (f.resultado as Estado["resultado"]) ?? null,
    motivo: (f.motivo as Estado["motivo"]) ?? null,
  };
}

/** Lo que hay que escribir de un estado. Se guarda entero para que la fila y la
 *  lógica no puedan discrepar. */
export function aFila(e: Estado) {
  return {
    jugadas: e.jugadas,
    turno: e.reloj.turno,
    blancas_ms: e.reloj.blancasMs,
    negras_ms: e.reloj.negrasMs,
    // AL TERMINAR, EL RELOJ SE PARA. `ultima_jugada_en` es lo que le dice al
    // navegador "sigue contando desde aquí": dejarla puesta en una partida acabada
    // hacía que el tablero final enseñara los milisegundos del instante de la última
    // jugada, o sea más tiempo del que quedaba de verdad.
    ultima_jugada_en:
      e.resultado !== null || e.reloj.ultimaJugadaEn === null
        ? null
        : new Date(e.reloj.ultimaJugadaEn).toISOString(),
    resultado: e.resultado,
    motivo: e.motivo,
    terminada_en: e.resultado ? new Date().toISOString() : null,
    // Cualquier jugada mata una oferta de tablas viva: aceptar unas tablas que se
    // ofrecieron hace cinco jugadas no es lo que nadie espera. Lo mismo con la
    // petición de volver: si la partida ha seguido, ya no hay nada que deshacer.
    tablas_ofrecidas_por: null,
    vuelta_pedida_por: null,
  };
}

/**
 * Lo que hay que hacer cuando una partida de TORNEO se acaba: escribir el resultado
 * en el emparejamiento.
 *
 * EL PGN YA NO VA SOLO AL REPOSITORIO (decisión del propietario, 2026-12-05): al acabar,
 * cualquiera de los dos puede guardarla con un botón (`guardarEnRepositorio`). Las
 * jugadas no se pierden mientras tanto: siguen en `live_games`.
 *
 * SE LLAMA DESDE TODOS LOS FINALES —mate, tiempo, abandono, tablas—, porque una
 * partida se puede acabar de muchas maneras y el torneo tiene que enterarse de
 * todas. El ELO del club no hay que tocarlo: se recalcula solo desde los
 * emparejamientos.
 *
 * Es idempotente: si el emparejamiento ya tiene resultado no se pisa, porque el
 * organizador puede haberlo corregido a mano y su palabra vale más que esto.
 */
export async function cerrarEnElTorneo(
  db: ReturnType<typeof createAdminClient>,
  fila: Fila,
  resultado: string
): Promise<void> {
  if (!fila.club_pairing_id) return;

  // `club_pairings.resultado` se guarda DESDE LAS BLANCAS, igual que en toda la app.
  const desdeBlancas = resultado === "1-0" ? "1" : resultado === "0-1" ? "0" : "0.5";

  // EL EMPAREJAMIENTO SE RECLAMA DE UNA VEZ, con una sola escritura condicionada, y no
  // "leer si está libre y luego escribir". Leyendo primero, dos cierres a la vez —el
  // cron de abandonadas y el jugador que reclama, o dos jugadores que abandonan y
  // reclaman en el mismo instante— veían los dos el emparejamiento vacío y metían DOS
  // veces el PGN en el repositorio. Así solo uno consigue la fila; el otro sale sin
  // hacer nada. Y si ya tenía resultado (el organizador lo corrigió a mano), tampoco se
  // pisa: su palabra vale más que esto.
  // La firma 'app' dice que lo apuntó la propia partida en vivo (nadie lo firmó a mano).
  // El trigger de la 0057 borra la propuesta pendiente al quedar `resultado` con valor.
  const { data: par, error: errorReclamar } = await db
    .from("club_pairings")
    .update({
      resultado: desdeBlancas,
      firma: "app",
      firmado_por: null,
      firmado_en: new Date().toISOString(),
    })
    .eq("id", fila.club_pairing_id)
    .is("resultado", null)
    .select("id, round_id")
    .maybeSingle();
  if (errorReclamar) {
    console.error("[torneo] no se pudo apuntar el resultado", fila.club_pairing_id, errorReclamar.message);
    return;
  }
  if (!par) return;

  const { data: ronda } = await db
    .from("club_rounds")
    .select("tournament_id")
    .eq("id", par.round_id)
    .maybeSingle();

  // A quien esté MIRANDO la pantalla del torneo, en vivo: el revalidate de abajo
  // solo refresca la siguiente navegación, no al que ya la tiene delante.
  if (ronda?.tournament_id) await difundirTorneo(ronda.tournament_id);

  revalidatePath("/club/jugar/torneos");
  revalidatePath("/club/jugar/torneos/ranking");
}

/**
 * Avisa en directo a la pantalla del torneo de un emparejamiento (para lo que cambia el
 * torneo desde Jugar: peticiones de jugar, partida guardada). Si no se encuentra el
 * torneo no pasa nada: la siguiente navegación lo verá igual.
 */
export async function difundirTorneoDelEmparejamiento(
  db: ReturnType<typeof createAdminClient>,
  pairingId: string
): Promise<void> {
  const { data } = await db
    .from("club_pairings")
    .select("club_rounds(tournament_id)")
    .eq("id", pairingId)
    .maybeSingle();
  const torneo = (data?.club_rounds as unknown as { tournament_id: string } | null)?.tournament_id;
  if (torneo) await difundirTorneo(torneo);
}

/**
 * Guarda en el repositorio de partidas una partida en vivo ya terminada, a nombre de
 * `duenoId` (uno de los dos jugadores: quien pulsa el botón), y la enlaza:
 * `live_games.game_id` y, si es de torneo y el emparejamiento no tiene partida,
 * `club_pairings.game_id` (el "Ver jugadas" del torneo).
 *
 * UNA SOLA VEZ AUNQUE PULSEN LOS DOS A LA VEZ: el enlace se reclama con una escritura
 * condicionada (`game_id is null`); quien pierde borra la fila que acababa de crear y
 * devuelve la del otro. Una fila por partida, como siempre (dos dejarían la misma
 * partida dos veces en las búsquedas).
 *
 * NO COMPRUEBA PERMISOS (ver cabecera): quien llama ya ha mirado que `duenoId` juega
 * esta partida y que está terminada.
 */
export async function guardarEnRepositorioCore(
  db: ReturnType<typeof createAdminClient>,
  fila: Fila,
  duenoId: string
): Promise<{ gameId: string } | { error: string }> {
  if (fila.game_id) return { gameId: fila.game_id };
  if (!fila.resultado) return { error: "La partida todavía no ha acabado." };

  const rivalId = duenoId === fila.blancas_id ? fila.negras_id : fila.blancas_id;
  const color = duenoId === fila.blancas_id ? "blancas" : "negras";
  // `games.resultado` se guarda desde quien la sube (1 = ganó él), como al subirla a mano.
  const resultadoMio =
    fila.resultado === "1/2-1/2"
      ? "0.5"
      : (fila.resultado === "1-0") === (color === "blancas")
        ? "1"
        : "0";

  const { data: nombres } = await db
    .from("players")
    .select("id, nombre")
    .in("id", [fila.blancas_id, fila.negras_id]);
  const nombre = new Map((nombres ?? []).map((n) => [n.id, n.nombre as string]));

  let evento = "Partida amistosa";
  let numeroRonda: number | null = null;
  if (fila.club_pairing_id) {
    const { data: par } = await db
      .from("club_pairings")
      .select("game_id, club_rounds(numero, club_tournaments(nombre))")
      .eq("id", fila.club_pairing_id)
      .maybeSingle();
    // YA SUBIDA A MANO desde el torneo ("Subir jugadas"): se reutiliza esa, sin crear
    // otra fila con la misma partida.
    if (par?.game_id) {
      const enlazada = await guardarYAvisar(db, fila.id, { game_id: par.game_id }, { soloSinPartida: true });
      if (enlazada) return { gameId: par.game_id as string };
      const { data: ahora } = await db.from("live_games").select("game_id").eq("id", fila.id).maybeSingle();
      return ahora?.game_id ? { gameId: ahora.game_id as string } : { gameId: par.game_id as string };
    }
    const ronda = par?.club_rounds as unknown as
      | { numero: number; club_tournaments: { nombre: string } | null }
      | null;
    evento = ronda?.club_tournaments?.nombre ?? "Torneo del club";
    numeroRonda = ronda?.numero ?? null;
  }

  // EL DÍA EN QUE SE JUGÓ, en hora de Madrid, y no el día en que alguien pulsa
  // "Guardar" (puede ser días después) ni el día UTC (a las 00:30 sería el anterior).
  const fecha = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(
    new Date(fila.terminada_en ?? Date.now())
  );
  const pgn = aPgn(aEstado(fila), {
    blancas: nombre.get(fila.blancas_id) ?? "Socio",
    negras: nombre.get(fila.negras_id) ?? "Socio",
    fecha,
    evento,
  });

  const { data: guardada, error } = await db
    .from("games")
    .insert({
      player_id: duenoId,
      fecha,
      ronda: numeroRonda,
      rival_nombre: nombre.get(rivalId) ?? "Socio",
      rival_id: rivalId,
      color,
      resultado: resultadoMio,
      torneo_texto: evento,
      pgn,
    })
    .select("id")
    .single();
  if (error || !guardada) {
    console.error("[partidas] no se pudo guardar en el repositorio", fila.id, error?.message);
    return { error: "No se ha podido guardar la partida. Prueba otra vez." };
  }

  const enlazada = await guardarYAvisar(db, fila.id, { game_id: guardada.id }, { soloSinPartida: true });
  if (!enlazada) {
    // La ha guardado el otro justo ahora: fuera la nuestra, vale la suya.
    await db.from("games").delete().eq("id", guardada.id);
    const { data: ahora } = await db.from("live_games").select("game_id").eq("id", fila.id).maybeSingle();
    return ahora?.game_id ? { gameId: ahora.game_id as string } : { error: "No se ha podido guardar la partida. Prueba otra vez." };
  }

  if (fila.club_pairing_id) {
    await db
      .from("club_pairings")
      .update({ game_id: guardada.id })
      .eq("id", fila.club_pairing_id)
      .is("game_id", null);
    // En el torneo sale "Ver jugadas": que lo vea ya quien lo tenga abierto.
    await difundirTorneoDelEmparejamiento(db, fila.club_pairing_id);
  }
  revalidatePath("/club/partidas");
  return { gameId: guardada.id };
}

/**
 * Deja constancia en el chat de algo que ha pasado en la partida.
 *
 * POR QUÉ SE GUARDA Y NO SE PINTA Y YA: si el rival dice que no a unas tablas, la
 * tarjeta desaparece y sin esto no queda ni rastro — parece que el mensaje se haya
 * perdido. Escrito en el chat, los dos ven qué se pidió y qué se contestó, y sigue
 * ahí al volver a la partida.
 *
 * Lo escribe el SERVIDOR con clave de servicio, así que la política del chat no
 * cambia: el cliente sigue sin poder escribir en nombre de nadie.
 */
export async function apuntarEnElChat(
  db: ReturnType<typeof createAdminClient>,
  partidaId: string,
  evento: string,
  texto: string
): Promise<void> {
  try {
    const { data } = await db
      .from("live_chat")
      .insert({ live_game_id: partidaId, player_id: null, evento, texto })
      .select("id, player_id, texto, evento, creado_en")
      .single();
    if (data) await difundirChat(partidaId, data as Record<string, unknown>);
  } catch {
    // Que no se pueda apuntar no puede tumbar la jugada, que ya está hecha.
  }
}

/**
 * Guarda el cambio y AVISA a la mesa por difusión.
 *
 * Las dos cosas juntas y en una sola función para que no se pueda escribir un
 * cambio sin avisarlo: cada vez que eso pasara, los dos jugadores se quedarían
 * esperando al reintento sin saber por qué.
 */
export async function guardarYAvisar(
  db: ReturnType<typeof createAdminClient>,
  partidaId: string,
  cambio: Record<string, unknown>,
  opciones: {
    soloSiSigueIgual?: { ultimaJugadaEn: string };
    soloSinPartida?: boolean;
    soloSinResultado?: boolean;
  } = {}
): Promise<Record<string, unknown> | null> {
  let cambiar = db.from("live_games").update(cambio).eq("id", partidaId);
  // `soloSinResultado`: lo usan TODAS las acciones de los jugadores (auditoría del
  // 2026-12-07). Escriben a partir de la fila que leyeron; sin esto, una jugada que
  // llegaba justo después de un abandono (o de unas tablas, o de perder por tiempo)
  // reescribía la partida con `resultado: null` y la "resucitaba" con el emparejamiento
  // del torneo ya apuntado. Si devuelve null, la partida ya había terminado: quien llama
  // no remata nada (ni torneo ni chat).
  if (opciones.soloSinResultado) cambiar = cambiar.is("resultado", null);
  // `soloSinPartida`: solo si nadie la ha guardado aún en el repositorio (ver
  // `guardarEnRepositorioCore`).
  if (opciones.soloSinPartida) cambiar = cambiar.is("game_id", null);
  // `soloSiSigueIgual`: el cambio solo entra si la partida está EXACTAMENTE como se
  // leyó —sin resultado y con la misma última jugada—. Lo usa el cierre automático
  // (`abandonadas.ts`), que escribe sin que nadie lo pida a partir de una fila leída
  // antes: si mientras tanto alguien la cerró, movió o devolvió una jugada, escribir
  // pisaría ese cambio con la foto vieja. En ese caso no se toca nada y se devuelve
  // null, así que quien llama sabe que el remate (chat y torneo) no le toca.
  if (opciones.soloSiSigueIgual) {
    cambiar = cambiar
      .is("resultado", null)
      .eq("ultima_jugada_en", opciones.soloSiSigueIgual.ultimaJugadaEn);
  }
  const { data, error } = await cambiar.select("*").maybeSingle();
  // Un fallo de la base no puede confundirse con "no había nada que cambiar": si no, un
  // error que se repite dejaría la partida sin guardar todos los días sin rastro.
  if (error) console.error("[partidas] no se pudo guardar el cambio", partidaId, error.message);
  if (data) await difundirPartida(partidaId, data as Record<string, unknown>);
  return (data as Record<string, unknown> | null) ?? null;
}

/** Nombre de una ficha, para escribirlo en el chat. */
export async function nombreDe(
  db: ReturnType<typeof createAdminClient>,
  playerId: string
): Promise<string> {
  const { data } = await db.from("players").select("nombre").eq("id", playerId).maybeSingle();
  return (data?.nombre as string | undefined) ?? "Un socio";
}
