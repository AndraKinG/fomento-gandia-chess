import { PUNTOS_POR_DESCANSO, rondaCompleta } from "@/lib/club/clasificacion";
import {
  avisoDeSuizo,
  calendarioLiguilla,
  rondaLiguillaPorCalendario,
  rondasMaximasSuizo,
  repiteEnfrentamiento,
  siguienteRondaLiguilla,
  type Emparejamiento,
} from "@/lib/club/emparejar";
import { emparejarHolandes, type EntradaHolandes, type SalidaHolandes } from "@/lib/club/holandes";
import { derivarEstado } from "@/lib/club/holandes/estado";
import { juegaLaRonda, reglaDelTorneo } from "@/lib/club/situacion";
import {
  mapaDeParejas,
  ordenDeParejas,
  parejasListas,
  partidasDeEncuentros,
  rondaDeParejas,
} from "@/lib/club/parejas";
import type { ViolacionColor } from "@/lib/club/holandes/tipos";
import type { TorneoInterno } from "./datos";

/**
 * Qué ronda sale, o por qué no sale ninguna. Módulo PURO: sin base, sin red y sin azar.
 *
 * VIVE FUERA DE `actions.ts` A PROPÓSITO: en un fichero "use server" todo lo exportado se
 * puede llamar desde el navegador (lección de CLAUDE.md), y esto tiene que exportarse
 * para probarlo. La acción `generarRonda` lee el torneo, le pone el TPN y el sorteo de
 * color (pasos 4 y 5 del plan, que escriben en la base), llama aquí y solo guarda si de
 * aquí sale una ronda. Todo lo que sale de aquí con `error` deja la base como estaba.
 *
 * El torneo tiene que llegar con el TPN de todos y con `colorInicial`: si falta algo es
 * un fallo de quien llama, y se trata como cualquier otro fallo de cálculo.
 */

export type DecisionRonda =
  | { error: string }
  | { emparejamientos: Emparejamiento[]; descansa: string | null; aviso?: string };

export type Emparejador = (e: EntradaHolandes) => SalidaHolandes;

const FALLO = "No se ha podido calcular la ronda y no se ha guardado nada. Avisa al administrador.";
const SIN_EMPAREJAMIENTO =
  "No hay emparejamiento posible sin repetir rival: el torneo termina aquí. Ciérralo con «Cerrar el torneo».";
// El motor es determinista: repetir daría lo mismo, así que no se invita a reintentar.
const PRESUPUESTO =
  "El emparejamiento era demasiado largo de calcular y no se ha guardado nada. Cierra el torneo con «Cerrar el torneo» y avisa al administrador.";
const REVANCHA = "Este emparejamiento repetía una partida y no se ha guardado. Avisa al administrador.";
/** Una ronda guardada sin partidas: o se está guardando ahora mismo, o se quedó a medias. */
export const rondaVacia = (numero: number) =>
  `La ronda ${numero} no tiene partidas: o se está guardando ahora mismo (recarga en unos segundos) o se quedó a medias (bórrala con «Borrar ronda ${numero}» y genérala otra vez).`;

/**
 * Decide la ronda `numero` del torneo.
 *
 * `emparejar` existe solo para las pruebas (p. ej. un emparejador que devuelve una
 * revancha, para ver que la guarda la corta); en producción es el holandés.
 */
export function decidirRonda(
  torneo: TorneoInterno,
  numero: number,
  emparejar: Emparejador = emparejarHolandes
): DecisionRonda {
  const n = torneo.inscritos.length;

  // TODAS LAS RONDAS JUGADAS, COMPLETAS, no solo la última. El suizo saca puntos y colores
  // de todo lo jugado (`derivarEstado`): un resultado borrado en una ronda vieja haría
  // emparejar con una clasificación falsa, sin que nadie lo notara.
  //
  // UNA RONDA SIN PARTIDAS NO ESTÁ COMPLETA (fallo del 2026-12-06): `rondaCompleta` es
  // `every`, que con la lista vacía da true. La ronda y sus partidas se guardan en dos
  // pasos; si otro "Generar ronda" leía justo entre los dos, veía la ronda nueva vacía,
  // la daba por jugada y sacaba la siguiente con los mismos cruces (revanchas). Con dos
  // inscritos como mínimo, una ronda de verdad siempre tiene al menos una mesa.
  const vacia = torneo.rondas.find((r) => r.emparejamientos.length === 0);
  if (vacia) return { error: rondaVacia(vacia.numero) };
  const incompleta = [...torneo.rondas].sort((a, b) => a.numero - b.numero).find((r) => !rondaCompleta(r));
  if (incompleta) {
    return {
      error: `Falta el resultado de alguna partida de la ronda ${incompleta.numero}: apúntalo antes de generar la siguiente.`,
    };
  }

  if (torneo.sistema === "suizo") {
    // FIDE C.04.1 art. 1: las rondas de un suizo se declaran antes de empezar.
    if (torneo.rondasTotales === null) {
      return { error: "Elige cuántas rondas tendrá el suizo antes de empezar." };
    }
    // El tope solo se impone al EMPEZAR. Un torneo viejo ya en curso por encima del tope
    // no se recorta: sigue, y si una ronda no tiene emparejamiento lo dice el motor.
    if (numero === 1 && torneo.rondasTotales > rondasMaximasSuizo(n)) {
      return { error: avisoDeSuizo(n, torneo.rondasTotales) ?? FALLO };
    }
    if (numero > torneo.rondasTotales) {
      return { error: `Este suizo es de ${torneo.rondasTotales} rondas.` };
    }
  } else if (numero > calendarioLiguilla(torneo.inscritos.map((i) => i.ficha)).length) {
    return { error: "La liguilla ya tiene todas sus rondas." };
  }

  const inscritos: Inscrito[] = [];
  for (const i of torneo.inscritos) {
    if (i.tpn === null) return { error: FALLO };
    inscritos.push({
      ficha: i.ficha,
      tpn: i.tpn,
      nombre: i.nombre,
      entraEnRonda: i.entraEnRonda,
      retiradoDesde: i.retiradoDesde,
    });
  }

  // SOLO SE EMPAREJA A LOS ACTIVOS DE ESTA RONDA (migración 0060): ya han entrado, no se
  // han retirado y no han pedido descanso para ella (FIDE C.04.2 3.2 y 3.3). En una
  // liguilla el calendario es fijo: entran todos, y quien no venga pierde por
  // incomparecencia.
  const activos =
    torneo.sistema === "suizo"
      ? inscritos.filter((i) => juegaLaRonda(i, numero, torneo.descansosPedidos))
      : inscritos;
  if (activos.length < 2) {
    return { error: `En la ronda ${numero} juegan menos de dos jugadores: no hay ronda que generar.` };
  }

  let ronda: { emparejamientos: Emparejamiento[]; descansa: string | null; aviso?: string } | { error: string };
  // CUALQUIER EXCEPCIÓN ES "NO SE GUARDA NADA": el motor lanza si se rompe un invariante
  // suyo, y una ronda calculada a medias no puede llegar a la base.
  try {
    ronda =
      torneo.sistema === "suizo"
        ? rondaSuiza(torneo, numero, inscritos, activos, emparejar)
        : rondaLiguilla(torneo, inscritos);
  } catch (e) {
    console.error("[torneo] decidirRonda", torneo.id, numero, e);
    return { error: FALLO };
  }
  if ("error" in ronda) return ronda;

  // RED DE SEGURIDAD, venga la ronda de donde venga: cada ACTIVO exactamente una vez (en
  // una mesa o descansando) y nadie más. Si no, se guardaría una ronda a medias, o con
  // alguien que pidió descanso o se retiró sentado en una mesa.
  const vistos = ronda.emparejamientos.flatMap((e) => [e.blancas, e.negras]);
  if (ronda.descansa !== null) vistos.push(ronda.descansa);
  const fichas = new Set(activos.map((i) => i.ficha));
  if (vistos.length !== fichas.size || new Set(vistos).size !== vistos.length || vistos.some((f) => !fichas.has(f))) {
    console.error("[torneo] decidirRonda: ronda incompleta o con fichas de fuera", torneo.id, numero);
    return { error: FALLO };
  }

  // NUNCA UNA REVANCHA (spec, "Guarda en los dos sistemas"): aparte del motor, para que
  // no pueda entrar por ningún camino.
  if (repiteEnfrentamiento(torneo.rondas, ronda.emparejamientos)) return { error: REVANCHA };

  return ronda;
}

type Inscrito = {
  ficha: string;
  tpn: number;
  nombre: string;
  entraEnRonda: number;
  retiradoDesde: number | null;
};

function rondaSuiza(
  torneo: TorneoInterno,
  numero: number,
  inscritos: Inscrito[],
  activos: Inscrito[],
  emparejar: Emparejador
): DecisionRonda {
  if (torneo.colorInicial === null || torneo.rondasTotales === null) return { error: FALLO };

  // El estado sale de TODOS (los puntos de quien pidió descanso cuentan para su grupo
  // cuando vuelva), pero al motor solo van los activos de esta ronda.
  const enJuego = new Set(activos.map((i) => i.ficha));
  const estado = derivarEstado(torneo.rondas, inscritos, PUNTOS_POR_DESCANSO, {
    pedidos: torneo.descansosPedidos,
    regla: reglaDelTorneo(torneo),
  }).filter((j) => enJuego.has(j.ficha));

  const salida = emparejar({
    jugadores: estado,
    ronda: numero,
    rondasTotales: torneo.rondasTotales,
    colorInicial: torneo.colorInicial,
    puntosBye: PUNTOS_POR_DESCANSO,
  });
  if (!salida.ok) {
    return { error: salida.motivo === "presupuesto" ? PRESUPUESTO : SIN_EMPAREJAMIENTO };
  }

  const nombres = new Map(inscritos.map((i) => [i.ficha, i.nombre]));
  const frases: string[] = [];
  // SOLO SI SE RELAJÓ C3. Sin relajar, `violacionesColor` puede traer cruces de
  // topscorers en la última ronda, que la FIDE permite (C.04.3 art. 1.8): ahí no se rompió
  // nada y decir "era eso o repetir rival" sería falso.
  if (salida.relajoC3) {
    for (const v of salida.violacionesColor) frases.push(fraseDeColor(v, nombres.get(v.ficha) ?? "Un jugador"));
  }
  // La ronda cumple C1–C4, pero no está demostrado que sea la del reglamento: vale, y se dice.
  if (salida.aproximado) {
    frases.push(
      "Es un emparejamiento válido y sin revanchas, pero el cálculo completo era demasiado largo y puede no ser exactamente el del reglamento."
    );
  }

  return {
    // Ya vienen en orden de mesa (C.04.2 3.6): la mesa es el índice + 1.
    emparejamientos: salida.pares.map((p) => ({ blancas: p.blancas, negras: p.negras })),
    descansa: salida.descansa,
    ...(frases.length > 0 ? { aviso: `Ronda ${numero} generada. ${frases.join(" ")}` } : {}),
  };
}

function fraseDeColor(v: ViolacionColor, nombre: string): string {
  return v.motivo === "tercera_seguida"
    ? `${nombre} lleva ${v.color} por tercera vez seguida: era eso o repetir rival.`
    : `${nombre} lleva tres ${v.color} más que del otro color: era eso o repetir rival.`;
}

/**
 * La liguilla, SIEMPRE EN ORDEN DE TPN: el método del círculo reparte los cruces según
 * el orden de la lista, y con otro orden saldría otro calendario (el fallo de las
 * liguillas antiguas, que lo recalculaban con un orden que Postgres no garantiza). Si lo
 * jugado no sale del calendario (liguillas viejas), se completa sin repetir.
 */
function rondaLiguilla(
  torneo: TorneoInterno,
  inscritos: { ficha: string; tpn: number }[]
): DecisionRonda {
  const porTpn = [...inscritos].sort((a, b) => a.tpn - b.tpn).map((i) => i.ficha);
  const ronda =
    rondaLiguillaPorCalendario(porTpn, torneo.rondas) ?? siguienteRondaLiguilla(porTpn, torneo.rondas);
  if (!ronda) return { error: SIN_EMPAREJAMIENTO };
  return { emparejamientos: ronda.emparejamientos, descansa: ronda.descansa };
}

/**
 * La ronda `numero` de un torneo POR PAREJAS (0062). Se le presenta al mismo `decidirRonda`
 * un torneo en el que cada pareja es un "jugador" y cada encuentro una "partida"
 * (`rondaDeParejas`), y lo que sale se convierte en partidas, dos por encuentro
 * (`partidasDeEncuentros`). Así el suizo oficial y la liguilla, con todas sus guardas
 * (nunca revancha, rondas completas, ronda sin partidas), valen igual para parejas.
 *
 * Las parejas tienen que estar completas (`parejasListas`) y los jugadores con su TPN: el
 * orden de las parejas sale de ellos (`ordenDeParejas`). Una pareja que descansa no se
 * guarda en ningún sitio: es la que no juega.
 */
/** "Con 4 jugadores caben…" → "Con 4 parejas caben…" (y "dos jugadores" → "dos parejas"). */
export function deJugadoresAParejas(texto: string): string {
  return texto.replace(/\bjugadores\b/g, "parejas").replace(/\bjugador\b/g, "pareja");
}

export function decidirRondaParejas(
  torneo: TorneoInterno,
  numero: number,
  emparejar: Emparejador = emparejarHolandes
): DecisionRonda {
  const listas = parejasListas(
    torneo.parejas,
    torneo.inscritos.map((i) => ({ ficha: i.ficha, nombre: i.nombre, pareja: i.pareja, tablero: i.tablero }))
  );
  if ("error" in listas) return listas;

  const tpnDe = new Map<string, number>();
  for (const i of torneo.inscritos) {
    if (i.tpn === null) return { error: FALLO };
    tpnDe.set(i.ficha, i.tpn);
  }
  const orden = ordenDeParejas(listas.parejas, tpnDe);
  const parejaDe = mapaDeParejas(listas.parejas);
  const ids = listas.parejas.map((p) => p.id);

  const comoParejas: TorneoInterno = {
    ...torneo,
    // Sin ausencias por parejas: quien falta pierde su partida por incomparecencia.
    descansosPedidos: [],
    inscritos: listas.parejas.map((p) => ({
      ficha: p.id,
      nombre: p.nombre,
      eloInicial: 0,
      tpn: orden.get(p.id) ?? null,
      eloSiembra: null,
      entraEnRonda: 1,
      retiradoDesde: null,
      pareja: null,
      tablero: null,
    })),
    rondas: torneo.rondas.map((r) => rondaDeParejas(r, parejaDe, ids)),
  };

  const decision = decidirRonda(comoParejas, numero, emparejar);
  // Los textos de `decidirRonda` hablan de jugadores; aquí los "jugadores" son parejas.
  if ("error" in decision) return { error: deJugadoresAParejas(decision.error) };

  let partidas: { blancas: string; negras: string }[];
  try {
    partidas = partidasDeEncuentros(decision.emparejamientos, new Map(listas.parejas.map((p) => [p.id, p])));
  } catch (e) {
    console.error("[torneo] decidirRondaParejas", torneo.id, numero, e);
    return { error: FALLO };
  }
  const descansa = decision.descansa
    ? ` Descansa la pareja «${listas.parejas.find((p) => p.id === decision.descansa)?.nombre ?? "?"}».`
    : "";
  return {
    emparejamientos: partidas,
    // El descanso es de la PAREJA: ninguno de sus dos se sienta, y ninguna ficha "descansa".
    descansa: null,
    ...(decision.aviso || descansa
      ? { aviso: `${decision.aviso ?? `Ronda ${numero} generada.`}${descansa}` }
      : {}),
  };
}
