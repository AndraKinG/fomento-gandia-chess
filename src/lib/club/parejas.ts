/**
 * Torneos del club POR PAREJAS (migración 0062). Módulo PURO: sin base, sin red y sin azar.
 * Spec: docs/superpowers/specs/2026-12-06-torneo-por-parejas-design.md
 *
 * Reglas del propietario (2026-12-06):
 * - Suizo o liguilla entre parejas (se elige al crear, como los individuales).
 * - Gana el encuentro la pareja que suma más puntos en sus dos partidas: 2 puntos de
 *   encuentro por ganar, 1 por empatar. Los puntos de las partidas desempatan.
 * - Cada jugador juega siempre en su tablero (1 o 2), fijado al formar la pareja.
 * - Sin suplentes: si falta uno, su partida se pierde por incomparecencia.
 *
 * LA IDEA: se guardan las PARTIDAS de siempre (una por tablero) y los ENCUENTROS se deducen
 * de quién juega con quién. Para emparejar, el torneo se le presenta al motor como uno
 * individual en el que cada "jugador" es una pareja y cada "partida" es un encuentro
 * (`rondaDeParejas`). Así el suizo oficial (holandés) y la liguilla sirven sin tocarlos, y
 * resultados, partidas en la app, incomparecencias y propuestas siguen igual.
 *
 * Colores (los de cualquier torneo por equipos): la pareja que lleva blancas en el
 * encuentro las lleva en el tablero 1 y negras en el 2.
 */

import { PUNTOS_POR_DESCANSO, type EmparejamientoJugado, type Resultado, type RondaJugada } from "./clasificacion";
import type { Emparejamiento } from "./emparejar";

export type Tablero = 1 | 2;

/** Una pareja con sus dos jugadores (fichas). */
export type ParejaCompleta = { id: string; nombre: string; tablero1: string; tablero2: string };

export type InscritoDePareja = { ficha: string; nombre: string; pareja: string | null; tablero: Tablero | null };

/** Puntos de encuentro: ganar, empatar. El descanso vale como el individual (1 → ganar el encuentro: 2 y 2). */
export const PUNTOS_GANAR_ENCUENTRO = 2;
export const PUNTOS_EMPATAR_ENCUENTRO = 1;
/** Una pareja que descansa: lo mismo que un descanso individual, en las dos escalas. */
export const PUNTOS_ENCUENTRO_DESCANSO = PUNTOS_POR_DESCANSO * PUNTOS_GANAR_ENCUENTRO;
export const PUNTOS_PARTIDAS_DESCANSO = PUNTOS_POR_DESCANSO * 2;

// ---------------------------------------------------------------------------
// Formar las parejas
// ---------------------------------------------------------------------------

/**
 * Las parejas listas para jugar, o por qué no lo están. Antes de la ronda 1 la lista tiene
 * que cuadrar entera: cada inscrito en una pareja y cada pareja con sus dos tableros.
 */
export function parejasListas(
  parejas: { id: string; nombre: string }[],
  inscritos: InscritoDePareja[]
): { parejas: ParejaCompleta[] } | { error: string } {
  const suelto = inscritos.find((i) => i.pareja === null || i.tablero === null);
  if (suelto) return { error: `${suelto.nombre} está inscrito sin pareja: ponle pareja o quítalo.` };

  const completas: ParejaCompleta[] = [];
  for (const p of parejas) {
    const suyos = inscritos.filter((i) => i.pareja === p.id);
    const t1 = suyos.filter((i) => i.tablero === 1);
    const t2 = suyos.filter((i) => i.tablero === 2);
    if (t1.length !== 1 || t2.length !== 1 || suyos.length !== 2) {
      return { error: `La pareja «${p.nombre}» no está completa: necesita un jugador en el tablero 1 y otro en el 2.` };
    }
    completas.push({ id: p.id, nombre: p.nombre, tablero1: t1[0].ficha, tablero2: t2[0].ficha });
  }
  const sinPareja = inscritos.find((i) => !parejas.some((p) => p.id === i.pareja));
  if (sinPareja) return { error: `${sinPareja.nombre} está en una pareja que ya no existe.` };
  if (completas.length < 2) return { error: "Hacen falta al menos dos parejas." };
  return { parejas: completas };
}

/**
 * El orden inicial de las parejas (su TPN, del 1 en adelante). Sale de los TPN de sus
 * jugadores, que la app ya calcula y congela en la ronda 1 con la fuerza de cada uno:
 * menor suma = pareja más fuerte; si empatan, la que tiene al mejor jugador; y si no, por
 * nombre. Así no hace falta guardar nada más y siempre sale igual.
 */
export function ordenDeParejas(parejas: ParejaCompleta[], tpnDe: ReadonlyMap<string, number>): Map<string, number> {
  const clave = (p: ParejaCompleta) => {
    const a = tpnDe.get(p.tablero1) ?? Number.MAX_SAFE_INTEGER;
    const b = tpnDe.get(p.tablero2) ?? Number.MAX_SAFE_INTEGER;
    return { suma: a + b, mejor: Math.min(a, b) };
  };
  const ordenadas = [...parejas].sort((x, y) => {
    const a = clave(x);
    const b = clave(y);
    return a.suma - b.suma || a.mejor - b.mejor || x.nombre.localeCompare(y.nombre, "es");
  });
  return new Map(ordenadas.map((p, i) => [p.id, i + 1]));
}

// ---------------------------------------------------------------------------
// De partidas a encuentros, y al revés
// ---------------------------------------------------------------------------

export type Encuentro = {
  /** La pareja con blancas en el tablero 1. */
  blancas: string;
  negras: string;
  /** Puntos de partidas de cada pareja, o null si falta algún resultado. */
  puntos: { blancas: number; negras: number } | null;
  /** Las dos partidas no se jugaron por incomparecencia de nadie de ninguna pareja. */
  nadieVino: boolean;
  /**
   * Qué pareja no vino ENTERA (ninguno de sus dos jugadores se presentó), como las
   * incomparecencias del individual (0060): "ambas" = ninguna de las dos. null = el
   * encuentro se jugó (aunque faltara uno) o aún no tiene resultado. Para el emparejador,
   * un encuentro así NO es un encuentro: ni rival, ni color.
   */
  noVino: "blancas" | "negras" | "ambas" | null;
};

/** Puntos de cada lado en una partida, con las incomparecencias (0060). */
function puntosDePartida(e: EmparejamientoJugado): { blancas: number; negras: number } | null {
  if (e.resultado === null) return null;
  if (e.incomparecencia === "ambas") return { blancas: 0, negras: 0 };
  const b = e.resultado === "1" ? 1 : e.resultado === "0.5" ? 0.5 : 0;
  return { blancas: b, negras: 1 - b };
}

/** De cada ficha, su pareja y su tablero. */
export type ParejaDe = ReadonlyMap<string, { pareja: string; tablero: Tablero }>;

export function mapaDeParejas(parejas: readonly ParejaCompleta[]): Map<string, { pareja: string; tablero: Tablero }> {
  const m = new Map<string, { pareja: string; tablero: Tablero }>();
  for (const p of parejas) {
    m.set(p.tablero1, { pareja: p.id, tablero: 1 });
    m.set(p.tablero2, { pareja: p.id, tablero: 2 });
  }
  return m;
}

/**
 * Los encuentros de una ronda, deducidos de sus partidas, y la pareja que descansa (la
 * única que no juega, si las parejas son impares).
 */
export function encuentrosDeRonda(
  ronda: Pick<RondaJugada, "emparejamientos">,
  parejaDe: ParejaDe,
  parejas: readonly string[]
): { encuentros: Encuentro[]; descansa: string | null } {
  const porCruce = new Map<string, { a: string; b: string; puntos: Map<string, number>; faltas: Map<string, number>; completo: boolean; partidas: number; blancasT1: string | null }>();
  for (const e of ronda.emparejamientos) {
    const pb = parejaDe.get(e.blancas)?.pareja;
    const pn = parejaDe.get(e.negras)?.pareja;
    if (!pb || !pn || pb === pn) continue;
    const [a, b] = pb < pn ? [pb, pn] : [pn, pb];
    const clave = `${a}|${b}`;
    const cruce =
      porCruce.get(clave) ??
      { a, b, puntos: new Map([[a, 0], [b, 0]]), faltas: new Map([[a, 0], [b, 0]]), completo: true, partidas: 0, blancasT1: null };
    porCruce.set(clave, cruce);
    cruce.partidas++;
    const p = puntosDePartida(e);
    if (p === null) cruce.completo = false;
    else {
      cruce.puntos.set(pb, (cruce.puntos.get(pb) ?? 0) + p.blancas);
      cruce.puntos.set(pn, (cruce.puntos.get(pn) ?? 0) + p.negras);
    }
    // Quién no se presentó a esta partida, por pareja.
    if (e.resultado !== null && (e.incomparecencia === "ambas" || e.incomparecencia === "blancas"))
      cruce.faltas.set(pb, (cruce.faltas.get(pb) ?? 0) + 1);
    if (e.resultado !== null && (e.incomparecencia === "ambas" || e.incomparecencia === "negras"))
      cruce.faltas.set(pn, (cruce.faltas.get(pn) ?? 0) + 1);
    // La pareja de blancas es la que lleva blancas en el tablero 1.
    if (parejaDe.get(e.blancas)?.tablero === 1) cruce.blancasT1 = pb;
  }

  const encuentros: Encuentro[] = [...porCruce.values()].map((c) => {
    const blancas = c.blancasT1 ?? c.a;
    const negras = blancas === c.a ? c.b : c.a;
    const faltoB = c.completo && (c.faltas.get(blancas) ?? 0) === c.partidas;
    const faltoN = c.completo && (c.faltas.get(negras) ?? 0) === c.partidas;
    const noVino = faltoB && faltoN ? "ambas" : faltoB ? "blancas" : faltoN ? "negras" : null;
    return {
      blancas,
      negras,
      puntos: c.completo ? { blancas: c.puntos.get(blancas) ?? 0, negras: c.puntos.get(negras) ?? 0 } : null,
      nadieVino: noVino === "ambas",
      noVino,
    };
  });
  const sentadas = new Set(encuentros.flatMap((e) => [e.blancas, e.negras]));
  const fuera = parejas.filter((p) => !sentadas.has(p));
  return { encuentros, descansa: fuera.length === 1 && encuentros.length > 0 ? fuera[0] : null };
}

/** El resultado de un encuentro como "partida" de la pareja de blancas, para el motor. */
function resultadoDeEncuentro(e: Encuentro): Resultado | null {
  if (e.puntos === null) return null;
  // Si una pareja no vino entera, pierde ella; si no vino ninguna, pierden las dos (el
  // emparejador lo lee de la incomparecencia, no de este resultado).
  if (e.noVino === "blancas" || e.noVino === "ambas") return "0";
  if (e.noVino === "negras") return "1";
  if (e.puntos.blancas > e.puntos.negras) return "1";
  if (e.puntos.blancas < e.puntos.negras) return "0";
  return "0.5";
}

/**
 * Una ronda vista desde las parejas: cada encuentro es una "partida" entre dos parejas.
 * Es lo que se le da al emparejador (suizo o liguilla) para que trate a cada pareja como
 * a un jugador.
 */
export function rondaDeParejas<R extends RondaJugada>(
  ronda: R,
  parejaDe: ParejaDe,
  parejas: readonly string[]
): R {
  const { encuentros, descansa } = encuentrosDeRonda(ronda, parejaDe, parejas);
  return {
    ...ronda,
    descansa,
    emparejamientos: encuentros.map((e) => ({
      blancas: e.blancas,
      negras: e.negras,
      resultado: resultadoDeEncuentro(e),
      // Como en el individual (0060): una incomparecencia no es partida para el emparejador.
      incomparecencia: e.noVino,
    })),
  };
}

/**
 * Las partidas de unos encuentros, en orden de mesa: tablero 1 y tablero 2 de cada
 * encuentro seguidos. Blancas en el tablero 1 para la pareja de blancas; en el 2, al revés.
 */
export function partidasDeEncuentros(
  encuentros: readonly Emparejamiento[],
  parejas: ReadonlyMap<string, ParejaCompleta>
): { blancas: string; negras: string }[] {
  return encuentros.flatMap((e) => {
    const a = parejas.get(e.blancas);
    const b = parejas.get(e.negras);
    if (!a || !b) throw new Error(`Encuentro con una pareja desconocida: ${e.blancas} - ${e.negras}`);
    return [
      { blancas: a.tablero1, negras: b.tablero1 },
      { blancas: b.tablero2, negras: a.tablero2 },
    ];
  });
}

// ---------------------------------------------------------------------------
// Clasificación
// ---------------------------------------------------------------------------

export type FilaParejas = {
  pareja: string;
  nombre: string;
  /** Puntos de encuentro: 2 ganar, 1 empatar (y el descanso). Lo que manda. */
  puntos: number;
  /** Puntos de las partidas: el primer desempate. */
  partidas: number;
  jugados: number;
  ganados: number;
  empatados: number;
  perdidos: number;
  descansos: number;
  /** Suizo: suma de los puntos de encuentro de sus rivales. Liguilla: Sonneborn-Berger. */
  desempate: number;
};

/** Los desempates en palabras, para el pie de la tabla. */
export const DESEMPATES_PAREJAS: Record<"suizo" | "liguilla", string> = {
  suizo: "Puntos de encuentro (2 ganar, 1 empatar); desempatan los puntos de las partidas, el encuentro entre ellas y el Buchholz.",
  liguilla:
    "Puntos de encuentro (2 ganar, 1 empatar); desempatan los puntos de las partidas, el encuentro entre ellas y el Sonneborn-Berger.",
};

/**
 * La clasificación de las parejas con las rondas jugadas (los encuentros a medias no
 * cuentan todavía). Orden: puntos de encuentro, puntos de partidas, el encuentro entre
 * ellas (si empatan exactamente dos que se han enfrentado), Buchholz (suizo) o
 * Sonneborn-Berger (liguilla) y, por último, el nombre.
 */
export function clasificarParejas(
  rondas: readonly Pick<RondaJugada, "emparejamientos">[],
  parejas: readonly ParejaCompleta[],
  sistema: "suizo" | "liguilla"
): FilaParejas[] {
  const parejaDe = mapaDeParejas(parejas);
  const ids = parejas.map((p) => p.id);
  const filas = new Map<string, FilaParejas>(
    parejas.map((p) => [
      p.id,
      { pareja: p.id, nombre: p.nombre, puntos: 0, partidas: 0, jugados: 0, ganados: 0, empatados: 0, perdidos: 0, descansos: 0, desempate: 0 },
    ])
  );
  // Rivales con lo que sacó cada uno contra él (para el Sonneborn-Berger y el directo).
  const rivales = new Map<string, { rival: string; puntos: number }[]>(ids.map((i) => [i, []]));

  for (const ronda of rondas) {
    // Una ronda sin partidas no está jugada (se está guardando o quedó a medias).
    if (ronda.emparejamientos.length === 0) continue;
    const { encuentros, descansa } = encuentrosDeRonda(ronda, parejaDe, ids);
    for (const e of encuentros) {
      if (e.puntos === null) continue;
      const lados: [string, number, number][] = [
        [e.blancas, e.puntos.blancas, e.puntos.negras],
        [e.negras, e.puntos.negras, e.puntos.blancas],
      ];
      for (const [id, mios, suyos] of lados) {
        const f = filas.get(id);
        if (!f) continue;
        f.jugados++;
        f.partidas += mios;
        // Si nadie de ninguna pareja vino, pierden las dos (no es un empate).
        const pe = e.nadieVino ? 0 : mios > suyos ? PUNTOS_GANAR_ENCUENTRO : mios === suyos ? PUNTOS_EMPATAR_ENCUENTRO : 0;
        f.puntos += pe;
        if (pe === PUNTOS_GANAR_ENCUENTRO) f.ganados++;
        else if (pe === PUNTOS_EMPATAR_ENCUENTRO) f.empatados++;
        else f.perdidos++;
        rivales.get(id)!.push({ rival: id === e.blancas ? e.negras : e.blancas, puntos: pe });
      }
    }
    if (descansa) {
      const f = filas.get(descansa);
      if (f) {
        f.descansos++;
        f.puntos += PUNTOS_ENCUENTRO_DESCANSO;
        f.partidas += PUNTOS_PARTIDAS_DESCANSO;
      }
    }
  }

  for (const f of filas.values()) {
    const suyos = rivales.get(f.pareja) ?? [];
    f.desempate =
      sistema === "suizo"
        ? suyos.reduce((s, r) => s + (filas.get(r.rival)?.puntos ?? 0), 0)
        : suyos.reduce((s, r) => s + ((filas.get(r.rival)?.puntos ?? 0) * r.puntos) / PUNTOS_GANAR_ENCUENTRO, 0);
  }

  const directo = (a: string, b: string): number => {
    const contra = (rivales.get(a) ?? []).filter((r) => r.rival === b);
    if (contra.length === 0) return 0;
    const deA = contra.reduce((s, r) => s + r.puntos, 0);
    const deB = (rivales.get(b) ?? []).filter((r) => r.rival === a).reduce((s, r) => s + r.puntos, 0);
    return deB - deA;
  };

  const lista = [...filas.values()];
  const empatadas = (x: FilaParejas) => lista.filter((y) => y.puntos === x.puntos && y.partidas === x.partidas).length;
  return lista.sort((x, y) => {
    if (y.puntos !== x.puntos) return y.puntos - x.puntos;
    if (y.partidas !== x.partidas) return y.partidas - x.partidas;
    // El encuentro entre ellas solo decide si son exactamente dos: con tres o más, el
    // "quién ganó a quién" puede dar vueltas y no ordena.
    if (empatadas(x) === 2) {
      const d = directo(x.pareja, y.pareja);
      if (d !== 0) return d;
    }
    if (y.desempate !== x.desempate) return y.desempate - x.desempate;
    return x.nombre.localeCompare(y.nombre, "es");
  });
}
