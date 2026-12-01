"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { sesionVerificada } from "@/lib/auth/sesion";
import { ELO_POR_DEFECTO } from "@/lib/club/elo";
import {
  calendarioLiguilla,
  emparejarSuizo,
  rondasRecomendadas,
} from "@/lib/club/emparejar";
import { estadoParaEmparejar, rondaCompleta } from "@/lib/club/clasificacion";
import { prepararNoticiaTorneo } from "@/lib/noticias/torneo";
import { difundirTorneo } from "@/lib/vivo/difundir";
import { leerTorneo } from "./datos";
import { esEnlaceChessPairings, idDesdeEnlace, resolverEnlacePublico } from "@/lib/import/chesspairings";

type Resultado = {
  error?: string;
  id?: string;
  /**
   * Un aviso que NO es un error: la cosa se ha hecho, pero hay algo que decir. Nació
   * para las revanchas del suizo, que hasta el 2026-08-26 pasaban en silencio.
   */
  aviso?: string;
};

function refrescar(id?: string): void {
  revalidatePath("/club/jugar/torneos");
  revalidatePath("/club/jugar/torneos/ranking");
  if (id) revalidatePath(`/club/jugar/torneos/${id}`);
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
    })
    .select("id")
    .single();
  if (error) return { error: error.message };

  refrescar();
  return { id: data.id };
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
    .select("estado")
    .eq("id", tournamentId)
    .single();
  if (torneo?.estado !== "inscripcion") {
    return { error: "El torneo ya ha empezado: no se puede cambiar la lista de inscritos." };
  }

  if (!inscribir) {
    const { error } = await supabase
      .from("club_tournament_players")
      .delete()
      .eq("tournament_id", tournamentId)
      .eq("player_id", playerId);
    if (error) return { error: error.message };
  } else {
    // El ELO de partida: el oficial más alto que tenga, o el de por defecto.
    // TODOS ARRANCAN EN 1000 (decisión del propietario, 2026-08-11): el ranking
    // interno es mérito dentro del club, no un espejo del ELO de fuera. Antes se
    // consultaba aquí el oficial de cada uno; ver el comentario de ELO_POR_DEFECTO.
    const elo = ELO_POR_DEFECTO;

    const { error } = await supabase
      .from("club_tournament_players")
      .upsert(
        { tournament_id: tournamentId, player_id: playerId, elo_inicial: elo },
        { onConflict: "tournament_id,player_id" }
      );
    if (error) return { error: error.message };
  }

  refrescar(tournamentId);
  return {};
}

/**
 * Genera la ronda siguiente.
 *
 * En liguilla se calcula el calendario completo la primera vez y se van creando
 * las rondas de ese calendario; en suizo cada ronda se empareja con los
 * resultados de las anteriores, que es lo que hace suizo a un suizo.
 *
 * No deja generar si la ronda anterior tiene partidas sin resultado: emparejar
 * con datos a medias daría un cruce que habría que deshacer.
 */
export async function generarRonda(tournamentId: string): Promise<Resultado> {
  const sesion = await sesionVerificada();
  if (!sesion?.esJunta) return { error: "No autorizado" };

  const supabase = await createServerSupabase();
  const torneo = await leerTorneo(supabase, tournamentId);
  if (!torneo) return { error: "Ese torneo no existe." };
  if (torneo.estado === "terminado") return { error: "El torneo ya ha terminado." };
  if (torneo.inscritos.length < 2) {
    return { error: "Hacen falta al menos dos inscritos." };
  }

  const ultima = torneo.rondas[torneo.rondas.length - 1];
  if (ultima && !rondaCompleta(ultima)) {
    return { error: `Faltan resultados de la ronda ${ultima.numero}.` };
  }

  const numero = torneo.rondas.length + 1;
  const fichas = torneo.inscritos.map((i) => i.ficha);

  let repetidas = 0;
  let emparejamientos: { blancas: string; negras: string }[];
  let descansa: string | null;

  if (torneo.sistema === "liguilla") {
    const calendario = calendarioLiguilla(fichas);
    if (numero > calendario.length) {
      return { error: "La liguilla ya tiene todas sus rondas." };
    }
    const ronda = calendario[numero - 1];
    emparejamientos = ronda.emparejamientos;
    descansa = ronda.descansa;
  } else {
    const tope = torneo.rondasTotales ?? rondasRecomendadas(fichas.length);
    if (numero > tope) return { error: `Este suizo es de ${tope} rondas.` };
    const estado = estadoParaEmparejar(torneo.rondas, torneo.inscritos);
    const ronda = emparejarSuizo(estado, numero);
    emparejamientos = ronda.emparejamientos;
    descansa = ronda.descansa;
    // LAS REVANCHAS SE DICEN. `emparejarSuizo` repite el enfrentamiento más cercano en
    // puntos cuando alguien ya ha jugado contra todos los que quedan —es lo correcto en
    // un torneo de club, mejor una revancha que una ronda imposible— pero esa lista
    // llevaba meses calculándose sin que nadie la mirara. Un emparejamiento repetido en
    // silencio es de las cosas que descubre el jugador, no el organizador.
    if (ronda.repeticiones.length > 0) {
      repetidas = ronda.repeticiones.length;
    }
  }

  const { data: rondaCreada, error: errorRonda } = await supabase
    .from("club_rounds")
    .insert({ tournament_id: tournamentId, numero, descansa_id: descansa })
    .select("id")
    .single();
  if (errorRonda) return { error: errorRonda.message };

  const { error: errorPares } = await supabase.from("club_pairings").insert(
    emparejamientos.map((e, i) => ({
      round_id: rondaCreada.id,
      mesa: i + 1,
      blancas_id: e.blancas,
      negras_id: e.negras,
    }))
  );
  if (errorPares) return { error: errorPares.message };

  // La primera ronda arranca el torneo, y a partir de ahí la lista de inscritos
  // queda cerrada.
  if (torneo.estado === "inscripcion") {
    await supabase
      .from("club_tournaments")
      .update({
        estado: "en_curso",
        rondas_totales:
          torneo.sistema === "liguilla"
            ? calendarioLiguilla(fichas).length
            : (torneo.rondasTotales ?? rondasRecomendadas(fichas.length)),
      })
      .eq("id", tournamentId);
  }

  refrescar(tournamentId);
  if (repetidas > 0) {
    return {
      aviso:
        repetidas === 1
          ? `Ronda ${numero} generada, pero una partida es una revancha: ya no quedaban rivales nuevos para todos.`
          : `Ronda ${numero} generada, pero ${repetidas} partidas son revanchas: ya no quedaban rivales nuevos para todos.`,
    };
  }
  return {};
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
  let valor: string | null = null;
  if (fechaHoraISO && fechaHoraISO.trim()) {
    const cuando = new Date(fechaHoraISO);
    if (Number.isNaN(cuando.getTime())) return { error: "Esa fecha no vale." };
    valor = cuando.toISOString();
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
  await difundirTorneo(tournamentId);
  refrescar(tournamentId);
  return {};
}

/** Anota (o corrige) el resultado de una partida. */
export async function anotarResultado(
  tournamentId: string,
  pairingId: string,
  resultado: "1" | "0.5" | "0" | null
): Promise<Resultado> {
  const sesion = await sesionVerificada();
  if (!sesion?.esJunta) return { error: "No autorizado" };

  const supabase = await createServerSupabase();
  const { error } = await supabase
    .from("club_pairings")
    .update({ resultado })
    .eq("id", pairingId);
  if (error) return { error: error.message };

  refrescar(tournamentId);
  return {};
}

/** Borra la última ronda, para deshacer un emparejamiento que no valía. */
export async function borrarUltimaRonda(tournamentId: string): Promise<Resultado> {
  const sesion = await sesionVerificada();
  if (!sesion?.esJunta) return { error: "No autorizado" };

  const supabase = await createServerSupabase();
  const { data: ultima } = await supabase
    .from("club_rounds")
    .select("id")
    .eq("tournament_id", tournamentId)
    .order("numero", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!ultima) return { error: "No hay ninguna ronda que borrar." };

  // Los emparejamientos caen en cascada con la ronda.
  const { error } = await supabase.from("club_rounds").delete().eq("id", ultima.id);
  if (error) return { error: error.message };

  // Si no queda ninguna ronda, el torneo vuelve a admitir inscripciones.
  const { count } = await supabase
    .from("club_rounds")
    .select("id", { count: "exact", head: true })
    .eq("tournament_id", tournamentId);
  if ((count ?? 0) === 0) {
    await supabase
      .from("club_tournaments")
      .update({ estado: "inscripcion" })
      .eq("id", tournamentId);
  }

  refrescar(tournamentId);
  return {};
}

/**
 * Borra un torneo interno entero. Lo puede borrar QUIEN LO CREÓ (y cualquier admin).
 *
 * SOLO SI NO SE HA JUGADO NADA, y esta es la parte importante: el ELO del club no se
 * guarda en ninguna tabla, se recalcula recorriendo todas las partidas con resultado
 * de todos los torneos internos (ver `leerRanking`). Borrar un torneo con resultados
 * reescribiría el ranking del club en silencio y sin forma de deshacerlo. Un torneo
 * jugado es historia, no una equivocación: eso se CIERRA, no se borra.
 *
 * Tampoco se borra si alguna de sus mesas se ha abierto en la app: `live_games` apunta
 * al emparejamiento con `on delete set null` (0022), así que esas partidas quedarían
 * sueltas, sin torneo y sin poder volver a él.
 *
 * Rondas y emparejamientos caen en cascada con el torneo (0015).
 */
export async function borrarTorneoInterno(tournamentId: string): Promise<Resultado> {
  const sesion = await sesionVerificada();
  if (!sesion?.esJunta) return { error: "No autorizado" };

  const supabase = await createServerSupabase();
  const { data: torneo } = await supabase
    .from("club_tournaments")
    .select("id, creado_por")
    .eq("id", tournamentId)
    .maybeSingle();
  if (!torneo) return { error: "Ese torneo ya no existe." };

  // `creado_por` puede ser null (se borró la cuenta de quien lo creó): entonces es
  // cosa de admin, porque no hay de quién decir que era.
  if (!sesion.esAdmin && torneo.creado_por !== sesion.userId) {
    return { error: "Solo puede borrarlo quien lo creó." };
  }

  const { data: rondas } = await supabase
    .from("club_rounds")
    .select("id")
    .eq("tournament_id", tournamentId);
  const idsRondas = (rondas ?? []).map((r) => r.id);

  if (idsRondas.length > 0) {
    const { data: jugados } = await supabase
      .from("club_pairings")
      .select("id")
      .in("round_id", idsRondas)
      .not("resultado", "is", null)
      .limit(1);
    if ((jugados ?? []).length > 0) {
      return {
        // Sin mencionar el ELO del club: está apagado en pantalla (2026-08-13), así que
      // nombrarlo en un error sería hablarle al socio de algo que no ve. El motivo de
      // fondo no cambia y sigue en el comentario de la cabecera.
      error: "Este torneo ya tiene resultados: ciérralo en vez de borrarlo.",
      };
    }

    const { data: todos } = await supabase
      .from("club_pairings")
      .select("id")
      .in("round_id", idsRondas);
    const idsPares = (todos ?? []).map((p) => p.id);
    if (idsPares.length > 0) {
      const { data: enVivo } = await supabase
        .from("live_games")
        .select("id")
        .in("club_pairing_id", idsPares)
        .limit(1);
      if ((enVivo ?? []).length > 0) {
        return {
          error: "Hay partidas de este torneo abiertas en la app: no se puede borrar.",
        };
      }
    }
  }

  const { error } = await supabase.from("club_tournaments").delete().eq("id", tournamentId);
  if (error) return { error: error.message };

  refrescar();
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

  refrescar(tournamentId);
  return {};
}

export async function cambiarEstadoTorneo(
  tournamentId: string,
  estado: "en_curso" | "terminado"
): Promise<Resultado> {
  const sesion = await sesionVerificada();
  if (!sesion?.esJunta) return { error: "No autorizado" };

  const supabase = await createServerSupabase();
  const { error } = await supabase
    .from("club_tournaments")
    .update({ estado })
    .eq("id", tournamentId);
  if (error) return { error: error.message };

  // Borrador de noticia para la junta; tras la respuesta y sin que un fallo afecte al cambio.
  if (estado === "terminado") {
    after(() =>
      prepararNoticiaTorneo(tournamentId).catch((e) => console.error("[noticias] torneo", tournamentId, e))
    );
  }

  refrescar(tournamentId);
  return {};
}
