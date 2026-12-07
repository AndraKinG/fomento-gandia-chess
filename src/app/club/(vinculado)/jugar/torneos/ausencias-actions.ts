"use server";

/**
 * Descansos pedidos, retiradas, incorporaciones tardías y cambios de emparejamiento a mano
 * en los torneos del club (migración 0060, spec
 * `docs/superpowers/specs/2026-12-06-ausencias-retiradas-incomparecencias-design.md`).
 * Las incomparecencias van en `anotarResultado` (`actions.ts`).
 *
 * Todo es del SUIZO que se juega en la app: en una liguilla el calendario es fijo desde la
 * ronda 1, y los de ChessPairings son de solo lectura.
 *
 * ESCRIBE CON LA CLAVE DE SERVICIO tras comprobarlo todo aquí, como las propuestas de
 * resultado (0057) y `apuntarme`: el jugador pide su descanso o se retira él mismo, y la
 * RLS solo deja escribir a la junta.
 *
 * NADA SE EXPORTA salvo las acciones: en un fichero "use server" todo lo exportado se
 * puede llamar desde el navegador. Toda acción acaba en `refrescar()` (tiempo real).
 */

import { createAdminClient } from "@/lib/supabase/admin";
import { sesionVerificada, type Sesion } from "@/lib/auth/sesion";
import { ELO_POR_DEFECTO } from "@/lib/club/elo";
import { PUNTOS_POR_DESCANSO } from "@/lib/club/clasificacion";
import { reglaDelTorneo, valoresDeDescansos } from "@/lib/club/situacion";
import { tpnsConTardio } from "@/lib/club/siembra";
import { avisosDeCambio, errorDeCambio } from "@/lib/club/cambio-manual";
import { leerTorneo, type TorneoInterno } from "./datos";
import { leerFuerzaParaSiembra } from "./siembra-bd";
import { MENSAJE_PARTIDA_ABIERTA, seAbrioUnaPartida } from "@/lib/vivo/partidas-de-mesas";
import { modalidadDeCadencia } from "@/lib/club/modalidad";
import { refrescar } from "./refrescar";

type Resultado = { error?: string; aviso?: string };
type Db = ReturnType<typeof createAdminClient>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_VALE = "Petición no válida.";
const HA_CAMBIADO = "Esto ha cambiado mientras tanto, mira otra vez.";
const NO_LEIDO = "No se ha podido leer el torneo. Prueba otra vez.";

/** Última ronda generada (0 si ninguna). */
const generadas = (t: TorneoInterno) => t.rondas.reduce((m, r) => Math.max(m, r.numero), 0);

/**
 * Lee el torneo con la clave de servicio y comprueba lo común: existe, se juega en la app,
 * es suizo y no ha terminado. Un fallo al leer NO es "no hay nada": se para.
 */
async function cargarSuizo(db: Db, tournamentId: string): Promise<TorneoInterno | { error: string }> {
  let torneo: TorneoInterno | null;
  try {
    torneo = await leerTorneo(db, tournamentId);
  } catch (e) {
    console.error("[torneo] ausencias: no se pudo leer", tournamentId, e);
    return { error: NO_LEIDO };
  }
  if (!torneo) return { error: "Ese torneo no existe." };
  if (torneo.organizadoEn !== "app") return { error: "Este torneo se lleva en ChessPairings." };
  // Por parejas (0062) no hay descansos, retiradas ni cambios a mano: quien falta pierde su
  // partida por incomparecencia.
  if (torneo.porParejas) {
    return { error: "En un torneo por parejas quien no venga pierde su partida por incomparecencia." };
  }
  if (torneo.sistema !== "suizo") {
    return { error: "En una liguilla el calendario es fijo: quien no venga pierde por incomparecencia." };
  }
  if (torneo.estado === "terminado") return { error: "El torneo ya ha terminado." };
  if (torneo.rondasTotales === null) return { error: "Elige primero cuántas rondas tendrá el suizo." };
  return torneo;
}

/**
 * De quién se trata y si quien pulsa puede: uno mismo (su ficha sale de la sesión) o la
 * junta para cualquiera.
 */
function objetivo(sesion: Sesion, ficha: unknown): { ficha: string; propio: boolean } | { error: string } {
  if (ficha !== undefined && ficha !== null && (typeof ficha !== "string" || !UUID.test(ficha))) {
    return { error: NO_VALE };
  }
  const elegida = (ficha as string | null | undefined) ?? sesion.playerId;
  if (!elegida) return { error: "Tu cuenta no tiene ficha del club." };
  const propio = elegida === sesion.playerId;
  if (!propio && !sesion.esJunta) return { error: "No autorizado" };
  return { ficha: elegida, propio };
}

/**
 * Dónde está `ficha` en la ronda `numero`: aún no hay ronda, sentado (en una mesa o con el
 * descanso del impar) o fuera de ella. null si no se ha podido saber.
 *
 * LA OTRA MITAD DE LA CARRERA CON "GENERAR RONDA" (fallo encontrado en la revisión).
 * `generarRonda` escribe la ronda y LUEGO vuelve a leer las ausencias; estas acciones
 * escriben la ausencia y LUEGO miran la ronda. Así uno de los dos ve siempre al otro. Y se
 * mira si está SENTADO, no solo si la ronda existe: una ronda generada después de escribir
 * ya le ha tenido en cuenta.
 */
async function sitioEnRonda(
  db: Db,
  tournamentId: string,
  numero: number,
  ficha: string
): Promise<"sin_ronda" | "sentado" | "fuera" | null> {
  const { data: ronda, error } = await db
    .from("club_rounds")
    .select("id, descansa_id")
    .eq("tournament_id", tournamentId)
    .eq("numero", numero)
    .maybeSingle();
  if (error) return null;
  if (!ronda) return "sin_ronda";
  if (ronda.descansa_id === ficha) return "sentado";
  const { count, error: errorMesa } = await db
    .from("club_pairings")
    .select("id", { count: "exact", head: true })
    .eq("round_id", ronda.id)
    .or(`blancas_id.eq.${ficha},negras_id.eq.${ficha}`);
  if (errorMesa || count === null) return null;
  return count > 0 ? "sentado" : "fuera";
}

const esRonda = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 99;

// ---------------------------------------------------------------------------
// Descansos pedidos ("no vengo a la ronda X")
// ---------------------------------------------------------------------------

/**
 * Pide un descanso para una ronda que aún no se ha emparejado. Vale ½ o 0 según la regla
 * del torneo (`valoresDeDescansos`); el aviso dice cuánto, para que nadie se lleve una
 * sorpresa en la clasificación.
 *
 * LA CARRERA CON "GENERAR RONDA": si la junta empareja esa ronda justo mientras se pide,
 * la ronda sale con lo que había al leer. Por eso, tras escribir, se mira si la ronda ya
 * existe y, si es así, el descanso se deshace (spec, "Riesgos aceptados").
 */
export async function pedirDescanso(tournamentId: string, ronda: number, ficha?: string): Promise<Resultado> {
  if (typeof tournamentId !== "string" || !UUID.test(tournamentId) || !esRonda(ronda)) return { error: NO_VALE };
  const sesion = await sesionVerificada();
  if (!sesion) return { error: "Tu sesión ha caducado. Vuelve a entrar." };
  const quien = objetivo(sesion, ficha);
  if ("error" in quien) return quien;

  const db = createAdminClient();
  const torneo = await cargarSuizo(db, tournamentId);
  if ("error" in torneo) return torneo;

  const inscrito = torneo.inscritos.find((i) => i.ficha === quien.ficha);
  if (!inscrito) return { error: quien.propio ? "No estás inscrito en este torneo." : "Ese jugador no está inscrito." };
  if (ronda <= generadas(torneo)) {
    return { error: `La ronda ${ronda} ya está emparejada. Si no puedes jugarla, habla con la junta.` };
  }
  if (ronda > torneo.rondasTotales!) return { error: `Este torneo es de ${torneo.rondasTotales} rondas.` };
  if (ronda < inscrito.entraEnRonda) return { error: `Entra en el torneo en la ronda ${inscrito.entraEnRonda}.` };
  if (inscrito.retiradoDesde !== null && ronda >= inscrito.retiradoDesde) {
    return { error: "Se ha retirado del torneo: ya no se le empareja." };
  }

  const { data: escritas, error } = await db
    .from("club_tournament_byes")
    .upsert(
      { tournament_id: tournamentId, player_id: quien.ficha, ronda, pedido_por: sesion.userId },
      { onConflict: "tournament_id,player_id,ronda", ignoreDuplicates: true }
    )
    .select("id");
  if (error) return { error: error.message };
  const nueva = (escritas ?? [])[0]?.id as string | undefined;

  // "fuera" = la ronda se generó después y ya le dejó fuera: el descanso vale.
  const sitio = await sitioEnRonda(db, tournamentId, ronda, quien.ficha);
  if (sitio === "sentado" || sitio === null) {
    if (nueva) await db.from("club_tournament_byes").delete().eq("id", nueva);
    await refrescar(tournamentId);
    return {
      error:
        sitio === null
          ? "No se ha podido comprobar la ronda y no se ha pedido el descanso. Prueba otra vez."
          : `La ronda ${ronda} se acaba de emparejar: el descanso ya no se puede pedir. Habla con la junta.`,
    };
  }

  // Lo que vale: con sus descansos de ahora, este incluido. El cupo se gasta en orden de
  // ronda, así que uno pedido ANTES de otro ya pedido puede dejar a aquel sin el medio
  // punto: se dice.
  const regla = reglaDelTorneo(torneo);
  const antes = torneo.descansosPedidos.filter((p) => p.ficha === quien.ficha).map((p) => p.ronda);
  const valoresAntes = valoresDeDescansos(antes, regla);
  const valoresAhora = valoresDeDescansos([...antes, ronda], regla);
  const vale = valoresAhora.get(ronda) ?? 0;
  const perdidos = antes.filter((r) => (valoresAntes.get(r) ?? 0) > (valoresAhora.get(r) ?? 0)).sort((a, b) => a - b);
  const ojo =
    perdidos.length > 0
      ? ` Ojo: ${perdidos.length === 1 ? `el de la ronda ${perdidos[0]} pasa` : `los de las rondas ${perdidos.join(", ")} pasan`} a valer 0.`
      : "";
  const porque =
    regla.rondasTotales !== null && ronda > regla.rondasTotales - regla.finalesSinBye
      ? "en las últimas rondas un descanso pedido no puntúa"
      : `cada jugador tiene ${regla.medioPunto} de medio punto y ya están gastados`;

  await refrescar(tournamentId);
  return {
    aviso:
      vale > 0
        ? `Descanso pedido para la ronda ${ronda}: vale medio punto.${ojo}`
        : `Descanso pedido para la ronda ${ronda}: vale 0 puntos (${porque}).`,
  };
}

/** Quita un descanso pedido, mientras esa ronda no se haya emparejado. */
export async function quitarDescanso(tournamentId: string, ronda: number, ficha?: string): Promise<Resultado> {
  if (typeof tournamentId !== "string" || !UUID.test(tournamentId) || !esRonda(ronda)) return { error: NO_VALE };
  const sesion = await sesionVerificada();
  if (!sesion) return { error: "Tu sesión ha caducado. Vuelve a entrar." };
  const quien = objetivo(sesion, ficha);
  if ("error" in quien) return quien;

  const db = createAdminClient();
  const torneo = await cargarSuizo(db, tournamentId);
  if ("error" in torneo) return torneo;
  if (ronda <= generadas(torneo)) {
    return { error: `La ronda ${ronda} ya está emparejada: el descanso ya no se puede quitar.` };
  }

  const { data: quitadas, error } = await db
    .from("club_tournament_byes")
    .delete()
    .eq("tournament_id", tournamentId)
    .eq("player_id", quien.ficha)
    .eq("ronda", ronda)
    .select("tournament_id, player_id, ronda, pedido_por, created_at");
  if (error) return { error: error.message };

  // Si la ronda se acaba de emparejar sin él (con el descanso aún puesto), el descanso
  // vuelve: si no, se quedaría sin mesa y sin descanso. "sentado" = la ronda se generó
  // después y ya cuenta con él.
  const sitio = await sitioEnRonda(db, tournamentId, ronda, quien.ficha);
  if (sitio === "fuera" || sitio === null) {
    if ((quitadas ?? []).length > 0) await db.from("club_tournament_byes").insert(quitadas ?? []);
    await refrescar(tournamentId);
    return {
      error:
        sitio === null
          ? "No se ha podido comprobar la ronda y el descanso sigue puesto. Prueba otra vez."
          : `La ronda ${ronda} se acaba de emparejar: el descanso ya no se puede quitar.`,
    };
  }
  await refrescar(tournamentId);
  return {};
}

// ---------------------------------------------------------------------------
// Retirada
// ---------------------------------------------------------------------------

/**
 * Se retira del torneo: desde la siguiente ronda sin emparejar ya no se le empareja (FIDE
 * C.04.2 3.2) y esas rondas cuentan como descansos de cero (C.07 16.1.1). Lo jugado
 * cuenta. Lo puede hacer el propio jugador o la junta; deshacerlo, solo la junta.
 *
 * Antes de empezar no hay retirada: es desapuntarse.
 */
export async function retirarJugador(tournamentId: string, ficha?: string): Promise<Resultado> {
  if (typeof tournamentId !== "string" || !UUID.test(tournamentId)) return { error: NO_VALE };
  const sesion = await sesionVerificada();
  if (!sesion) return { error: "Tu sesión ha caducado. Vuelve a entrar." };
  const quien = objetivo(sesion, ficha);
  if ("error" in quien) return quien;

  const db = createAdminClient();
  const torneo = await cargarSuizo(db, tournamentId);
  if ("error" in torneo) return torneo;
  if (torneo.estado === "inscripcion") {
    return { error: "El torneo aún no ha empezado: basta con desapuntarse." };
  }
  const inscrito = torneo.inscritos.find((i) => i.ficha === quien.ficha);
  if (!inscrito) return { error: quien.propio ? "No estás inscrito en este torneo." : "Ese jugador no está inscrito." };
  if (inscrito.retiradoDesde !== null) return { error: "Ya está retirado." };

  let desde = generadas(torneo) + 1;
  if (desde > torneo.rondasTotales!) {
    return { error: "Ya están emparejadas todas las rondas: no queda ninguna de la que retirarse." };
  }

  // Solo si sigue sin retirar: dos toques (o él y la junta a la vez) no se pisan.
  const { data: escrito, error } = await db
    .from("club_tournament_players")
    .update({ retirado_desde: desde })
    .eq("tournament_id", tournamentId)
    .eq("player_id", quien.ficha)
    .is("retirado_desde", null)
    .select("player_id");
  if (error) return { error: error.message };
  if ((escrito ?? []).length === 0) {
    await refrescar(tournamentId);
    return { error: HA_CAMBIADO };
  }

  // Si la ronda `desde` se acaba de emparejar con él dentro, esa partida sigue en pie: la
  // retirada empieza en la siguiente. (Un fallo al mirar se trata igual: mejor retirarle
  // una ronda tarde que dejar una mesa con alguien "retirado"; si no estaba sentado, esa
  // ronda vale 0 igual.)
  let aviso: string | undefined;
  const sitio = await sitioEnRonda(db, tournamentId, desde, quien.ficha);
  if (sitio === "sentado" || sitio === null) {
    const { error: errorCorrer } = await db
      .from("club_tournament_players")
      .update({ retirado_desde: desde + 1 })
      .eq("tournament_id", tournamentId)
      .eq("player_id", quien.ficha)
      .eq("retirado_desde", desde);
    if (errorCorrer) {
      await refrescar(tournamentId);
      return { error: `Retirada apuntada, pero la ronda ${desde} se acaba de emparejar. Avisa a la junta.` };
    }
    aviso = `La ronda ${desde} se acaba de emparejar: esa partida sigue en pie. Desde la siguiente ya no se le empareja.`;
    desde += 1;
  }

  // Sus descansos pedidos de después ya no pintan nada.
  await db
    .from("club_tournament_byes")
    .delete()
    .eq("tournament_id", tournamentId)
    .eq("player_id", quien.ficha)
    .gte("ronda", desde);

  await refrescar(tournamentId);
  return aviso ? { aviso } : {};
}

/** Deshace una retirada (solo la junta). Las rondas que ya se jugaron sin él siguen a 0. */
export async function deshacerRetirada(tournamentId: string, ficha: string): Promise<Resultado> {
  if (typeof tournamentId !== "string" || !UUID.test(tournamentId) || typeof ficha !== "string" || !UUID.test(ficha)) {
    return { error: NO_VALE };
  }
  const sesion = await sesionVerificada();
  if (!sesion?.esJunta) return { error: "No autorizado" };

  const db = createAdminClient();
  const torneo = await cargarSuizo(db, tournamentId);
  if ("error" in torneo) return torneo;

  const { error } = await db
    .from("club_tournament_players")
    .update({ retirado_desde: null })
    .eq("tournament_id", tournamentId)
    .eq("player_id", ficha);
  if (error) return { error: error.message };
  await refrescar(tournamentId);
  return {};
}

// ---------------------------------------------------------------------------
// Incorporación tardía
// ---------------------------------------------------------------------------

/**
 * Apunta a alguien con el torneo empezado (solo la junta). Entra en la siguiente ronda sin
 * emparejar; las anteriores no puntúan (C.04.2 2.4), salvo que la junta marque
 * `rondasPerdidasComoDescansos`: entonces cuentan como descansos pedidos y gastan su cupo
 * de medio punto.
 *
 * SU TPN (`tpnsConTardio`): hasta emparejar la ronda 4, por fuerza entre los demás (que se
 * corren uno); después, el último. Los TPN se corren de UNO EN UNO, de mayor a menor: el
 * unique (torneo, tpn) no es diferible, y así nunca chocan ni queda nadie a null (un null
 * haría que "Generar ronda" recalculara el orden de todos; con un hueco, espera).
 */
export async function incorporarTarde(
  tournamentId: string,
  ficha: string,
  rondasPerdidasComoDescansos: boolean
): Promise<Resultado> {
  if (
    typeof tournamentId !== "string" ||
    !UUID.test(tournamentId) ||
    typeof ficha !== "string" ||
    !UUID.test(ficha) ||
    typeof rondasPerdidasComoDescansos !== "boolean"
  ) {
    return { error: NO_VALE };
  }
  const sesion = await sesionVerificada();
  if (!sesion?.esJunta) return { error: "No autorizado" };

  const db = createAdminClient();
  const torneo = await cargarSuizo(db, tournamentId);
  if ("error" in torneo) return torneo;
  if (torneo.estado === "inscripcion") return { error: "El torneo aún no ha empezado: apúntalo en la lista normal." };
  if (torneo.inscritos.some((i) => i.ficha === ficha)) return { error: "Ya está inscrito." };
  if (torneo.inscritos.some((i) => i.tpn === null)) {
    return { error: "Este torneo no tiene el orden inicial guardado. Avisa al administrador." };
  }

  let desde = generadas(torneo) + 1;
  if (desde > torneo.rondasTotales!) return { error: "Ya están emparejadas todas las rondas." };

  const { data: jugador, error: errorJugador } = await db
    .from("players")
    .select("activo")
    .eq("id", ficha)
    .maybeSingle();
  if (errorJugador) return { error: errorJugador.message };
  if (!jugador) return { error: "Esa ficha no existe." };
  if (jugador.activo === false) return { error: "Ese socio está de baja." };

  const fuerzas = await leerFuerzaParaSiembra(
    db,
    [...torneo.inscritos.map((i) => i.ficha), ficha],
    modalidadDeCadencia(torneo.baseMin, torneo.incrementoS)
  );
  const porFicha = new Map(fuerzas.map((f) => [f.ficha, f]));
  const nuevo = porFicha.get(ficha);
  if (!nuevo || fuerzas.length !== torneo.inscritos.length + 1) {
    return { error: "No se ha podido leer la ficha de todos los inscritos. Prueba otra vez." };
  }
  const lista = tpnsConTardio(
    torneo.inscritos.map((i) => ({
      ficha: i.ficha,
      nombreOficial: porFicha.get(i.ficha)!.nombreOficial,
      eloSiembra: i.eloSiembra,
      tpn: i.tpn!,
    })),
    nuevo,
    generadas(torneo)
  );
  const suTpn = lista.find((l) => l.ficha === ficha)!.tpn;

  // Correr uno a los que van detrás, de mayor a menor, cada uno solo si sigue donde estaba.
  const aCorrer = torneo.inscritos.filter((i) => i.tpn! >= suTpn).sort((a, b) => b.tpn! - a.tpn!);
  const corridos: { ficha: string; tpn: number }[] = [];
  const deshacer = async () => {
    for (const c of [...corridos].reverse()) {
      await db
        .from("club_tournament_players")
        .update({ tpn: c.tpn })
        .eq("tournament_id", tournamentId)
        .eq("player_id", c.ficha);
    }
  };
  for (const i of aCorrer) {
    const { data, error } = await db
      .from("club_tournament_players")
      .update({ tpn: i.tpn! + 1 })
      .eq("tournament_id", tournamentId)
      .eq("player_id", i.ficha)
      .eq("tpn", i.tpn!)
      .select("player_id");
    if (error || (data ?? []).length === 0) {
      await deshacer();
      await refrescar(tournamentId);
      return { error: error?.message ?? HA_CAMBIADO };
    }
    corridos.push({ ficha: i.ficha, tpn: i.tpn! });
  }

  const { error: errorAlta } = await db.from("club_tournament_players").insert({
    tournament_id: tournamentId,
    player_id: ficha,
    elo_inicial: ELO_POR_DEFECTO,
    tpn: suTpn,
    elo_siembra: nuevo.elo === null ? null : Math.round(nuevo.elo),
    entra_en_ronda: desde,
  });
  if (errorAlta) {
    await deshacer();
    await refrescar(tournamentId);
    return { error: errorAlta.message };
  }

  // Si la ronda `desde` se acaba de emparejar sin él, entra en la siguiente. (Con un fallo
  // al mirar, también: si estaba sentado, su mesa manda igual en la clasificación.)
  const avisos: string[] = [];
  const sitio = await sitioEnRonda(db, tournamentId, desde, ficha);
  if (sitio === "fuera" || sitio === null) {
    await db
      .from("club_tournament_players")
      .update({ entra_en_ronda: desde + 1 })
      .eq("tournament_id", tournamentId)
      .eq("player_id", ficha);
    avisos.push(`La ronda ${desde} se acaba de emparejar: entra en la ${desde + 1}.`);
    desde += 1;
  } else {
    avisos.push(`Entra en la ronda ${desde}.`);
  }

  if (rondasPerdidasComoDescansos && desde > 1) {
    const filas = Array.from({ length: desde - 1 }, (_, k) => ({
      tournament_id: tournamentId,
      player_id: ficha,
      ronda: k + 1,
      pedido_por: sesion.userId,
    }));
    const { error: errorDescansos } = await db.from("club_tournament_byes").insert(filas);
    if (errorDescansos) {
      avisos.push("No se han podido apuntar sus rondas perdidas como descansos: cuentan a 0.");
    } else {
      const valores = valoresDeDescansos(
        filas.map((f) => f.ronda),
        reglaDelTorneo(torneo)
      );
      const puntos = [...valores.values()].reduce((a, b) => a + b, 0);
      avisos.push(
        `Sus ${desde - 1} rondas perdidas cuentan como descansos pedidos: ${String(puntos).replace(".", ",")} puntos.`
      );
    }
  }

  await refrescar(tournamentId);
  return { aviso: avisos.join(" ") };
}

// ---------------------------------------------------------------------------
// Cambiar un emparejamiento a mano
// ---------------------------------------------------------------------------

/**
 * La junta rehace las mesas de la ÚLTIMA ronda (y su descanso) antes de que se juegue:
 * sin resultados, sin propuestas y sin partidas abiertas en la app. Se guarda siempre que
 * estén los mismos jugadores (`errorDeCambio`); las revanchas y los colores rotos se
 * avisan (`avisosDeCambio`), no se impiden (C.04.2 4.4).
 *
 * BORRAR E INSERTAR, no actualizar fila a fila: el trigger de la 0015 no deja a nadie dos
 * veces en la misma ronda, y un intercambio pasa por ahí a mitad de camino. Sin
 * transacción: si el insert falla se reponen las mesas de antes; si eso también falla, la
 * ronda queda vacía y la pantalla ya dice que se borre y se genere otra vez (spec,
 * "Riesgos aceptados"). Las peticiones de jugar pendientes de esas mesas caen en cascada
 * (0059): se vuelven a pedir con la mesa nueva.
 */
export async function cambiarEmparejamiento(
  tournamentId: string,
  roundId: string,
  mesas: { blancas: string; negras: string }[],
  descansa: string | null
): Promise<Resultado> {
  const valido =
    typeof tournamentId === "string" &&
    UUID.test(tournamentId) &&
    typeof roundId === "string" &&
    UUID.test(roundId) &&
    Array.isArray(mesas) &&
    mesas.length <= 200 &&
    mesas.every(
      (m) =>
        m &&
        typeof m.blancas === "string" &&
        UUID.test(m.blancas) &&
        typeof m.negras === "string" &&
        UUID.test(m.negras)
    ) &&
    (descansa === null || (typeof descansa === "string" && UUID.test(descansa)));
  if (!valido) return { error: NO_VALE };
  const sesion = await sesionVerificada();
  if (!sesion?.esJunta) return { error: "No autorizado" };

  const db = createAdminClient();
  const torneo = await cargarSuizo(db, tournamentId);
  if ("error" in torneo) return torneo;
  const ronda = torneo.rondas.find((r) => r.id === roundId);
  if (!ronda) return { error: "Esa ronda no es de este torneo." };
  if (ronda.numero !== generadas(torneo)) return { error: "Solo se puede cambiar la última ronda." };
  if (ronda.emparejamientos.some((e) => e.resultado !== null)) {
    return { error: "Esta ronda ya tiene algún resultado: no se puede cambiar." };
  }
  if (ronda.pares.some((p) => p.resultadoPropuesto !== null)) {
    return { error: "Algún jugador de esta ronda ya ha apuntado su resultado: no se puede cambiar." };
  }

  const { data: viejas, error: errorViejas } = await db
    .from("club_pairings")
    .select("id, round_id, mesa, blancas_id, negras_id, game_id")
    .eq("round_id", roundId);
  if (errorViejas) return { error: errorViejas.message };
  const idsViejas = (viejas ?? []).map((v) => v.id as string);
  if (idsViejas.length > 0) {
    const { data: vivas, error: errorVivas } = await db
      .from("live_games")
      .select("id")
      .in("club_pairing_id", idsViejas);
    if (errorVivas) return { error: errorVivas.message };
    if ((vivas ?? []).length > 0) {
      return { error: "Alguna mesa de esta ronda ya se ha abierto en la app: no se puede cambiar." };
    }
  }

  const propuesta = { emparejamientos: mesas.map((m) => ({ blancas: m.blancas, negras: m.negras })), descansa };
  const motivo = errorDeCambio({ emparejamientos: ronda.emparejamientos, descansa: ronda.descansa }, propuesta);
  if (motivo) return { error: motivo };

  const nombres = new Map(torneo.inscritos.map((i) => [i.ficha, i.nombre]));
  const avisos = avisosDeCambio(
    torneo.rondas.filter((r) => r.numero < ronda.numero),
    torneo.inscritos.map((i) => ({ ...i, tpn: i.tpn ?? 0 })),
    propuesta,
    (f) => nombres.get(f) ?? "Un jugador",
    { pedidos: torneo.descansosPedidos, regla: reglaDelTorneo(torneo), puntosBye: PUNTOS_POR_DESCANSO }
  );

  // Solo las que siguen sin resultado ni propuesta: si entre medias alguien apuntó algo,
  // se reponen las borradas y no se cambia nada.
  // POR LOS IDS LEÍDOS, no por la ronda: si otro de la junta está cambiando la misma
  // ronda a la vez, borrar "todas las de la ronda" se llevaría sus mesas nuevas y la ronda
  // quedaría vacía (fallo encontrado en la revisión). Así, uno de los dos no borra lo
  // esperado y se para con "esto ha cambiado".
  if (idsViejas.length === 0) return { error: HA_CAMBIADO };
  const { data: borradas, error: errorBorrar } = await db
    .from("club_pairings")
    .delete()
    .in("id", idsViejas)
    .is("resultado", null)
    .is("resultado_propuesto", null)
    .select("id");
  // Una mesa abierta en la app entre la comprobación de arriba y este borrado: la base lo
  // para (0064) y no se borra ninguna.
  if (seAbrioUnaPartida(errorBorrar)) {
    await refrescar(tournamentId);
    return { error: MENSAJE_PARTIDA_ABIERTA.mesas };
  }
  const reponer = async () => {
    const quitadas = new Set((borradas ?? []).map((b) => b.id as string));
    const filas = (viejas ?? []).filter((v) => quitadas.has(v.id as string));
    if (filas.length === 0) return null;
    const { error } = await db.from("club_pairings").insert(filas);
    return error;
  };
  if (errorBorrar) return { error: errorBorrar.message };
  if ((borradas ?? []).length !== idsViejas.length) {
    await reponer();
    await refrescar(tournamentId);
    return { error: HA_CAMBIADO };
  }

  const { error: errorMesas } = await db.from("club_pairings").insert(
    propuesta.emparejamientos.map((e, i) => ({
      round_id: roundId,
      mesa: i + 1,
      blancas_id: e.blancas,
      negras_id: e.negras,
    }))
  );
  if (errorMesas) {
    const errorReponer = await reponer();
    await refrescar(tournamentId);
    return {
      error: errorReponer
        ? `No se ha podido guardar el cambio ni volver a lo de antes (${errorMesas.message}). Borra la ronda y genérala otra vez.`
        : `No se ha podido guardar el cambio; la ronda sigue como estaba (${errorMesas.message}).`,
    };
  }

  const { error: errorDescanso } = await db.from("club_rounds").update({ descansa_id: descansa }).eq("id", roundId);
  await refrescar(tournamentId);
  if (errorDescanso) return { error: `Mesas cambiadas, pero no el descanso: ${errorDescanso.message}` };
  return { aviso: avisos.length > 0 ? `Emparejamiento cambiado. Ojo: ${avisos.join(" ")}` : "Emparejamiento cambiado." };
}
