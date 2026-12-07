"use server";

import { after } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sesionVerificada } from "@/lib/auth/sesion";
import { avisar } from "@/lib/avisos/enviar";
import { registrarError } from "@/lib/errores/registrar";
import { destinatariosJunta } from "@/lib/avisos/junta";
import { nombreVisible } from "@/lib/club/nombre-socio";
import {
  avisoPropuesta,
  avisoRechazo,
  destinatariosRechazo,
  esDesenlace,
  esValor,
  propuestasPendientes,
  quePuede,
  valorDesde,
  type Desenlace,
  type ParaDecidir,
  type Valor,
} from "@/lib/torneos/resultado-jugadores";
import { ELO_POR_DEFECTO } from "@/lib/club/elo";
import { claveDeNombre, validarInvitado } from "@/lib/torneos/invitado";
import { buscarFicha, indicePorNombre } from "@/lib/import/cruzar-nombres";
import {
  desenlaceTrasEmpezar,
  mismasFichas,
  motivoParaNoApuntarse,
  NO_TIENE_FICHA,
  YA_CERRADO,
} from "@/lib/torneos/autoinscripcion";
import { calendarioLiguilla } from "@/lib/club/emparejar";
import { juegaLaRonda } from "@/lib/club/situacion";
import { ordenInicial, tpnsCompletos } from "@/lib/club/siembra";
import { prepararNoticiaTorneo } from "@/lib/noticias/torneo";
import { instanteDesdeHoraMadrid } from "@/lib/fecha-madrid";
import { leerTorneo, type TorneoInterno } from "./datos";
import { refrescar } from "./refrescar";
import { decidirRonda, decidirRondaParejas } from "./decidir-ronda";
import { leerFuerzaParaSiembra } from "./siembra-bd";
import { MENSAJE_PARTIDA_ABIERTA, seAbrioUnaPartida, soltarTerminadas, volverAAtar } from "@/lib/vivo/partidas-de-mesas";
import { modalidadDeCadencia } from "@/lib/club/modalidad";
import { esEnlaceChessPairings, idDesdeEnlace, resolverEnlacePublico } from "@/lib/import/chesspairings";
import { motivoParaNoBorrarRonda } from "@/lib/club/borrar-ronda";
import { estadosDeLosQueSeViene } from "@/lib/torneos/cambio-estado";

type Resultado = {
  error?: string;
  id?: string;
  /**
   * Un aviso que NO es un error: la cosa se ha hecho, pero hay algo que decir. Nació
   * para las revanchas del suizo (hasta el 2026-08-26 pasaban en silencio); desde el
   * holandés (2026-12-04) ya no hay revanchas, y lo usan el color que se rompió para no
   * repetir rival y el emparejamiento aproximado.
   */
  aviso?: string;
};

/**
 * Tope de rondas que se deja elegir en un suizo. No es el tope sin repetir (`ceil(N/2)`,
 * que depende de cuántos se apunten y se mira al generar la ronda 1): es solo un límite
 * de cordura para lo que llega del navegador.
 */
const RONDAS_MAXIMAS = 15;
const ELIGE_RONDAS = `Elige cuántas rondas tendrá el suizo (de 1 a ${RONDAS_MAXIMAS}).`;

/** Lo que llega del navegador no es de fiar: entero de 1 a RONDAS_MAXIMAS, o nada. */
function rondasValidas(rondas: unknown): rondas is number {
  return typeof rondas === "number" && Number.isInteger(rondas) && rondas >= 1 && rondas <= RONDAS_MAXIMAS;
}

/**
 * La regla de los descansos pedidos (0060), lo que llega del navegador: dos enteros de 0
 * a RONDAS_MAXIMAS. Sin nada, los de por defecto (2 de medio punto; la última ronda, a 0).
 */
function reglaValida(
  byesMedioPunto: unknown,
  rondasFinalesSinBye: unknown
): { byes_medio_punto: number; rondas_finales_sin_bye: number } | { error: string } {
  const entero = (v: unknown, defecto: number) => (v === undefined || v === null ? defecto : v);
  const medio = entero(byesMedioPunto, 2);
  const finales = entero(rondasFinalesSinBye, 1);
  const ok = (v: unknown) => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= RONDAS_MAXIMAS;
  if (!ok(medio) || !ok(finales)) {
    return { error: `Los descansos pedidos van de 0 a ${RONDAS_MAXIMAS}.` };
  }
  return { byes_medio_punto: medio as number, rondas_finales_sin_bye: finales as number };
}

/**
 * ¿Tiene el torneo alguna ronda? Defensa extra de las acciones que solo valen antes de
 * empezar: el estado 'inscripcion' debería bastar, pero si alguna vez queda una ronda en
 * un torneo en inscripción (un fallo a medias), no se cambia ni el formato ni la lista.
 * Un fallo al leer NO es "no hay rondas": se devuelve el error. Sin exportar: en un
 * fichero "use server" lo exportado se puede llamar desde el navegador.
 */
async function tieneRondas(
  supabase: Awaited<ReturnType<typeof createServerSupabase>>,
  tournamentId: string
): Promise<{ hay: boolean } | { error: string }> {
  const { count, error } = await supabase
    .from("club_rounds")
    .select("id", { count: "exact", head: true })
    .eq("tournament_id", tournamentId);
  if (error) return { error: error.message };
  if (count === null) return { error: "No se ha podido comprobar las rondas del torneo. Prueba otra vez." };
  return { hay: count > 0 };
}

/** Crea un torneo interno. Lo organizan junta y admin. */
export async function crearTorneoInterno(datos: {
  nombre: string;
  sistema: string;
  fechaInicio?: string;
  notas?: string;
  baseMin?: number;
  incrementoS?: number;
  /** 'app' = se juega aquí; 'chesspairings' = presencial, organizado fuera. */
  organizadoEn?: string;
  /** La página pública del torneo en ChessPairings, si se organiza allí. */
  urlPublica?: string;
  /**
   * Rondas del suizo, obligatorias si se juega en la app (FIDE C.04.1 art. 1: se
   * declaran antes de empezar). En liguilla salen solas; en ChessPairings, allí.
   */
  rondas?: number;
  /** Descansos pedidos de medio punto por jugador (0060, solo suizo). Por defecto 2. */
  byesMedioPunto?: number;
  /** En las últimas N rondas un descanso pedido vale 0 (0060). Por defecto 1. */
  rondasFinalesSinBye?: number;
  /** Torneo por parejas (0062). Solo en los que se juegan en la app. */
  porParejas?: boolean;
}): Promise<Resultado> {
  const sesion = await sesionVerificada();
  if (!sesion?.esJunta) return { error: "No autorizado" };

  const nombre = datos.nombre.trim();
  if (!nombre) return { error: "Ponle un nombre al torneo." };
  if (datos.sistema !== "liguilla" && datos.sistema !== "suizo") {
    return { error: "Elige el sistema de juego." };
  }
  // La cadencia con los mismos topes que los retos y que el CHECK de la base
  // (0023). Se valida aquí y no solo en el selector: lo que llega del cliente
  // no es de fiar, y el CHECK contestaría con un error de Postgres ilegible.
  const baseMin = Math.round(datos.baseMin ?? 10);
  const incrementoS = Math.round(datos.incrementoS ?? 5);
  if (!(baseMin >= 1 && baseMin <= 180)) return { error: "El tiempo va de 1 a 180 minutos." };
  if (!(incrementoS >= 0 && incrementoS <= 60)) {
    return { error: "El incremento va de 0 a 60 segundos." };
  }

  // DÓNDE SE ORGANIZA (migración 0050). 'app' por defecto: un torneo sin decir nada es
  // de los de siempre, que se juegan aquí.
  const organizadoEn = datos.organizadoEn === "chesspairings" ? "chesspairings" : "app";
  let rondasTotales: number | null = null;
  if (datos.sistema === "suizo" && organizadoEn === "app") {
    if (!rondasValidas(datos.rondas)) return { error: ELIGE_RONDAS };
    rondasTotales = datos.rondas;
  }
  const regla = reglaValida(datos.byesMedioPunto, datos.rondasFinalesSinBye);
  if ("error" in regla) return regla;
  const url = datos.urlPublica?.trim() || null;
  // LA MISMA PUERTA QUE AL CAMBIAR EL ENLACE (`ponerUrlPublica`): solo ChessPairings, y
  // el atajo que reparte su botón de compartir se resuelve ya al crear. Antes aquí bastaba
  // con que empezara por http, y el servidor acababa pidiendo esa dirección en cada visita.
  if (url && organizadoEn === "chesspairings" && !esEnlaceChessPairings(url)) {
    return {
      error:
        "Ese enlace no es de ChessPairings. Copia el que da su botón de compartir: empieza por https://my.chesspairings.org",
    };
  }
  // Un torneo de la app no lleva enlace de fuera, y guardarlo sería sembrar la duda de
  // quién manda en la clasificación.
  const urlPublica =
    organizadoEn === "chesspairings" && url ? await resolverEnlacePublico(url) : null;

  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("club_tournaments")
    .insert({
      nombre,
      sistema: datos.sistema,
      organizado_en: organizadoEn,
      url_publica: urlPublica,
      fecha_inicio: datos.fechaInicio?.trim() || null,
      notas: datos.notas?.trim() || null,
      creado_por: sesion.userId,
      base_min: baseMin,
      incremento_s: incrementoS,
      rondas_totales: rondasTotales,
      // POR PAREJAS solo en la app: en ChessPairings el formato lo lleva ChessPairings.
      por_parejas: datos.porParejas === true && organizadoEn === "app",
      ...regla,
    })
    .select("id")
    .single();
  if (error) return { error: error.message };

  await refrescar();
  return { id: data.id };
}

/**
 * Cambia el sistema (suizo o liguilla) y, en suizo, las rondas. Solo antes de la ronda 1
 * y solo en los torneos que se juegan en la app: con una ronda jugada, cambiar de sistema
 * dejaría lo jugado sin sentido, y en ChessPairings el formato lo lleva ChessPairings.
 *
 * En liguilla `rondas_totales` vuelve a null: sale sola al generar la ronda 1 (N−1 o N).
 */
export async function cambiarFormato(
  tournamentId: string,
  datos: {
    sistema: "suizo" | "liguilla";
    rondas?: number;
    /** La regla de los descansos pedidos (0060). Sin ella, la que ya tenga. */
    byesMedioPunto?: number;
    rondasFinalesSinBye?: number;
  }
): Promise<Resultado> {
  const sesion = await sesionVerificada();
  if (!sesion?.esJunta) return { error: "No autorizado" };

  const YA_EMPEZADO = "El torneo ya ha empezado: el formato ya no se puede cambiar.";
  const supabase = await createServerSupabase();
  const { data: torneo, error: errorLeer } = await supabase
    .from("club_tournaments")
    .select("estado, organizado_en, por_parejas")
    .eq("id", tournamentId)
    .maybeSingle();
  if (errorLeer) return { error: errorLeer.message };
  if (!torneo) return { error: "Ese torneo no existe." };
  if (torneo.organizado_en !== "app") return { error: "Este torneo se lleva en ChessPairings." };
  if (torneo.estado !== "inscripcion") return { error: YA_EMPEZADO };
  // Por parejas (0062) no hay descansos pedidos: su regla no se toca.
  if (torneo.por_parejas === true && (datos?.byesMedioPunto !== undefined || datos?.rondasFinalesSinBye !== undefined)) {
    return { error: "Por parejas no hay descansos pedidos." };
  }
  const rondas = await tieneRondas(supabase, tournamentId);
  if ("error" in rondas) return { error: rondas.error };
  if (rondas.hay) return { error: YA_EMPEZADO };

  // Lo que llega del navegador no es de fiar, tampoco el sistema.
  const sistema = datos?.sistema;
  if (sistema !== "suizo" && sistema !== "liguilla") return { error: "Elige el sistema de juego." };
  let rondasTotales: number | null = null;
  if (sistema === "suizo") {
    if (!rondasValidas(datos.rondas)) return { error: ELIGE_RONDAS };
    rondasTotales = datos.rondas;
  }
  let regla: Partial<{ byes_medio_punto: number; rondas_finales_sin_bye: number }> = {};
  // LOS DOS O NINGUNO: con uno solo, `reglaValida` pondría el otro a su valor por defecto
  // y se perdería lo que ya tenía guardado.
  if (datos.byesMedioPunto !== undefined && datos.rondasFinalesSinBye !== undefined) {
    const leida = reglaValida(datos.byesMedioPunto, datos.rondasFinalesSinBye);
    if ("error" in leida) return leida;
    regla = leida;
  }

  // CONDICIONADO A QUE SIGA EN INSCRIPCIÓN: si otro de la junta genera la ronda 1 entre
  // la lectura y aquí, no se cambia el formato de un torneo ya empezado.
  const { data: escrito, error } = await supabase
    .from("club_tournaments")
    .update({ sistema, rondas_totales: rondasTotales, ...regla })
    .eq("id", tournamentId)
    .eq("estado", "inscripcion")
    .eq("organizado_en", "app")
    .select("id")
    .maybeSingle();
  if (error) return { error: error.message };
  if (!escrito) return { error: YA_EMPEZADO };

  await refrescar(tournamentId);
  return {};
}

/**
 * Inscribe o quita a un jugador.
 *
 * Al inscribirse se guarda una foto de su ELO de partida, que sale del ELO
 * oficial que tenga. Solo se puede tocar la lista mientras el torneo no ha
 * empezado: cambiar los inscritos con rondas jugadas dejaría el calendario y la
 * clasificación sin sentido.
 */
export async function cambiarInscripcion(
  tournamentId: string,
  playerId: string,
  inscribir: boolean
): Promise<Resultado> {
  const sesion = await sesionVerificada();
  if (!sesion?.esJunta) return { error: "No autorizado" };

  const supabase = await createServerSupabase();
  const { data: torneo } = await supabase
    .from("club_tournaments")
    .select("estado, por_parejas")
    .eq("id", tournamentId)
    .single();
  const YA_EMPEZADO = "El torneo ya ha empezado: no se puede cambiar la lista de inscritos.";
  if (torneo?.estado !== "inscripcion") return { error: YA_EMPEZADO };
  // Por parejas se inscribe la PAREJA entera (`crearPareja`): un jugador suelto no juega.
  if (torneo.por_parejas === true) return { error: POR_PAREJAS };
  const rondas = await tieneRondas(supabase, tournamentId);
  if ("error" in rondas) return { error: rondas.error };
  if (rondas.hay) return { error: YA_EMPEZADO };

  // LLEGAR TARDE A LA RONDA 1 (auditoría del 2026-12-07). Entre la comprobación de
  // arriba y la escritura, otra persona de la junta puede haber arrancado el torneo y
  // releído ya la lista: el alta quedaba inscrita sin TPN ni mesa (y en la ronda 2 se
  // recalculaba el orden inicial de todos), o la baja se iba con su mesa ya puesta. Se
  // mira después, igual que en `apuntarme`, y se deshace lo que llegó tarde.
  const columnas = "tournament_id, player_id, elo_inicial, tpn, elo_siembra, created_at";
  if (!inscribir) {
    const { data: quitadas, error } = await supabase
      .from("club_tournament_players")
      .delete()
      .eq("tournament_id", tournamentId)
      .eq("player_id", playerId)
      .select(columnas);
    if (error) return { error: error.message };
    await refrescar(tournamentId);
    const fila = (quitadas ?? [])[0];
    if (!fila) return {};
    const desenlace = await desenlaceSiHaEmpezado(createAdminClient(), tournamentId, playerId);
    if (desenlace === "dentro") {
      const { error: errorVolver } = await supabase.from("club_tournament_players").insert(fila);
      await refrescar(tournamentId);
      if (errorVolver) return sinAclarar(tournamentId);
      return { error: "El torneo acaba de empezar y ya estaba emparejado en la ronda 1: sigue inscrito. Si no va a jugar, usa «Retirar»." };
    }
    if (desenlace === "incierto") return sinAclarar(tournamentId);
    if (desenlace === "parado") return { aviso: PARADO };
    return {};
  }

  // El ELO de partida: el oficial más alto que tenga, o el de por defecto.
  // TODOS ARRANCAN EN 1000 (decisión del propietario, 2026-08-11): el ranking
  // interno es mérito dentro del club, no un espejo del ELO de fuera. Antes se
  // consultaba aquí el oficial de cada uno; ver el comentario de ELO_POR_DEFECTO.
  const elo = ELO_POR_DEFECTO;

  // `ignoreDuplicates`: si ya estaba (doble toque, o se apuntó él mismo) no se toca su
  // fila, y entonces no hay nada que deshacer.
  const { data: insertadas, error } = await supabase
    .from("club_tournament_players")
    .upsert(
      { tournament_id: tournamentId, player_id: playerId, elo_inicial: elo },
      { onConflict: "tournament_id,player_id", ignoreDuplicates: true }
    )
    .select("player_id");
  if (error) return { error: error.message };
  await refrescar(tournamentId);
  if ((insertadas ?? []).length === 0) return {};

  const desenlace = await desenlaceSiHaEmpezado(createAdminClient(), tournamentId, playerId);
  if (desenlace === "fuera") {
    const { error: errorQuitar } = await supabase
      .from("club_tournament_players")
      .delete()
      .eq("tournament_id", tournamentId)
      .eq("player_id", playerId);
    await refrescar(tournamentId);
    if (errorQuitar) return sinAclarar(tournamentId);
    return { error: "El torneo acaba de empezar sin él: no se ha inscrito. Para meterlo ahora, usa «Incorporar»." };
  }
  if (desenlace === "incierto") return sinAclarar(tournamentId);
  if (desenlace === "parado") return { aviso: PARADO };
  return {};
}

const POR_PAREJAS = "Este torneo es por parejas: se apunta la pareja entera, con «Formar pareja».";

/**
 * Tras formar o deshacer una pareja: si mientras tanto alguien ha arrancado el torneo
 * (`generarRonda` lo reclama y relee la lista), el cambio puede haber llegado tarde a la
 * ronda 1. No se deshace a ciegas (podría estar ya en una mesa): se deja en Admin →
 * Errores para que la junta mire que la lista y la ronda 1 cuadren.
 */
async function parejasTrasEmpezar(
  supabase: Awaited<ReturnType<typeof createServerSupabase>>,
  tournamentId: string
): Promise<Resultado> {
  const { data } = await supabase.from("club_tournaments").select("estado").eq("id", tournamentId).maybeSingle();
  if (data?.estado === "inscripcion") return {};
  await registrarError({
    origen: "servidor",
    mensaje:
      "Torneo por parejas: la junta cambió una pareja mientras arrancaba la ronda 1. Mira que las parejas y la ronda 1 cuadren.",
    ruta: `/club/jugar/torneos/${tournamentId}`,
  });
  return {
    aviso:
      "El torneo ha empezado mientras cambiabas la pareja. Recarga y mira que las parejas y la ronda 1 cuadren; si no, borra la ronda 1 y vuelve a generarla.",
  };
}

/**
 * La junta forma una PAREJA (0062) e inscribe a sus dos jugadores, cada uno en su tablero
 * (fijo todo el torneo). Solo en inscripción y antes de la ronda 1, como la lista de
 * siempre. Si inscribir falla, la pareja se deshace: no queda una pareja vacía.
 */
export async function crearPareja(
  tournamentId: string,
  nombreEscrito: string,
  tablero1: string,
  tablero2: string
): Promise<Resultado> {
  const sesion = await sesionVerificada();
  if (!sesion?.esJunta) return { error: "No autorizado" };

  const nombre = nombreEscrito.replace(/\s+/g, " ").trim();
  if (nombre.length < 1 || nombre.length > 60) return { error: "Ponle a la pareja un nombre de hasta 60 letras." };
  if (!tablero1 || !tablero2) return { error: "Elige a los dos jugadores de la pareja." };
  if (tablero1 === tablero2) return { error: "Una pareja son dos jugadores distintos." };

  const supabase = await createServerSupabase();
  const { data: torneo, error: errorTorneo } = await supabase
    .from("club_tournaments")
    .select("estado, por_parejas")
    .eq("id", tournamentId)
    .maybeSingle();
  if (errorTorneo) return { error: "No se ha podido leer el torneo. Prueba otra vez." };
  if (!torneo) return { error: "Ese torneo no existe." };
  if (torneo.por_parejas !== true) return { error: "Este torneo no es por parejas." };
  const YA_EMPEZADO = "El torneo ya ha empezado: no se pueden cambiar las parejas.";
  if (torneo.estado !== "inscripcion") return { error: YA_EMPEZADO };
  const rondas = await tieneRondas(supabase, tournamentId);
  if ("error" in rondas) return { error: rondas.error };
  if (rondas.hay) return { error: YA_EMPEZADO };

  const { data: yaDentro, error: errorDentro } = await supabase
    .from("club_tournament_players")
    .select("player_id")
    .eq("tournament_id", tournamentId)
    .in("player_id", [tablero1, tablero2]);
  if (errorDentro) return { error: "No se ha podido comprobar la lista. Prueba otra vez." };
  if ((yaDentro ?? []).length > 0) return { error: "Alguno de los dos ya está en otra pareja de este torneo." };

  const { data: pareja, error: errorPareja } = await supabase
    .from("club_tournament_teams")
    .insert({ tournament_id: tournamentId, nombre })
    .select("id")
    .single();
  if (errorPareja) {
    return {
      error: errorPareja.code === "23505" ? `Ya hay una pareja que se llama «${nombre}».` : "No se ha podido crear la pareja.",
    };
  }

  const { error: errorInscribir } = await supabase.from("club_tournament_players").insert([
    { tournament_id: tournamentId, player_id: tablero1, elo_inicial: ELO_POR_DEFECTO, team_id: pareja.id, tablero: 1 },
    { tournament_id: tournamentId, player_id: tablero2, elo_inicial: ELO_POR_DEFECTO, team_id: pareja.id, tablero: 2 },
  ]);
  if (errorInscribir) {
    await supabase.from("club_tournament_teams").delete().eq("id", pareja.id);
    await refrescar(tournamentId);
    return {
      error:
        errorInscribir.code === "23505"
          ? "Alguno de los dos ya está en otra pareja de este torneo."
          : "No se ha podido inscribir a la pareja. Prueba otra vez.",
    };
  }

  await refrescar(tournamentId);
  return parejasTrasEmpezar(supabase, tournamentId);
}

/** Deshace una pareja (0062): sus dos inscripciones se van con ella (cascada de la 0062). */
export async function borrarPareja(tournamentId: string, parejaId: string): Promise<Resultado> {
  const sesion = await sesionVerificada();
  if (!sesion?.esJunta) return { error: "No autorizado" };

  const supabase = await createServerSupabase();
  const { data: torneo } = await supabase
    .from("club_tournaments")
    .select("estado")
    .eq("id", tournamentId)
    .maybeSingle();
  const YA_EMPEZADO = "El torneo ya ha empezado: no se pueden cambiar las parejas.";
  if (torneo?.estado !== "inscripcion") return { error: YA_EMPEZADO };
  const rondas = await tieneRondas(supabase, tournamentId);
  if ("error" in rondas) return { error: rondas.error };
  if (rondas.hay) return { error: YA_EMPEZADO };

  const { error } = await supabase
    .from("club_tournament_teams")
    .delete()
    .eq("id", parejaId)
    .eq("tournament_id", tournamentId);
  if (error) return { error: "No se ha podido deshacer la pareja." };
  await refrescar(tournamentId);
  return parejasTrasEmpezar(supabase, tournamentId);
}

/**
 * La junta crea un JUGADOR INVITADO (alguien que no es del club, 0061) desde el torneo.
 *
 * Es una ficha de `players` con `invitado = true` y el ELO en `elo_otro` (el estimado: la
 * siembra lo lee si no hay FIDE). Sin cuenta. Si el torneo está en inscripción, queda
 * inscrito ya; con el torneo empezado (solo suizo) se crea y la junta lo incorpora con "Incorporar
 * tarde" en las ausencias de la junta (las mismas reglas que a un socio que llega tarde).
 *
 * ESCRIBE CON LA CLAVE DE SERVICIO: la RLS de `players` solo deja escribir al admin, y
 * dar invitados es cosa de la junta. Se comprueba aquí que es junta y el estado del torneo.
 *
 * NO DUPLICA: si ya hay un invitado con ese nombre (de otro torneo) se reutiliza su ficha,
 * para que sus resultados queden juntos. Si el nombre es el de un socio, se para: casi
 * seguro es él y hay que inscribirle desde la lista.
 */
export async function crearInvitado(
  tournamentId: string,
  nombreEscrito: string,
  eloEscrito: string
): Promise<Resultado> {
  const sesion = await sesionVerificada();
  if (!sesion?.esJunta) return { error: "No autorizado" };

  const datos = validarInvitado(nombreEscrito, eloEscrito);
  if ("error" in datos) return { error: datos.error };

  const admin = createAdminClient();
  const { data: torneo, error: errorTorneo } = await admin
    .from("club_tournaments")
    .select("estado, organizado_en, sistema, por_parejas")
    .eq("id", tournamentId)
    .maybeSingle();
  if (errorTorneo) return { error: "No se ha podido leer el torneo. Prueba otra vez." };
  if (!torneo) return { error: "Ese torneo no existe." };
  if (torneo.estado === "terminado") return { error: "El torneo ya ha terminado." };
  // En inscripción vale cualquier torneo, también los de ChessPairings (la lista de
  // inscritos es nuestra, como con los socios). Empezado, solo un suizo de la app: es el
  // único al que se incorpora a alguien tarde (0060).
  if (
    torneo.estado !== "inscripcion" &&
    (torneo.organizado_en !== "app" || torneo.sistema !== "suizo" || torneo.por_parejas === true)
  ) {
    return { error: "El torneo ya ha empezado: no se puede meter a nadie más." };
  }

  const { data: fichas, error: errorFichas } = await admin
    .from("players")
    .select("id, nombre, invitado");
  if (errorFichas) return { error: "No se han podido leer las fichas. Prueba otra vez." };
  // ¿Es un socio? Con la pasada tolerante del club (la de las actas): "Juan Pérez" casa con
  // "PÉREZ GARCÍA, JUAN" si es el único que casa. Mejor parar que duplicarlo.
  const socios = (fichas ?? []).filter((f) => f.invitado !== true);
  const socio = buscarFicha(
    datos.nombre,
    indicePorNombre(socios.map((f) => ({ id: f.id as string, nombre: f.nombre as string })))
  );
  if (socio) {
    const suNombre = socios.find((f) => f.id === socio)?.nombre as string;
    return {
      error: `${datos.nombre} parece ser ${suNombre}, que ya tiene ficha de socio: búscalo en la lista de inscripción en vez de crearlo como invitado.`,
    };
  }
  const clave = claveDeNombre(datos.nombre);
  const mismas = (fichas ?? []).filter((f) => f.invitado === true && claveDeNombre(f.nombre as string) === clave);

  let ficha = (mismas[0]?.id as string | undefined) ?? null;
  if (ficha) {
    // Se reutiliza; si se dio de baja, vuelve (si no, no saldría en ninguna lista).
    const { error } = await admin
      .from("players")
      .update({ activo: true, ...(datos.elo !== null ? { elo_otro: datos.elo } : {}) })
      .eq("id", ficha);
    if (error) return { error: "No se ha podido actualizar el invitado." };
  } else {
    const { data: creada, error } = await admin
      .from("players")
      .insert({ nombre: datos.nombre, elo_otro: datos.elo, invitado: true })
      .select("id")
      .single();
    if (error || !creada) return { error: "No se ha podido crear el invitado. Prueba otra vez." };
    ficha = creada.id as string;
  }

  // POR PAREJAS (0062) no se inscribe suelto: se elige al formar la pareja.
  if (torneo.por_parejas === true) {
    await refrescar(tournamentId);
    return { aviso: `${datos.nombre} ya está creado como invitado: elígelo al formar una pareja.` };
  }

  // Con el torneo en inscripción y sin rondas, se inscribe ya (como marcar su casilla).
  const rondas = await tieneRondas(admin, tournamentId);
  if ("error" in rondas) return { error: rondas.error };
  if (torneo.estado === "inscripcion" && !rondas.hay) {
    const { error } = await admin
      .from("club_tournament_players")
      .upsert(
        { tournament_id: tournamentId, player_id: ficha, elo_inicial: ELO_POR_DEFECTO },
        { onConflict: "tournament_id,player_id" }
      );
    if (error) return { error: "El invitado está creado, pero no se ha podido inscribir: marca su casilla." };
    await refrescar(tournamentId);
    return {};
  }

  await refrescar(tournamentId);
  return {
    aviso: `${datos.nombre} ya está creado como invitado: elígelo en «Incorporar con el torneo empezado» para meterlo en el torneo.`,
  };
}

/**
 * Un socio se apunta (o se desapunta) A SÍ MISMO mientras la lista está abierta.
 *
 * QUIÉN: cualquiera con ficha vinculada, siempre SU ficha (sale de la sesión, nunca del
 * navegador). Las reglas son `motivoParaNoApuntarse`, las mismas que usa la pantalla.
 *
 * ESCRIBE CON LA CLAVE DE SERVICIO tras comprobarlo todo aquí: la RLS de
 * `club_tournament_players` solo deja escribir a la junta, y abrirla al socio exigiría
 * meter en una policy "en inscripción y sin rondas". Mismo patrón que las propuestas de
 * resultado (0057). Diseño en `docs/superpowers/specs/2026-12-05-autoinscripcion-design.md`.
 *
 * LA CARRERA CON LA RONDA 1. `generarRonda` lee la lista, reclama el torneo y la vuelve a
 * leer: lo que cambie hasta esa segunda lectura lo ve y para. Lo que llegue DESPUÉS (este
 * cambio se escribió con el torneo ya reclamado) lo arregla esta acción: tras escribir
 * mira el estado y, si el torneo ya no está en inscripción, espera a ver la ronda 1 y
 * decide por ella (`desenlaceTrasEmpezar`): quien se apuntó y no sale en ella se
 * desapunta, y quien se desapuntó y sí sale vuelve a estar inscrito con su misma fila.
 *
 * Sin aviso a la junta (decisión del propietario): ve la lista de inscritos.
 */
export async function apuntarme(tournamentId: string, apuntar: boolean): Promise<Resultado> {
  // Una acción se puede llamar desde el navegador con lo que sea: "false" (texto) apuntaría.
  if (typeof apuntar !== "boolean" || !UUID.test(tournamentId)) return { error: "Petición no válida." };
  const sesion = await sesionVerificada();
  if (!sesion) return { error: "Tu sesión ha caducado. Vuelve a entrar." };
  const miFicha = sesion.playerId ?? null;

  const admin = createAdminClient();
  const [torneoLeido, fichaLeida, rondas] = await Promise.all([
    admin.from("club_tournaments").select("estado, organizado_en, por_parejas").eq("id", tournamentId).maybeSingle(),
    miFicha
      ? admin.from("players").select("activo").eq("id", miFicha).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    tieneRondas(admin, tournamentId),
  ]);
  if (torneoLeido.error) return { error: torneoLeido.error.message };
  if (!torneoLeido.data) return { error: "Ese torneo ya no existe." };
  if (fichaLeida.error) return { error: fichaLeida.error.message };
  if ("error" in rondas) return { error: rondas.error };

  const motivo = motivoParaNoApuntarse({
    miFicha,
    organizadoEn: torneoLeido.data.organizado_en === "chesspairings" ? "chesspairings" : "app",
    estadoTorneo: torneoLeido.data.estado,
    hayRondas: rondas.hay,
    fichaActiva: fichaLeida.data?.activo === true,
    apuntar,
    porParejas: torneoLeido.data.por_parejas === true,
  });
  if (motivo || !miFicha) return { error: motivo ?? NO_TIENE_FICHA };

  const quitarme = () =>
    admin
      .from("club_tournament_players")
      .delete()
      .eq("tournament_id", tournamentId)
      .eq("player_id", miFicha)
      .select("tournament_id, player_id, elo_inicial, tpn, elo_siembra, created_at");

  if (!apuntar) {
    const { data: quitadas, error } = await quitarme();
    if (error) return { error: error.message };
    await refrescar(tournamentId);
    const fila = (quitadas ?? [])[0];
    if (!fila) return {}; // no estaba inscrito: nada que hacer

    const desenlace = await desenlaceSiHaEmpezado(admin, tournamentId, miFicha);
    if (desenlace === "dentro") {
      // Le han emparejado con la lista de antes: vuelve su fila tal cual (con su TPN).
      const { error: errorVolver } = await admin.from("club_tournament_players").insert(fila);
      await refrescar(tournamentId);
      if (errorVolver) {
        await registrarError({
          origen: "servidor",
          mensaje: `Torneo: un socio emparejado en la ronda 1 se desapuntó y no se pudo devolver a la lista (${errorVolver.message})`,
          ruta: `/club/jugar/torneos/${tournamentId}`,
        });
        return { error: "El torneo acaba de empezar y ya estabas emparejado. Avisa a la junta: tu inscripción ha quedado a medias." };
      }
      return { error: "El torneo acaba de empezar y ya estabas emparejado: sigues inscrito. Si no vas a jugar, habla con la junta." };
    }
    if (desenlace === "incierto") return sinAclarar(tournamentId);
    if (desenlace === "parado") return { aviso: PARADO };
    return {};
  }

  // `ignoreDuplicates`: si ya estaba dentro (doble toque, o la junta lo apuntó antes) no
  // se pisa su fila; el ELO de partida es el mismo que pone la junta.
  const { data: insertadas, error } = await admin
    .from("club_tournament_players")
    .upsert(
      { tournament_id: tournamentId, player_id: miFicha, elo_inicial: ELO_POR_DEFECTO },
      { onConflict: "tournament_id,player_id", ignoreDuplicates: true }
    )
    .select("player_id");
  if (error) return { error: error.message };
  await refrescar(tournamentId);
  // Si ya estaba inscrito de antes, esta llamada no ha cambiado nada que deshacer.
  if ((insertadas ?? []).length === 0) return {};

  const desenlace = await desenlaceSiHaEmpezado(admin, tournamentId, miFicha);
  if (desenlace === "fuera") {
    const { error: errorQuitar } = await quitarme();
    await refrescar(tournamentId);
    if (errorQuitar) {
      await registrarError({
        origen: "servidor",
        mensaje: `Torneo: un socio se apuntó tarde, no salió en la ronda 1 y no se pudo quitar de la lista (${errorQuitar.message})`,
        ruta: `/club/jugar/torneos/${tournamentId}`,
      });
      return { error: "El torneo ya ha empezado sin ti. Avisa a la junta: tu inscripción ha quedado a medias." };
    }
    return { error: YA_CERRADO };
  }
  if (desenlace === "incierto") return sinAclarar(tournamentId);
  if (desenlace === "parado") return { aviso: PARADO };
  return {};
}

/**
 * La junta estaba generando la ronda 1 y su llamada ha parado (la lista cambió, ver
 * `generarRonda`): el torneo queda en curso sin rondas hasta que vuelva a pulsar, y
 * entonces sale con la lista de ahora, este cambio incluido. Nada que arreglar.
 */
const PARADO =
  "La junta está generando la ronda 1 ahora mismo. Tu cambio cuenta: recarga en un momento para ver la ronda.";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * El torneo estaba arrancando y en ~6 s no se ha podido ver cómo ha quedado: la ronda 1
 * existe pero sin partidas, o las lecturas fallaban. Puede quedar alguien inscrito sin
 * mesa (o al revés), así que se deja en Admin → Errores para que alguien lo mire. (Si
 * simplemente sigue en curso sin rondas, es "parado" y no se avisa: ver `PARADO`.)
 */
async function sinAclarar(tournamentId: string): Promise<Resultado> {
  await registrarError({
    origen: "servidor",
    mensaje:
      "Torneo: un socio se apuntó o desapuntó mientras arrancaba y no se aclaró si salía en la ronda 1. Mira que la lista y la ronda 1 cuadren.",
    ruta: `/club/jugar/torneos/${tournamentId}`,
  });
  return {
    aviso:
      "El torneo está empezando ahora mismo. Recarga en un momento para ver si sales en la ronda 1; si no, habla con la junta.",
  };
}

/**
 * Tras un cambio en la lista: si el torneo sigue en inscripción, "abierto" sin más. Si
 * no, espera (hasta ~6 s) a que la ronda 1 esté escrita o el torneo vuelva a inscripción
 * y devuelve lo que diga `desenlaceTrasEmpezar`. Si no se aclara: "parado" si lo último
 * visto es el torneo en curso sin ronda (la junta tiene que volver a pulsar; lo normal),
 * "incierto" si no (ronda sin partidas o lecturas que fallan: raro, se avisa).
 */
async function desenlaceSiHaEmpezado(
  admin: ReturnType<typeof createAdminClient>,
  tournamentId: string,
  miFicha: string
): Promise<"abierto" | "dentro" | "fuera" | "parado" | "incierto"> {
  let enCursoSinRonda = false;
  for (let intento = 0; intento < 12; intento++) {
    enCursoSinRonda = false;
    if (intento > 0) await new Promise((r) => setTimeout(r, 500));
    const [torneo, ronda] = await Promise.all([
      admin.from("club_tournaments").select("estado").eq("id", tournamentId).maybeSingle(),
      admin
        .from("club_rounds")
        .select("id, descansa_id")
        .eq("tournament_id", tournamentId)
        .eq("numero", 1)
        .maybeSingle(),
    ]);
    if (torneo.error || ronda.error || !torneo.data) continue;
    enCursoSinRonda = torneo.data.estado === "en_curso" && !ronda.data;
    let pares: { blancas: string; negras: string }[] = [];
    if (ronda.data) {
      const { data, error } = await admin
        .from("club_pairings")
        .select("blancas_id, negras_id")
        .eq("round_id", ronda.data.id);
      if (error) continue;
      pares = (data ?? []).map((p) => ({ blancas: p.blancas_id as string, negras: p.negras_id as string }));
    }
    const desenlace = desenlaceTrasEmpezar(
      {
        estadoTorneo: torneo.data.estado,
        ronda: ronda.data ? { descansa: (ronda.data.descansa_id as string | null) ?? null } : null,
        pares,
      },
      miFicha
    );
    if (desenlace !== "esperar") return desenlace;
  }
  return enCursoSinRonda ? "parado" : "incierto";
}

/**
 * Genera la ronda siguiente.
 *
 * QUÉ RONDA SALE lo decide `decidirRonda` (`decidir-ronda.ts`, puro y probado): el suizo
 * con el holandés FIDE y la liguilla con el calendario por TPN. Aquí se lee, se prepara
 * el torneo (TPN y sorteo de color) y se guarda.
 *
 * NO SE ESCRIBE NADA HASTA SABER QUE HAY RONDA. El TPN y el sorteo se calculan en
 * memoria, se le pasan a `decidirRonda` y solo si sale una ronda se guardan, en este
 * orden: (ronda 1) reclamar el torneo pasándolo a 'en_curso' solo si sigue en
 * 'inscripcion', TPN, color, ronda, emparejamientos. Si algo falla a medias:
 * - si no se puede reclamar (otro lo ha empezado), no se escribe nada;
 * - con el TPN o el color ya guardados, la siguiente llamada los reutiliza (o, si falta
 *   algún TPN, los recalcula todos) y decide la misma ronda; el torneo reclamado vuelve
 *   a 'inscripcion';
 * - si fallan los emparejamientos, se borra la ronda recién creada: no queda una ronda
 *   a medias.
 *
 * No deja generar si CUALQUIER ronda jugada tiene partidas sin resultado (lo mira
 * `decidirRonda`): emparejar con datos a medias daría un cruce que habría que deshacer.
 */
export async function generarRonda(tournamentId: string): Promise<Resultado> {
  const sesion = await sesionVerificada();
  if (!sesion?.esJunta) return { error: "No autorizado" };

  const supabase = await createServerSupabase();
  // Un fallo al leer NO se toma por "no hay rondas": se para (ver `leerTorneo`).
  let torneo: TorneoInterno | null;
  try {
    torneo = await leerTorneo(supabase, tournamentId);
  } catch (e) {
    console.error("[torneo] generarRonda: no se pudo leer", tournamentId, e);
    return { error: "No se ha podido leer el torneo y no se ha generado nada. Prueba otra vez." };
  }
  if (!torneo) return { error: "Ese torneo no existe." };
  // En ChessPairings las rondas las hace ChessPairings: aquí son de solo lectura.
  if (torneo.organizadoEn !== "app") return { error: "Este torneo se lleva en ChessPairings." };
  if (torneo.estado === "terminado") return { error: "El torneo ya ha terminado." };
  if (torneo.inscritos.length < 2) {
    return { error: "Hacen falta al menos dos inscritos." };
  }

  // Que TODAS las rondas jugadas estén completas lo mira `decidirRonda` (puro y probado):
  // un resultado borrado en una ronda vieja daría puntos y colores falsos al emparejador.
  const numero = torneo.rondas.length + 1;
  const fichas = torneo.inscritos.map((i) => i.ficha);
  // Lo que se empareja: jugadores o, en un torneo por parejas (0062), parejas. Cuenta para
  // las rondas de una liguilla.
  const unidades = torneo.porParejas ? torneo.parejas.map((p) => p.id) : fichas;

  // ORDEN INICIAL (TPN). Se reutilizan solo si son exactamente 1..N (`tpnsCompletos`):
  // con alguno a null (los torneos de antes de la 0058, que entran aquí con la fuerza de
  // hoy, o alguien que se apuntó tras un intento fallido) o con un hueco (alguien que se
  // desapuntó tras ese intento) se recalculan TODOS.
  let siembra: { ficha: string; tpn: number; eloSiembra: number | null }[] | null = null;
  // CON EL TORNEO EMPEZADO Y TODOS CON TPN, UN HUECO ES UNA INCORPORACIÓN TARDÍA A MEDIAS
  // (0060: `incorporarTarde` corre los TPN de uno en uno). Recalcularlos todos con la
  // fuerza de hoy cambiaría el orden de un torneo en marcha: se espera a que acabe.
  if (
    numero > 1 &&
    torneo.inscritos.every((i) => i.tpn !== null) &&
    !tpnsCompletos(torneo.inscritos.map((i) => i.tpn))
  ) {
    return {
      error:
        "Alguien se está incorporando al torneo justo ahora. Prueba otra vez en unos segundos; si este aviso no se va, avisa al administrador.",
    };
  }
  if (!tpnsCompletos(torneo.inscritos.map((i) => i.tpn))) {
    siembra = ordenInicial(
      await leerFuerzaParaSiembra(supabase, fichas, modalidadDeCadencia(torneo.baseMin, torneo.incrementoS))
    );
    if (siembra.length !== fichas.length) {
      return { error: "No se ha podido leer la ficha de todos los inscritos. Prueba otra vez." };
    }
  }

  // SORTEO DE COLOR (C.04.3 5.1): lo único aleatorio de todo el sistema. Se guarda para
  // que el resto sea reproducible.
  const colorSorteado: "blancas" | "negras" | null =
    torneo.colorInicial === null ? (Math.random() < 0.5 ? "blancas" : "negras") : null;

  // El torneo tal como quedará guardado, para decidir con él sin releerlo.
  const porFicha = new Map((siembra ?? []).map((s) => [s.ficha, s]));
  const preparado: TorneoInterno = {
    ...torneo,
    colorInicial: torneo.colorInicial ?? colorSorteado,
    inscritos: siembra
      ? torneo.inscritos.map((i) => ({
          ...i,
          tpn: porFicha.get(i.ficha)?.tpn ?? null,
          eloSiembra: porFicha.get(i.ficha)?.eloSiembra ?? null,
        }))
      : torneo.inscritos,
  };

  const decision = torneo.porParejas ? decidirRondaParejas(preparado, numero) : decidirRonda(preparado, numero);
  if ("error" in decision) return { error: decision.error };

  // EL TORNEO SE RECLAMA ANTES DE ESCRIBIR LA RONDA 1. Pasar a 'en_curso' condicionado a
  // que siga en 'inscripcion' cierra a la vez inscripciones y cambio de formato, y hace de
  // cerrojo: si dos de la junta pulsan a la vez (o el mismo dos veces), solo uno reclama y
  // el otro no escribe nada (ni TPN, ni sorteo, ni ronda). Antes el paso a 'en_curso' iba
  // al final y, si fallaba, solo se apuntaba en el log: quedaba una ronda 1 en un torneo
  // que seguía admitiendo inscritos y cambios de formato.
  const reclamado = torneo.estado === "inscripcion";
  if (reclamado) {
    const { data: enCurso, error: errorReclamar } = await supabase
      .from("club_tournaments")
      .update(
        torneo.sistema === "liguilla"
          ? { estado: "en_curso", rondas_totales: calendarioLiguilla(unidades).length }
          : { estado: "en_curso" }
      )
      .eq("id", tournamentId)
      .eq("estado", "inscripcion")
      .select("id");
    if (errorReclamar) return { error: errorReclamar.message };
    if ((enCurso ?? []).length === 0) {
      await refrescar(tournamentId);
      return { error: HA_CAMBIADO };
    }
  }

  /**
   * Si algo falla DESPUÉS de reclamar, el torneo vuelve a 'inscripcion' (sin ronda no ha
   * empezado). Lo bien escrito (TPN, sorteo) se queda: la siguiente llamada lo reutiliza.
   * Es lo mejor que se puede hacer sin transacción.
   *
   * SALVO SI HEMOS PERDIDO UNA CARRERA. Otra petición que lea el torneo justo después de
   * que esta lo reclame lo ve 'en_curso' y sin rondas, así que sigue sin reclamar; si esa
   * gana el sorteo o el insert de la ronda, esta falla. Volver a 'inscripcion' entonces
   * dejaría la ronda 1 de la otra en un torneo abierto a inscritos: justo lo que el
   * cerrojo evita. Por eso no se vuelve atrás si (a) el fallo es una carrera perdida
   * (`carreraPerdida`), (b) ya existe alguna ronda del torneo, o (c) la lista de inscritos
   * ha cambiado por el camino (`LISTA_CAMBIADA`, que pasa `carreraPerdida` por lo mismo).
   *
   * Si la vuelta atrás también falla, el torneo queda 'en_curso' sin rondas: se apunta en
   * el log, y la junta solo tiene que volver a pulsar "Generar ronda 1" (no reclama de
   * nuevo y reutiliza TPN y sorteo). Si quiere reabrir inscripciones: generar la ronda 1
   * y luego "Borrar última ronda".
   */
  const fallar = async (mensaje: string, carreraPerdida = false): Promise<Resultado> => {
    // Si no se puede comprobar si hay rondas, NO se vuelve atrás: 'en_curso' sin rondas
    // se arregla pulsando otra vez; inscripción con ronda 1, no.
    const rondas = reclamado && !carreraPerdida ? await tieneRondas(supabase, tournamentId) : null;
    if (rondas && "hay" in rondas && !rondas.hay) {
      const { error: errorVolver } = await supabase
        .from("club_tournaments")
        .update(
          torneo.sistema === "liguilla"
            ? { estado: "inscripcion", rondas_totales: null }
            : { estado: "inscripcion" }
        )
        .eq("id", tournamentId)
        .eq("estado", "en_curso");
      if (errorVolver) {
        console.error("[torneo] no se pudo volver a inscripcion", tournamentId, errorVolver.message);
      }
    }
    await refrescar(tournamentId);
    return { error: mensaje };
  };

  // LA LISTA DE INSCRITOS, OTRA VEZ, YA CON EL TORNEO RECLAMADO. Se leyó ANTES de
  // reclamar, y en ese hueco alguien pudo apuntarse o desapuntarse (desde el 2026-12-05
  // los socios se apuntan solos, ver `apuntarme`). Con el torneo ya en 'en_curso' nadie
  // más entra ni sale (las dos acciones lo comprueban y `apuntarme` decide por la ronda 1
  // si llega tarde), así que esta segunda lectura es la lista definitiva.
  //
  // EN TODA RONDA 1, no solo en la que reclama: otra llamada a la vez (la que ve el
  // torneo 'en_curso' sin rondas) leyó la lista en otro momento y también puede ir tarde.
  //
  // SI HA CAMBIADO, NO SE VUELVE A INSCRIPCIÓN (`fallar(…, true)`): otra llamada podría
  // estar escribiendo ya su ronda 1, y volver atrás la dejaría en un torneo abierto a
  // inscritos. El torneo se queda 'en_curso' sin rondas —nadie más entra ni sale— y la
  // junta pulsa otra vez: esa llamada lee la lista de ahora, que ya no cambia.
  if (numero === 1) {
    const { data: ahora, error: errorReleer } = await supabase
      .from("club_tournament_players")
      .select("player_id, team_id, tablero")
      .eq("tournament_id", tournamentId);
    if (errorReleer) return fallar(errorReleer.message);
    if (!mismasFichas(fichas, (ahora ?? []).map((f) => f.player_id as string))) {
      return fallar(LISTA_CAMBIADA, true);
    }
    // Por parejas, también quién va con quién y en qué tablero: deshacer una pareja y
    // rehacerla con los mismos jugadores no cambia la lista, pero sí la ronda.
    if (torneo.porParejas) {
      const antes = torneo.inscritos.map((i) => `${i.ficha}|${i.pareja}|${i.tablero}`);
      const despues = (ahora ?? []).map((f) => `${f.player_id}|${f.team_id}|${f.tablero}`);
      if (!mismasFichas(antes, despues)) return fallar(LISTA_CAMBIADA, true);
    }
    // Una liguilla que se reclamó con otra lista (la llamada que paró por LISTA_CAMBIADA)
    // tiene guardadas las rondas de aquella: se ponen las de esta, que es la definitiva.
    if (!reclamado && torneo.sistema === "liguilla") {
      const { error: errorTotales } = await supabase
        .from("club_tournaments")
        .update({ rondas_totales: calendarioLiguilla(unidades).length })
        .eq("id", tournamentId);
      if (errorTotales) return fallar(errorTotales.message);
    }
  }

  if (siembra) {
    // EL UNIQUE (tournament_id, tpn) NO ES DIFERIBLE: escribir encima de un TPN viejo
    // podría chocar con otro que aún no se ha movido. Primero todos a null, luego uno a uno.
    const { error: errorLimpiar } = await supabase
      .from("club_tournament_players")
      .update({ tpn: null, elo_siembra: null })
      .eq("tournament_id", tournamentId);
    if (errorLimpiar) return fallar(errorLimpiar.message);
    const escritos = await Promise.all(
      siembra.map((s) =>
        supabase
          .from("club_tournament_players")
          .update({
            tpn: s.tpn,
            elo_siembra: s.eloSiembra === null ? null : Math.round(s.eloSiembra),
          })
          .eq("tournament_id", tournamentId)
          .eq("player_id", s.ficha)
          .select("player_id")
      )
    );
    const fallo = escritos.find((r) => r.error)?.error;
    if (fallo) return fallar(fallo.message);
    // Una fila que ya no está: se ha desapuntado justo ahora. Sin su TPN no se puede
    // seguir (emparejarlo sin estar inscrito dejaría la tabla sin él). No se vuelve a
    // inscripción por lo mismo que arriba; el hueco que deja hace que la siguiente
    // llamada recalcule todos los TPN (`tpnsCompletos`).
    if (escritos.some((r) => (r.data ?? []).length === 0)) return fallar(LISTA_CAMBIADA, true);
  }

  if (colorSorteado) {
    // Solo si sigue sin sortear: dos de la junta pulsando a la vez no pueden dejar
    // guardado un sorteo y haber emparejado con el otro.
    const { data: sorteado, error: errorColor } = await supabase
      .from("club_tournaments")
      .update({ color_inicial: colorSorteado })
      .eq("id", tournamentId)
      .is("color_inicial", null)
      .select("id")
      .maybeSingle();
    if (errorColor) return fallar(errorColor.message);
    if (!sorteado) return fallar(HA_CAMBIADO, true);
  }

  // unique (tournament_id, numero): si otro ha generado esta ronda a la vez, esto falla.
  const { data: rondaCreada, error: errorRonda } = await supabase
    .from("club_rounds")
    .insert({ tournament_id: tournamentId, numero, descansa_id: decision.descansa })
    .select("id")
    .single();
  // 23505 = clave repetida: otra petición ya ha creado esta ronda. Carrera perdida.
  if (errorRonda) {
    return errorRonda.code === "23505" ? fallar(HA_CAMBIADO, true) : fallar(errorRonda.message);
  }

  // La mesa es el orden que da quien decide (en suizo, el de C.04.2 3.6).
  const { error: errorPares } = await supabase.from("club_pairings").insert(
    decision.emparejamientos.map((e, i) => ({
      round_id: rondaCreada.id,
      mesa: i + 1,
      blancas_id: e.blancas,
      negras_id: e.negras,
    }))
  );
  if (errorPares) {
    // Una ronda sin sus partidas no se puede quedar: se deshace.
    const { error: errorDeshacer } = await supabase.from("club_rounds").delete().eq("id", rondaCreada.id);
    if (errorDeshacer) {
      // La ronda sigue ahí: el torneo NO vuelve a inscripción (una ronda en un torneo
      // abierto a inscritos es justo lo que el cerrojo evita). Queda en curso, y la junta
      // la quita con "Borrar última ronda".
      console.error("[torneo] ronda a medias sin deshacer", tournamentId, numero, errorDeshacer.message);
      await refrescar(tournamentId);
      return { error: errorPares.message };
    }
    return fallar(errorPares.message);
  }

  // LAS AUSENCIAS, OTRA VEZ, YA CON LA RONDA ESCRITA (0060, fallo encontrado en la
  // revisión). El torneo se leyó al principio y el motor tarda: en ese hueco alguien pudo
  // pedir descanso, retirarse o incorporarse, y la ronda saldría con él sentado (o sin
  // él). Las acciones de ausencias hacen lo mismo al revés (escriben y luego miran la
  // ronda): con "escribir y luego leer" en los dos lados, uno de los dos ve al otro.
  // Si no cuadra, la ronda se deshace y la junta pulsa otra vez.
  // (Por parejas no hay ausencias: no hace falta.)
  if (torneo.sistema === "suizo" && !torneo.porParejas) {
    const [{ data: filas, error: errorFilas }, { data: pedidos, error: errorPedidos }] = await Promise.all([
      supabase
        .from("club_tournament_players")
        .select("player_id, entra_en_ronda, retirado_desde")
        .eq("tournament_id", tournamentId),
      supabase.from("club_tournament_byes").select("player_id, ronda").eq("tournament_id", tournamentId).eq("ronda", numero),
    ]);
    const deberian = new Set(
      (filas ?? [])
        .filter((f) =>
          juegaLaRonda(
            {
              ficha: f.player_id as string,
              entraEnRonda: (f.entra_en_ronda as number | null) ?? 1,
              retiradoDesde: (f.retirado_desde as number | null) ?? null,
            },
            numero,
            (pedidos ?? []).map((p) => ({ ficha: p.player_id as string, ronda: p.ronda as number }))
          )
        )
        .map((f) => f.player_id as string)
    );
    const sentados = [
      ...decision.emparejamientos.flatMap((e) => [e.blancas, e.negras]),
      ...(decision.descansa ? [decision.descansa] : []),
    ];
    const cuadra =
      !errorFilas && !errorPedidos && sentados.length === deberian.size && sentados.every((f) => deberian.has(f));
    if (!cuadra) {
      const { error: errorDeshacer } = await supabase.from("club_rounds").delete().eq("id", rondaCreada.id);
      if (errorDeshacer) {
        console.error("[torneo] ronda con ausencias cambiadas sin deshacer", tournamentId, numero, errorDeshacer.message);
        await refrescar(tournamentId);
        return {
          error: `Alguien ha cambiado su ausencia mientras se generaba la ronda ${numero} y no se ha podido deshacer. Bórrala con «Borrar ronda ${numero}» y genérala otra vez.`,
        };
      }
      return fallar(
        errorFilas || errorPedidos
          ? "No se ha podido comprobar quién juega y no se ha generado nada. Prueba otra vez."
          : `Alguien acaba de pedir descanso, retirarse o incorporarse: pulsa otra vez «Generar ronda ${numero}».`
      );
    }
  }

  await refrescar(tournamentId);
  return decision.aviso ? { aviso: decision.aviso } : {};
}

/**
 * Pone (o quita) la hora de juego de una ronda.
 *
 * DE AQUÍ SALE EL AVISO DE "EMPIEZA EN UNA HORA": la hora es lo único que hay que
 * rellenar, el resto lo hace el programador de la migración 0037 y la tarjeta de
 * `ProximaRonda.tsx`. Sin hora, la ronda no avisa a nadie, que es como se comportaban
 * todas antes de esta función.
 *
 * AL CAMBIAR LA HORA SE BORRA LA MARCA DEL AVISO. Si no, mover una ronda de las 19:00
 * a las 21:00 dejaría a todo el mundo sin recordatorio: la marca diría que ya se avisó
 * —y se avisó, pero de una hora que ya no existe—.
 */
export async function ponerHoraDeRonda(
  tournamentId: string,
  roundId: string,
  fechaHoraISO: string | null
): Promise<Resultado> {
  const sesion = await sesionVerificada();
  if (!sesion?.esJunta) return { error: "No autorizado" };

  // Lo que llega del cliente no es de fiar: una fecha basura se guardaría como null
  // sin decir nada, y el organizador creería que ha puesto la hora.
  //
  // LO QUE ESCRIBE LA JUNTA ES HORA DE MADRID. El campo manda "2026-12-12T19:00", sin
  // zona, y `new Date()` lo leería en la del servidor (UTC en Vercel): se guardaba una
  // hora tarde (dos en verano). Solo se acepta un instante con zona si viene así.
  let valor: string | null = null;
  if (fechaHoraISO && fechaHoraISO.trim()) {
    const texto = fechaHoraISO.trim();
    valor = instanteDesdeHoraMadrid(texto);
    if (valor === null && /(Z|[+-]\d{2}:\d{2})$/i.test(texto)) {
      const cuando = new Date(texto);
      if (!Number.isNaN(cuando.getTime())) valor = cuando.toISOString();
    }
    if (valor === null) return { error: "Esa fecha no vale." };
  }

  const supabase = await createServerSupabase();
  const { error } = await supabase
    .from("club_rounds")
    .update({ fecha_hora: valor, aviso_enviado_en: null })
    .eq("id", roundId)
    .eq("tournament_id", tournamentId);
  if (error) return { error: error.message };

  // Las pantallas del torneo que estén abiertas se rehacen solas: la hora la mira
  // todo el que juega, no solo quien la pone.
  await refrescar(tournamentId);
  return {};
}

/**
 * Anota (o corrige) el resultado de una partida. Es la palabra de la junta.
 *
 * DEJA FIRMA "junta" CON EL NOMBRE DE QUIEN LO PONE (migración 0057): un resultado
 * puesto por la junta, aunque sea en su propia mesa, tiene que verse como tal. Por eso
 * escribe con la clave de servicio: el trigger de la 0057 solo deja tocar la firma al
 * `service_role`, y la comprobación de que eres de la junta se hace aquí arriba.
 *
 * Al poner resultado, el trigger borra la propuesta pendiente; al QUITARLO se borra
 * también la firma, porque una firma sin resultado no avala nada.
 */
export async function anotarResultado(
  tournamentId: string,
  pairingId: string,
  resultado: "1" | "0.5" | "0" | null,
  /**
   * Quién NO se presentó (migración 0060). Con él, el resultado sale de aquí y lo que
   * llegue en `resultado` se ignora: 'blancas' → '0', 'negras' → '1', 'ambas' → '0' (y
   * la app da 0 a los dos). Sin él (o null), la mesa se jugó.
   */
  incomparecencia: "blancas" | "negras" | "ambas" | null = null
): Promise<Resultado> {
  const sesion = await sesionVerificada();
  if (!sesion?.esJunta) return { error: "No autorizado" };
  if (incomparecencia !== null && !["blancas", "negras", "ambas"].includes(incomparecencia)) {
    return { error: "Esa incomparecencia no vale." };
  }
  if (incomparecencia !== null) resultado = incomparecencia === "negras" ? "1" : "0";
  // Lo que llega del navegador no es de fiar: con la clave de servicio no hay RLS que
  // frene, y el CHECK de la base contestaría con un error de Postgres ilegible.
  if (resultado !== null && !esValor(resultado)) return { error: "Ese resultado no vale." };

  const db = createAdminClient();
  // EL EMPAREJAMIENTO TIENE QUE SER DE ESTE TORNEO. Antes bastaba el id suelto porque
  // escribía con la sesión del socio; con la clave de servicio, un id de otro torneo
  // (o de uno de ChessPairings, que es de solo lectura) se escribiría sin preguntar.
  const { data: par, error: errorLeer } = await db
    .from("club_pairings")
    .select("id, club_rounds!inner(tournament_id, club_tournaments!inner(organizado_en))")
    .eq("id", pairingId)
    .maybeSingle();
  if (errorLeer) return { error: errorLeer.message };
  const ronda = par?.club_rounds as unknown as
    | { tournament_id: string; club_tournaments: { organizado_en: string } }
    | null
    | undefined;
  if (!par || !ronda || ronda.tournament_id !== tournamentId) {
    return { error: "Ese emparejamiento no es de este torneo." };
  }
  if (ronda.club_tournaments.organizado_en !== "app") {
    return { error: "Este torneo se lleva en ChessPairings." };
  }

  // `incomparecencia` va SIEMPRE, también a null: un resultado normal sobre una mesa que
  // antes fue incomparecencia la tiene que limpiar (el CHECK de la 0060 lo exige).
  const cambios =
    resultado === null
      ? { resultado: null, incomparecencia: null, firma: null, firmado_por: null, firmado_en: null }
      : {
          resultado,
          incomparecencia,
          firma: "junta",
          firmado_por: sesion.playerId ?? null,
          firmado_en: new Date().toISOString(),
        };
  const { error } = await db.from("club_pairings").update(cambios).eq("id", pairingId);
  if (error) return { error: error.message };

  // La pantalla de los dos jugadores se rehace sola: si uno estaba esperando a que el
  // otro confirmara, ve en el acto que la junta ya lo ha resuelto.
  await refrescar(tournamentId);
  return {};
}

// ---------------------------------------------------------------------------
// LOS JUGADORES APUNTAN SU RESULTADO (spec 2026-12-04).
//
// Uno propone, el otro confirma o rechaza; si el rival no usa la app, vale la palabra
// del que la usa. Las reglas (quién puede qué, la traducción Gané/Tablas/Perdí y los
// textos) viven en `src/lib/torneos/resultado-jugadores.ts`, que es puro y lo usa
// también la pantalla. Aquí solo se lee, se le pregunta y se escribe.
//
// TODA ESCRITURA ES CONDICIONADA: la condición del UPDATE repite lo que se comprobó al
// leer (sigue sin resultado, la propuesta sigue siendo la que era). Si entre medias el
// rival tocó algo, la escritura no encuentra fila y se dice "esto ha cambiado", en vez
// de pisar lo que el otro acaba de hacer. Leer y luego escribir a ciegas dejaba ese
// hueco abierto justo cuando más se usa: los dos jugadores, uno frente al otro, tocando
// a la vez.
//
// NADA DE ESTO SE EXPORTA salvo las tres acciones: en un fichero "use server" todo lo
// exportado lo puede llamar cualquiera desde el navegador.
// ---------------------------------------------------------------------------

const HA_CAMBIADO = "Esto ha cambiado mientras tanto, mira otra vez.";
const LISTA_CAMBIADA =
  "Alguien se ha apuntado o desapuntado justo ahora. Pulsa otra vez «Generar ronda 1»: saldrá con la lista nueva.";

type ParaJugador = {
  tournamentId: string;
  nombreTorneo: string;
  /** PERFIL de quien creó el torneo (no ficha), o null si se borró su cuenta. */
  creadoPor: string | null;
  mesa: number;
  decidir: ParaDecidir;
  /** Mesas abiertas en la app sin ninguna jugada: un "Jugar aquí" tocado sin querer. */
  vivasVacias: string[];
};

/**
 * Lee el emparejamiento con su torneo y sus mesas en vivo sin terminar, con la clave
 * de servicio. Quien llama ya ha comprobado la sesión; lo que se lee aquí es lo que
 * decide si la ficha de esa sesión juega esta partida.
 */
async function leerParaJugador(
  db: ReturnType<typeof createAdminClient>,
  pairingId: string
): Promise<ParaJugador | { error: string } | null> {
  const [{ data: par, error: errorPar }, { data: vivas, error: errorVivas }] = await Promise.all([
    db
      .from("club_pairings")
      .select(
        "id, mesa, blancas_id, negras_id, resultado, resultado_propuesto, propuesto_por, club_rounds!inner(tournament_id, club_tournaments!inner(nombre, estado, organizado_en, creado_por))"
      )
      .eq("id", pairingId)
      .maybeSingle(),
    db.from("live_games").select("id, jugadas").eq("club_pairing_id", pairingId).is("resultado", null),
  ]);
  // Un fallo al leer NO es "no hay mesa en vivo": decidir con datos que faltan podría
  // dejar proponer sobre una partida que se está jugando.
  if (errorPar || errorVivas) return { error: (errorPar ?? errorVivas)!.message };
  if (!par) return null;

  const ronda = par.club_rounds as unknown as {
    tournament_id: string;
    club_tournaments: { nombre: string; estado: string; organizado_en: string; creado_por: string | null };
  };
  const torneo = ronda.club_tournaments;
  const filasVivas = (vivas ?? []) as { id: string; jugadas: string[] | null }[];

  return {
    tournamentId: ronda.tournament_id,
    nombreTorneo: torneo.nombre,
    creadoPor: torneo.creado_por,
    mesa: par.mesa as number,
    decidir: {
      organizadoEn: torneo.organizado_en as ParaDecidir["organizadoEn"],
      estadoTorneo: torneo.estado as ParaDecidir["estadoTorneo"],
      blancasId: par.blancas_id as string,
      negrasId: par.negras_id as string,
      resultado: (par.resultado as Valor | null) ?? null,
      resultadoPropuesto: (par.resultado_propuesto as Valor | null) ?? null,
      propuestoPor: (par.propuesto_por as string | null) ?? null,
      enVivoConJugadas: filasVivas.some((v) => (v.jugadas ?? []).length > 0),
    },
    vivasVacias: filasVivas.filter((v) => (v.jugadas ?? []).length === 0).map((v) => v.id),
  };
}

/** Lo común a las tres acciones: leer y comprobar que el emparejamiento es de ese torneo. */
async function leerYComprobar(
  db: ReturnType<typeof createAdminClient>,
  tournamentId: string,
  pairingId: string
): Promise<ParaJugador | { error: string }> {
  const leido = await leerParaJugador(db, pairingId);
  if (!leido) return { error: "Ese emparejamiento no existe." };
  if ("error" in leido) return leido;
  // Sin esto, el id del torneo de la URL podría no tener nada que ver con la partida:
  // se difundiría y refrescaría otro torneo, y el aviso llevaría a una pantalla ajena.
  if (leido.tournamentId !== tournamentId) return { error: "Ese emparejamiento no es de este torneo." };
  return leido;
}

/** Nombre visible de una ficha para los avisos. Cae a "Tu rival" si no se puede leer. */
async function nombreDeFicha(db: ReturnType<typeof createAdminClient>, playerId: string): Promise<string> {
  const { data } = await db.from("players").select("nombre, apodo").eq("id", playerId).maybeSingle();
  return data ? nombreVisible(data as { nombre: string; apodo: string | null }) : "Tu rival";
}

/**
 * Un jugador apunta cómo ha ido su partida: Gané / Tablas / Perdí, desde SU lado.
 *
 * Si el rival tiene cuenta, queda como PROPUESTA (no cuenta hasta que la confirme). Si
 * no la tiene, vale la palabra del que sí (decisión del propietario): el resultado
 * cuenta ya, con firma "solo". Sirve también para CAMBIAR la propia propuesta mientras
 * el rival no conteste; la del rival no se pisa nunca.
 */
export async function proponerResultado(
  tournamentId: string,
  pairingId: string,
  desenlace: Desenlace
): Promise<Resultado> {
  const sesion = await sesionVerificada();
  if (!sesion?.playerId) return { error: "No autorizado" };
  const yo = sesion.playerId;
  if (!esDesenlace(desenlace)) return { error: "Elige cómo ha ido la partida." };

  const db = createAdminClient();
  const leido = await leerYComprobar(db, tournamentId, pairingId);
  if ("error" in leido) return leido;

  const puede = quePuede(leido.decidir, yo);
  if (puede.tipo === "nada") return { error: puede.motivo };
  if (puede.tipo === "responder") {
    return { error: "Tu rival ya ha apuntado un resultado: confírmalo o recházalo." };
  }
  const valor = valorDesde(desenlace, puede.color);

  // LA MESA VACÍA SE ANULA (spec, "Choque con las partidas en vivo"): un "Jugar aquí"
  // tocado sin querer no puede atascar el resultado una hora hasta que pase el cron.
  // Condicionado a que SIGA vacía y sin terminar: si alguien ha hecho su primera jugada
  // entre la lectura y aquí, esa mesa ya no se toca. Sin difundir, igual que el cron
  // cuando anula las que no llegaron a empezar.
  if (leido.vivasVacias.length > 0) {
    const { error: errorAnular } = await db
      .from("live_games")
      .delete()
      .in("id", leido.vivasVacias)
      .is("resultado", null)
      .eq("jugadas", "{}");
    if (errorAnular) return { error: "No se ha podido cerrar la mesa abierta en la app. Prueba otra vez." };
  }

  // ¿El rival usa la app? Un fallo al mirarlo NO es "no tiene cuenta": eso daría el
  // resultado por bueno sin que nadie lo confirme.
  const { data: perfilRival, error: errorRival } = await db
    .from("profiles")
    .select("id")
    .eq("player_id", puede.rivalId)
    .maybeSingle();
  if (errorRival) return { error: errorRival.message };

  const ahora = new Date().toISOString();
  // Las dos escrituras llevan la misma guarda sobre la propuesta: no se pisa la del
  // rival ni siquiera en el caso "solo" (p. ej. si propuso y luego borró su cuenta).
  const sinPropuestaAjena = `propuesto_por.is.null,propuesto_por.eq.${yo}`;
  const { data: escrito, error } = perfilRival
    ? await db
        .from("club_pairings")
        .update({ resultado_propuesto: valor, propuesto_por: yo, propuesto_en: ahora })
        .eq("id", pairingId)
        .is("resultado", null)
        .or(sinPropuestaAjena)
        .select("id")
        .maybeSingle()
    : await db
        .from("club_pairings")
        .update({ resultado: valor, firma: "solo", firmado_por: yo, firmado_en: ahora })
        .eq("id", pairingId)
        .is("resultado", null)
        .or(sinPropuestaAjena)
        .select("id")
        .maybeSingle();
  if (error) return { error: error.message };
  if (!escrito) {
    await refrescar(tournamentId);
    return { error: HA_CAMBIADO };
  }

  // El rival suele estar sentado enfrente con la pantalla del torneo abierta: que le
  // salga el "¿Es así?" sin recargar.
  await refrescar(tournamentId);

  // Aviso al rival, solo si hay propuesta que contestar y si de verdad ha cambiado algo
  // (repetir la misma propuesta, p. ej. un doble toque, no vuelve a avisar).
  const repetida = puede.tipo === "esperando" && puede.propuesto === valor;
  if (perfilRival && !repetida) {
    const colorDelRival = puede.color === "blancas" ? "negras" : "blancas";
    after(async () => {
      try {
        const proponente = await nombreDeFicha(db, yo);
        const { titulo, cuerpo } = avisoPropuesta({
          proponente,
          mesa: leido.mesa,
          propuesto: valor,
          colorDelRival,
          torneo: leido.nombreTorneo,
        });
        await avisar([perfilRival.id as string], {
          tipo: "resultado_propuesto",
          titulo,
          cuerpo,
          url: `/club/jugar/torneos/${tournamentId}`,
        });
      } catch (e) {
        // El resultado ya está apuntado; un aviso que no sale no lo deshace.
        console.error("[torneo] aviso de resultado propuesto", pairingId, e);
      }
    });
  }
  return {};
}

/** Quien propuso se echa atrás mientras el rival no haya contestado. */
export async function retirarPropuesta(tournamentId: string, pairingId: string): Promise<Resultado> {
  const sesion = await sesionVerificada();
  if (!sesion?.playerId) return { error: "No autorizado" };
  const yo = sesion.playerId;

  const db = createAdminClient();
  const leido = await leerYComprobar(db, tournamentId, pairingId);
  if ("error" in leido) return leido;

  const puede = quePuede(leido.decidir, yo);
  if (puede.tipo === "nada") return { error: puede.motivo };
  if (puede.tipo !== "esperando") return { error: "No tienes ningún resultado apuntado que retirar." };

  // Solo la MÍA y solo si sigue sin resultado: si el rival ya la ha confirmado, retirar
  // no puede deshacer su confirmación.
  const { data: escrito, error } = await db
    .from("club_pairings")
    .update({ resultado_propuesto: null, propuesto_por: null, propuesto_en: null })
    .eq("id", pairingId)
    .is("resultado", null)
    .eq("propuesto_por", yo)
    .select("id")
    .maybeSingle();
  if (error) return { error: error.message };
  if (!escrito) {
    await refrescar(tournamentId);
    return { error: HA_CAMBIADO };
  }

  await refrescar(tournamentId);
  return {};
}

/**
 * El rival contesta a la propuesta: Confirmar (pasa a ser el resultado, con firma
 * "rival") o No es así (se borra y se avisa a quien la hizo y a quien creó el torneo).
 *
 * `valorVisto` ES LO QUE EL JUGADOR TENÍA EN PANTALLA. Si el que propuso lo cambió entre
 * medias, no se confirma algo que no se ha visto: la escritura exige que la propuesta
 * siga siendo esa, y si no, "el resultado ha cambiado".
 */
export async function responderPropuesta(
  tournamentId: string,
  pairingId: string,
  acepta: boolean,
  valorVisto: Valor
): Promise<Resultado> {
  const sesion = await sesionVerificada();
  if (!sesion?.playerId) return { error: "No autorizado" };
  const yo = sesion.playerId;
  if (typeof acepta !== "boolean" || !esValor(valorVisto)) return { error: "Esa respuesta no vale." };

  const db = createAdminClient();
  const leido = await leerYComprobar(db, tournamentId, pairingId);
  if ("error" in leido) return leido;

  const puede = quePuede(leido.decidir, yo);
  if (puede.tipo === "nada") return { error: puede.motivo };
  if (puede.tipo === "esperando") {
    return { error: "Ese resultado lo has apuntado tú: lo tiene que confirmar tu rival." };
  }
  if (puede.tipo !== "responder") return { error: "No hay ningún resultado que confirmar." };
  if (puede.propuesto !== valorVisto) {
    await refrescar(tournamentId);
    return { error: "El resultado ha cambiado, mira otra vez." };
  }

  // Al aceptar, el trigger de la 0057 borra la propuesta al ver `resultado`; aquí solo
  // va el resultado y la firma. La guarda es la misma en los dos casos: sin resultado,
  // con la propuesta que vi y hecha por el rival (nunca por mí).
  const cambios = acepta
    ? { resultado: valorVisto, firma: "rival", firmado_por: yo, firmado_en: new Date().toISOString() }
    : { resultado_propuesto: null, propuesto_por: null, propuesto_en: null };
  const { data: escrito, error } = await db
    .from("club_pairings")
    .update(cambios)
    .eq("id", pairingId)
    .is("resultado", null)
    .eq("resultado_propuesto", valorVisto)
    .eq("propuesto_por", puede.rivalId)
    .select("id")
    .maybeSingle();
  if (error) return { error: error.message };
  if (!escrito) {
    await refrescar(tournamentId);
    return { error: HA_CAMBIADO };
  }

  await refrescar(tournamentId);

  // Confirmar no avisa a nadie (spec): el que propuso lo ve en directo y ya está.
  if (!acepta) {
    const rivalId = puede.rivalId;
    after(async () => {
      try {
        const [{ data: perfilProponente, error: errorProponente }, quienRechaza] = await Promise.all([
          db.from("profiles").select("id").eq("player_id", rivalId).maybeSingle(),
          nombreDeFicha(db, yo),
        ]);
        // Sin esto, un fallo de lectura se confunde con "el proponente no usa la app".
        if (errorProponente) {
          console.error("[torneo] no se pudo leer el perfil del proponente", pairingId, errorProponente.message);
        }
        const { ids, tambienJunta } = destinatariosRechazo({
          proponente: (perfilProponente?.id as string | undefined) ?? null,
          creador: leido.creadoPor,
          quienRechaza: sesion.userId,
        });
        // Sin creador a quien avisar, la junta: que un desacuerdo no caiga en saco roto.
        const destinatarios = tambienJunta ? [...ids, ...(await destinatariosJunta(sesion.userId))] : ids;
        const { titulo, cuerpo } = avisoRechazo({ quienRechaza, mesa: leido.mesa, torneo: leido.nombreTorneo });
        await avisar(destinatarios, {
          tipo: "resultado_rechazado",
          titulo,
          cuerpo,
          url: `/club/jugar/torneos/${tournamentId}`,
        });
      } catch (e) {
        console.error("[torneo] aviso de resultado rechazado", pairingId, e);
      }
    });
  }
  return {};
}

/**
 * Borra la última ronda, para deshacer un emparejamiento que no valía.
 *
 * `numero` es la ronda que la pantalla enseñó al confirmar: solo se borra si sigue siendo
 * la última (`motivoParaNoBorrarRonda`). Sin eso, dos confirmaciones a la vez borraban
 * dos rondas (auditoría del 2026-12-07).
 */
export async function borrarUltimaRonda(tournamentId: string, numero: number): Promise<Resultado> {
  const sesion = await sesionVerificada();
  if (!sesion?.esJunta) return { error: "No autorizado" };

  const supabase = await createServerSupabase();
  const { data: ultima, error: errorUltima } = await supabase
    .from("club_rounds")
    .select("id, numero")
    .eq("tournament_id", tournamentId)
    .order("numero", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (errorUltima) return { error: errorUltima.message };
  const motivo = motivoParaNoBorrarRonda((ultima?.numero as number | undefined) ?? null, numero);
  if (motivo || !ultima) return { error: motivo ?? "No hay ninguna ronda que borrar." };

  // NO CON PARTIDAS JUGÁNDOSE EN LA APP (fallo del 2026-12-06): `live_games` apunta al
  // emparejamiento con `on delete set null` (0022, `restrict` desde la 0064), así que la partida seguiría, pero al
  // acabar su resultado no iría a ningún sitio, y si la ronda nueva los volvía a
  // emparejar tendrían que jugar otra vez. Las abandonadas las cierra o anula el cron
  // pasada una hora. Un fallo al leer no es "no hay": se para.
  const { data: paresUltima, error: errorPares } = await supabase
    .from("club_pairings")
    .select("id")
    .eq("round_id", ultima.id);
  if (errorPares) return { error: errorPares.message };
  const idsPares = (paresUltima ?? []).map((p) => p.id as string);
  if (idsPares.length > 0) {
    const { data: jugandose, error: errorVivo } = await supabase
      .from("live_games")
      .select("id")
      .in("club_pairing_id", idsPares)
      .is("resultado", null);
    if (errorVivo) return { error: errorVivo.message };
    const n = (jugandose ?? []).length;
    if (n > 0) {
      return {
        error:
          n === 1
            ? "Hay 1 partida de esta ronda jugándose en la app: espera a que acabe antes de borrar la ronda."
            : `Hay ${n} partidas de esta ronda jugándose en la app: espera a que acaben antes de borrar la ronda.`,
      };
    }
  }

  // Las partidas ya terminadas se sueltan de sus mesas (quedan como partidas sueltas); si
  // alguien abre una entre la comprobación de arriba y el borrado, la base lo para (0064,
  // `src/lib/vivo/partidas-de-mesas.ts`) y no se borra nada.
  const admin = createAdminClient();
  const soltar = await soltarTerminadas(admin, idsPares);
  if ("error" in soltar) return { error: soltar.error };

  // Los emparejamientos caen en cascada con la ronda.
  const { error } = await supabase
    .from("club_rounds")
    .delete()
    .eq("id", ultima.id)
    .eq("numero", numero);
  if (error) {
    await volverAAtar(admin, soltar.soltadas);
    return { error: seAbrioUnaPartida(error) ? MENSAJE_PARTIDA_ABIERTA.ronda : error.message };
  }

  // Si no queda ninguna ronda, el torneo vuelve a admitir inscripciones.
  //
  // Y SE OLVIDAN EL ORDEN INICIAL Y EL SORTEO: al generar otra vez la ronda 1 se
  // recalculan, porque entre medias pueden cambiar los inscritos o sus ELO. Se acepta que
  // eso permita repetir el sorteo de color (spec 2026-12-04).
  //
  // UN FALLO AL CONTAR NO ES "NO QUEDA NINGUNA": antes se tomaba como 0 y un torneo en
  // marcha volvía a inscripción perdiendo TPN y sorteo. Solo con un 0 de verdad.
  const { count, error: errorContar } = await supabase
    .from("club_rounds")
    .select("id", { count: "exact", head: true })
    .eq("tournament_id", tournamentId);
  if (errorContar) {
    await refrescar(tournamentId);
    return { error: `Ronda borrada, pero no se ha podido comprobar si quedan más: ${errorContar.message}` };
  }
  if (count === 0) {
    const { data: torneo, error: errorSistema } = await supabase
      .from("club_tournaments")
      .select("sistema")
      .eq("id", tournamentId)
      .maybeSingle();
    if (errorSistema) return { error: errorSistema.message };
    // Los descansos de las rondas que un tardío se perdió (0060) sobran: vuelve a entrar
    // desde la ronda 1 como todos. Sus descansos pedidos de verdad, para rondas en las que
    // ya estaba, se quedan.
    const { data: tardios, error: errorTardios } = await supabase
      .from("club_tournament_players")
      .select("player_id, entra_en_ronda")
      .eq("tournament_id", tournamentId)
      .gt("entra_en_ronda", 1);
    if (errorTardios) return { error: errorTardios.message };
    for (const t of tardios ?? []) {
      const { error: errorSobran } = await supabase
        .from("club_tournament_byes")
        .delete()
        .eq("tournament_id", tournamentId)
        .eq("player_id", t.player_id)
        .lt("ronda", t.entra_en_ronda);
      if (errorSobran) return { error: errorSobran.message };
    }
    const [{ error: errorTorneo }, { error: errorInscritos }] = await Promise.all([
      supabase
        .from("club_tournaments")
        // En liguilla las rondas salen solas de los inscritos (se recalculan en la ronda
        // 1, y la lista vuelve a estar abierta); en suizo se quedan las que se eligieron.
        .update(
          torneo?.sistema === "liguilla"
            ? { estado: "inscripcion", color_inicial: null, rondas_totales: null }
            : { estado: "inscripcion", color_inicial: null }
        )
        .eq("id", tournamentId),
      // Vuelve a inscripción: todos empiezan en la ronda 1 y nadie está retirado (0060).
      supabase
        .from("club_tournament_players")
        .update({ tpn: null, elo_siembra: null, entra_en_ronda: 1, retirado_desde: null })
        .eq("tournament_id", tournamentId),
    ]);
    const fallo = errorTorneo ?? errorInscritos;
    if (fallo) return { error: fallo.message };
  }

  await refrescar(tournamentId);
  return {};
}

/**
 * Borra un torneo interno entero. Lo puede borrar CUALQUIERA DE LA JUNTA o QUIEN LO CREÓ
 * (aunque ya no sea de la junta), y cualquier admin (pedido del propietario, 2026-12-06:
 * antes solo quien lo creó, y un torneo de prueba de otro de la junta no lo podía quitar
 * nadie más).
 *
 * TAMBIÉN CON RESULTADOS (decisión del propietario, 2026-12-06; antes se negaba): se van
 * el torneo, sus rondas y sus resultados. El ELO del club se recalcula de las partidas
 * con resultado de todos los torneos (`leerRanking`), así que cambiaría; está apagado en
 * pantalla desde el 2026-08-13. Las partidas guardadas en el repositorio se quedan, y las
 * partidas en vivo ya terminadas también (se sueltan de su mesa antes de borrar y quedan
 * como partidas sueltas; desde la 0064 la base no deja borrar una mesa con partida).
 *
 * Lo que NO se borra: un torneo con una partida EN JUEGO en la app. Se quedaría sin
 * torneo a media partida y su resultado ya no iría a ningún sitio.
 *
 * Rondas y emparejamientos caen en cascada con el torneo (0015).
 */
export async function borrarTorneoInterno(tournamentId: string): Promise<Resultado> {
  const sesion = await sesionVerificada();
  if (!sesion) return { error: "No autorizado" };

  const supabase = await createServerSupabase();
  const { data: torneo, error: errorTorneo } = await supabase
    .from("club_tournaments")
    .select("id, creado_por")
    .eq("id", tournamentId)
    .maybeSingle();
  if (errorTorneo) return { error: errorTorneo.message };
  if (!torneo) return { error: "Ese torneo ya no existe." };

  // `creado_por` puede ser null (se borró la cuenta de quien lo creó): entonces es cosa
  // de la junta.
  const esCreador = torneo.creado_por !== null && torneo.creado_por === sesion.userId;
  if (!sesion.esJunta && !sesion.esAdmin && !esCreador) {
    return { error: "Solo puede borrarlo quien lo creó o la junta." };
  }

  // UN FALLO AL LEER NO ES "NO HAY" (fallo del 2026-12-06): si no, un corte puntual
  // se saltaba la comprobación de resultados y se borraba un torneo jugado entero.
  const { data: rondas, error: errorRondas } = await supabase
    .from("club_rounds")
    .select("id")
    .eq("tournament_id", tournamentId);
  if (errorRondas) return { error: errorRondas.message };
  const idsRondas = (rondas ?? []).map((r) => r.id);

  let idsPares: string[] = [];
  if (idsRondas.length > 0) {
    const { data: todos, error: errorTodos } = await supabase
      .from("club_pairings")
      .select("id")
      .in("round_id", idsRondas);
    if (errorTodos) return { error: errorTodos.message };
    idsPares = (todos ?? []).map((p) => p.id as string);
    if (idsPares.length > 0) {
      const { data: enVivo, error: errorVivo } = await supabase
        .from("live_games")
        .select("id")
        .in("club_pairing_id", idsPares)
        .is("resultado", null)
        .limit(1);
      if (errorVivo) return { error: errorVivo.message };
      if ((enVivo ?? []).length > 0) {
        return {
          error: "Hay una partida de este torneo jugándose ahora en la app: espera a que acabe para borrarlo.",
        };
      }
    }
  }

  // Quien lo creó y ya no es de la junta no pasa la RLS de borrar (es de la junta): para
  // él, la clave de servicio, ya comprobado todo arriba.
  const borrador = sesion.esJunta ? supabase : createAdminClient();
  // Las terminadas se sueltan (quedan como partidas sueltas); una que se abra entre la
  // comprobación y el borrado lo para en la base (0064) y no se borra nada.
  const admin = createAdminClient();
  const soltar = await soltarTerminadas(admin, idsPares);
  if ("error" in soltar) return { error: soltar.error };
  const { error } = await borrador.from("club_tournaments").delete().eq("id", tournamentId);
  if (error) {
    await volverAAtar(admin, soltar.soltadas);
    return { error: seAbrioUnaPartida(error) ? MENSAJE_PARTIDA_ABIERTA.torneo : error.message };
  }

  await refrescar(tournamentId);
  return {};
}

/** Cierra el torneo. Se puede reabrir por si se cerró antes de tiempo. */
/**
 * Pega o cambia el enlace público del torneo en ChessPairings.
 *
 * ES DE LA JUNTA Y NO DE `puedeOrganizar`: en un torneo presencial la pantalla es solo
 * lectura para rondas y resultados —eso lo manda ChessPairings— pero **el enlace es
 * nuestro**, igual que las inscripciones. Y hace falta poder ponerlo después: lo normal
 * es crear el torneo aquí para que la gente se apunte y montarlo allí más tarde, así que
 * al crearlo todavía no existe la página.
 *
 * VACÍO LO QUITA. Si el torneo se movió de sitio, dejar un enlace muerto es peor que no
 * tener ninguno.
 */
export async function ponerUrlPublica(
  tournamentId: string,
  url: string
): Promise<Resultado> {
  const sesion = await sesionVerificada();
  if (!sesion?.esJunta) return { error: "No autorizado" };

  const limpia = url.trim();
  if (limpia && !/^https?:\/\//i.test(limpia)) {
    return { error: "El enlace tiene que empezar por http:// o https://" };
  }
  // TIENE QUE LLEVAR EL id DEL TORNEO, que es lo único que de verdad usamos: con él se
  // pide su clasificación a la API. Un enlace sin `id=` se guarda tan campante y luego
  // no trae nada, y desde fuera parece que la integración no funciona.
  //
  // Pasó el 2026-08-26: se pegó `my.chesspairings.org/torneo.php?id=5759`, sin el
  // `/pubblico/` que lleva el enlace de verdad. Funcionó de casualidad —el id estaba— y
  // el botón de salida habría llevado a una página inexistente si su API hubiera fallado.
  // EL ATAJO SE RESUELVE ANTES DE JUZGARLO: el enlace que reparte su botón de compartir
  // (`t.php?c=...`) no lleva id, pero redirige al que sí. Rechazarlo sin seguirlo era
  // mandar al organizador a buscar "la buena" cuando ya tenía la buena.
  // SOLO ENLACES DE CHESSPAIRINGS, y se mira ANTES de pedir nada: si no, el propio
  // intento de resolverlo ya sería la petición que se quiere evitar.
  if (limpia && !esEnlaceChessPairings(limpia)) {
    return {
      error:
        "Ese enlace no es de ChessPairings. Copia el que da su botón de compartir: empieza por https://my.chesspairings.org",
    };
  }
  const resuelta = limpia ? await resolverEnlacePublico(limpia) : "";

  if (resuelta && idDesdeEnlace(resuelta) === null) {
    return {
      error:
        "Ese enlace no lleva a un torneo de ChessPairings. Copia el que da su botón de compartir, o la dirección de su página pública.",
    };
  }

  const supabase = await createServerSupabase();
  const { error } = await supabase
    .from("club_tournaments")
    .update({ url_publica: resuelta || null })
    .eq("id", tournamentId);
  if (error) return { error: error.message };

  await refrescar(tournamentId);
  return {};
}

export async function cambiarEstadoTorneo(
  tournamentId: string,
  estado: "en_curso" | "terminado"
): Promise<Resultado> {
  const sesion = await sesionVerificada();
  if (!sesion?.esJunta) return { error: "No autorizado" };
  const origen = estadosDeLosQueSeViene(estado);
  if (!origen) return { error: "Ese cambio de estado no existe." };

  // NO SE CIERRA CON PROPUESTAS SIN CONFIRMAR (decisión del propietario). En la última
  // ronda no hay "Generar ronda" que frene, y la clasificación final y la crónica se
  // harían con partidas a medias; además, con el torneo cerrado los jugadores ya no
  // podrían confirmar. Cerrar con partidas SIN NADA apuntado sigue permitido, como antes.
  if (estado === "terminado") {
    const db = createAdminClient();
    const { data: rondas, error: errorRondas } = await db
      .from("club_rounds")
      .select("id")
      .eq("tournament_id", tournamentId);
    if (errorRondas) return { error: errorRondas.message };
    const idsRondas = (rondas ?? []).map((r) => r.id as string);
    if (idsRondas.length > 0) {
      // Un fallo al leer no es "no hay pendientes": se para en vez de cerrar a ciegas.
      const { data: pares, error: errorPares } = await db
        .from("club_pairings")
        .select("resultado, resultado_propuesto")
        .in("round_id", idsRondas);
      if (errorPares) return { error: errorPares.message };
      const pendientes = propuestasPendientes(
        (pares ?? []).map((p) => ({
          resultado: (p.resultado as Valor | null) ?? null,
          resultadoPropuesto: (p.resultado_propuesto as Valor | null) ?? null,
        }))
      );
      if (pendientes === 1) {
        return { error: "Hay 1 resultado sin confirmar: dalo por bueno o corrígelo antes de cerrar." };
      }
      if (pendientes > 1) {
        return {
          error: `Hay ${pendientes} resultados sin confirmar: dalos por buenos o corrígelos antes de cerrar.`,
        };
      }
    }
  }

  // Con la condición del estado de origen (`estadosDeLosQueSeViene`): si ya ha cambiado
  // (doble toque, otra persona de la junta), no se repite ni sale otra crónica.
  const supabase = await createServerSupabase();
  const { data: cambiados, error } = await supabase
    .from("club_tournaments")
    .update({ estado })
    .eq("id", tournamentId)
    .in("estado", origen)
    .select("id");
  if (error) return { error: error.message };
  if ((cambiados ?? []).length === 0) {
    await refrescar(tournamentId);
    return {
      error:
        estado === "terminado"
          ? "El torneo ya no está en curso (quizá ya lo ha cerrado alguien). Recarga la página."
          : "El torneo ya no está cerrado (quizá ya lo ha reabierto alguien). Recarga la página.",
    };
  }

  // Borrador de noticia para la junta; tras la respuesta y sin que un fallo afecte al cambio.
  if (estado === "terminado") {
    after(() =>
      prepararNoticiaTorneo(tournamentId).catch((e) => console.error("[noticias] torneo", tournamentId, e))
    );
  }

  await refrescar(tournamentId);
  return {};
}
