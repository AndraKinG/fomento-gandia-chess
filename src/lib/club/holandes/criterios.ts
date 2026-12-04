/**
 * Criterios de calidad del holandés (FIDE C.04.3, vigente desde 1-feb-2026,
 * Art. 2.1.3 y 2.3–2.4), uno por función y con su número, para poder
 * revisarlos contra el reglamento uno a uno. Módulo puro.
 *
 * Hay dos clases de criterios, y el motor (grupo.ts) se apoya en la
 * diferencia:
 *  - los que dependen de UNA pareja (C3, C10–C13, C15, C17, C18–C21): se
 *    suman pareja a pareja, lo que permite optimizar con un problema de
 *    asignación;
 *  - los que dependen de QUIÉN BAJA (C5–C9, C14, C16): se calculan sobre el
 *    conjunto de descendentes.
 */

import { preferencia } from "./colores";
import { esTopscorer } from "./legalidad";
import type { Color, EntradaHolandes, Flotante, JugadorHolandes, Par } from "./tipos";

/** Art. 1.6: blancas menos negras, solo partidas jugadas. */
function diferenciaColor(colores: Color[]): number {
  let d = 0;
  for (const c of colores) d += c === "blancas" ? 1 : -1;
  return d;
}

function colorEn(par: Par, j: JugadorHolandes): Color {
  return par.blancas === j.ficha ? "blancas" : "negras";
}

/**
 * Flotante que recibió hace `atras` rondas (1 = la ronda anterior). El
 * índice de `flotantes` es ronda − 1 (estado.ts); si no hay dato, null.
 */
export function flotanteDe(j: JugadorHolandes, atras: number, e: EntradaHolandes): Flotante {
  return j.flotantes[e.ronda - 1 - atras] ?? null;
}

// ─── Criterio absoluto que se puede relajar ────────────────────────────────

/**
 * C3 (Art. 2.1.3): dos no topscorers con la misma preferencia ABSOLUTA no se
 * cruzan. Cuando la ronda solo sale relajándolo, cada cruce así cuenta como
 * una violación y se minimizan (va lo primero del vector de calidad).
 */
export function c3MismaPreferenciaAbsoluta(
  a: JugadorHolandes,
  b: JugadorHolandes,
  e: EntradaHolandes
): number {
  const pa = preferencia(a);
  const pb = preferencia(b);
  const choque = pa.fuerza === "absoluta" && pb.fuerza === "absoluta" && pa.color === pb.color;
  return choque && !esTopscorer(a, e) && !esTopscorer(b, e) ? 1 : 0;
}

// ─── Criterios del descanso y de los descendentes ──────────────────────────

/**
 * C5 (Art. 2.3.1): minimizar los puntos de quien recibe el descanso. Solo
 * se sabe quién es en el ÚLTIMO grupo, donde baja como mucho uno (1.9.1);
 * en los demás grupos vale 0. Lo que obliga a los grupos de arriba es el tope
 * que fija `puntosDelDescanso` (legalidad.ts) antes de emparejar: su C4 solo
 * acepta descendentes que dejan el descanso a esa puntuación.
 */
export function c5PuntosDelBye(bajan: JugadorHolandes[], esUltimo: boolean): number {
  return esUltimo && bajan.length === 1 ? bajan[0].puntos : 0;
}

/** C6 (Art. 2.4.1): minimizar el número de descendentes (= maximizar parejas). */
export function c6Descendentes(bajan: JugadorHolandes[]): number {
  return bajan.length;
}

/**
 * C7 (Art. 2.4.2): minimizar los puntos de los descendentes "tomados en orden
 * descendente": se comparan de mayor a menor, uno a uno. Se rellena con
 * ceros hasta `ancho` para que el vector tenga siempre la misma forma; como
 * C6 va antes, solo se comparan listas del mismo largo y el relleno no decide.
 */
export function c7PuntosDeLosDescendentes(bajan: JugadorHolandes[], ancho: number): number[] {
  const p = bajan.map((j) => j.puntos).sort((x, y) => y - x);
  while (p.length < ancho) p.push(0);
  return p;
}

/**
 * C9 (Art. 2.4.4): minimizar las partidas no jugadas de quien descansa. Su
 * nota lo limita a los grupos que bajan exactamente a uno que acabará con el
 * descanso; eso solo se sabe en el último grupo, y fuera de él vale 0 (como
 * C5, cuyo efecto un grupo antes sí recoge C8, que mira hasta C7; C9 queda
 * fuera de ese alcance, y hoy vale 0 igualmente). Rondas no jugadas = rondas
 * ya disputadas menos partidas con color. Hoy siempre 0 para quien puede
 * descansar (no hay incomparecencias y quien ya descansó no puede, C2), pero
 * se calcula igualmente.
 */
export function c9PartidasNoJugadasDelBye(
  bajan: JugadorHolandes[],
  esUltimo: boolean,
  e: EntradaHolandes
): number {
  if (!esUltimo || bajan.length !== 1) return 0;
  return Math.max(0, e.ronda - 1 - bajan[0].colores.length);
}

/**
 * C14 (Art. 2.4.9): minimizar los descendentes RESIDENTES que ya recibieron
 * un flotante hacia abajo la ronda anterior. Los MDP que vuelven a bajar
 * (Limbo) no son residentes y no cuentan. Quien descansa en el último grupo
 * sí cuenta: el descanso es un flotante hacia abajo (1.4.3).
 */
export function c14ResidentesQueBajanYBajaronLaAnterior(
  residentesQueBajan: JugadorHolandes[],
  e: EntradaHolandes
): number {
  return residentesQueBajan.filter((j) => flotanteDe(j, 1, e) === "abajo").length;
}

/** C16 (Art. 2.4.11): como C14, con el flotante de hace dos rondas. */
export function c16ResidentesQueBajanYBajaronHaceDos(
  residentesQueBajan: JugadorHolandes[],
  e: EntradaHolandes
): number {
  return residentesQueBajan.filter((j) => flotanteDe(j, 2, e) === "abajo").length;
}

// ─── Criterios de una pareja ───────────────────────────────────────────────

/**
 * C10 (Art. 2.4.5): minimizar los topscorers O RIVALES DE TOPSCORERS que
 * acaban con una diferencia de color mayor que +2 o menor que −2. Si uno de
 * los dos es topscorer cuentan los dos jugadores de la pareja.
 */
export function c10DiferenciaMayorQueDos(
  a: JugadorHolandes,
  b: JugadorHolandes,
  par: Par,
  e: EntradaHolandes
): number {
  if (!esTopscorer(a, e) && !esTopscorer(b, e)) return 0;
  let n = 0;
  for (const j of [a, b]) {
    const d = diferenciaColor(j.colores) + (colorEn(par, j) === "blancas" ? 1 : -1);
    if (d > 2 || d < -2) n++;
  }
  return n;
}

/** C11 (Art. 2.4.6): como C10, con el mismo color tres veces seguidas. */
export function c11TresVecesSeguidas(
  a: JugadorHolandes,
  b: JugadorHolandes,
  par: Par,
  e: EntradaHolandes
): number {
  if (!esTopscorer(a, e) && !esTopscorer(b, e)) return 0;
  let n = 0;
  for (const j of [a, b]) {
    const c = j.colores;
    const color = colorEn(par, j);
    if (c.length >= 2 && c[c.length - 1] === color && c[c.length - 2] === color) n++;
  }
  return n;
}

/**
 * C12 (Art. 2.4.7): minimizar los JUGADORES (no las parejas) que no reciben
 * su preferencia de color, sea absoluta, fuerte o suave. Quien no tiene
 * preferencia no cuenta.
 */
export function c12NoRecibenPreferencia(a: JugadorHolandes, b: JugadorHolandes, par: Par): number {
  let n = 0;
  for (const j of [a, b]) {
    const p = preferencia(j);
    if (p.color !== null && colorEn(par, j) !== p.color) n++;
  }
  return n;
}

/**
 * C13 (Art. 2.4.8): minimizar los jugadores que no reciben su preferencia
 * FUERTE. Se lee al pie de la letra: solo la fuerte del 1.7.2 (diferencia de
 * ±1), no la absoluta, que es otra categoría del 1.7. Una absoluta que no se
 * concede ya la recogen C10/C11 (topscorers) o es una violación de C3.
 */
export function c13NoRecibenPreferenciaFuerte(a: JugadorHolandes, b: JugadorHolandes, par: Par): number {
  let n = 0;
  for (const j of [a, b]) {
    const p = preferencia(j);
    if (p.fuerza === "fuerte" && colorEn(par, j) !== p.color) n++;
  }
  return n;
}

/**
 * C15 (Art. 2.4.10): minimizar los rivales de MDP (residentes emparejados
 * con un MDP, que así flotan hacia arriba) que ya subieron la ronda anterior.
 */
export function c15RivalDeMdpQueSubioLaAnterior(rival: JugadorHolandes, e: EntradaHolandes): number {
  return flotanteDe(rival, 1, e) === "arriba" ? 1 : 0;
}

/** C17 (Art. 2.4.12): como C15, con el flotante de hace dos rondas. */
export function c17RivalDeMdpQueSubioHaceDos(rival: JugadorHolandes, e: EntradaHolandes): number {
  return flotanteDe(rival, 2, e) === "arriba" ? 1 : 0;
}

/*
 * C18–C21 (Art. 2.4.13–2.4.16): minimizar las "diferencias de puntos (en
 * orden descendente)" de ciertos MDP o rivales de MDP. El texto no define la
 * diferencia; se toma la de la pareja, puntos del MDP menos puntos de su
 * rival (siempre > 0: un MDP viene de un grupo con más puntos). Cada función
 * devuelve esa diferencia si la pareja cuenta para el criterio, o null.
 */

/** C18: MDP que ya bajó la ronda anterior. */
export function c18DiferenciaMdpQueBajoLaAnterior(
  mdp: JugadorHolandes,
  rival: JugadorHolandes,
  e: EntradaHolandes
): number | null {
  return flotanteDe(mdp, 1, e) === "abajo" ? mdp.puntos - rival.puntos : null;
}

/** C19: rival de MDP que ya subió la ronda anterior. */
export function c19DiferenciaRivalQueSubioLaAnterior(
  mdp: JugadorHolandes,
  rival: JugadorHolandes,
  e: EntradaHolandes
): number | null {
  return flotanteDe(rival, 1, e) === "arriba" ? mdp.puntos - rival.puntos : null;
}

/** C20: MDP que bajó hace dos rondas. */
export function c20DiferenciaMdpQueBajoHaceDos(
  mdp: JugadorHolandes,
  rival: JugadorHolandes,
  e: EntradaHolandes
): number | null {
  return flotanteDe(mdp, 2, e) === "abajo" ? mdp.puntos - rival.puntos : null;
}

/** C21: rival de MDP que subió hace dos rondas. */
export function c21DiferenciaRivalQueSubioHaceDos(
  mdp: JugadorHolandes,
  rival: JugadorHolandes,
  e: EntradaHolandes
): number | null {
  return flotanteDe(rival, 2, e) === "arriba" ? mdp.puntos - rival.puntos : null;
}
