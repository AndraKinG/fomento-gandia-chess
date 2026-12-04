/**
 * Criterios absolutos del holandés (FIDE C.04.3, vigente desde 1-feb-2026,
 * Art. 2.1 y 2.2) y comprobación de que la ronda se puede completar.
 * Módulo puro: sin base de datos, sin fecha, sin azar.
 */

import { preferencia } from "./colores";
import type { EntradaHolandes, JugadorHolandes } from "./tipos";

/**
 * Art. 1.8: topscorer = más del 50 % de la puntuación máxima posible al
 * emparejar la última ronda; antes de ella nadie lo es. La máxima posible EN
 * ESE MOMENTO son las rondas ya jugadas (ronda - 1, un punto por victoria), no
 * rondasTotales: en 5 rondas, 2,5 de 4 ya es topscorer. Es la lectura habitual
 * de bbpPairings y JaVaFo.
 */
export function esTopscorer(j: JugadorHolandes, e: EntradaHolandes): boolean {
  return e.ronda === e.rondasTotales && j.puntos > (e.ronda - 1) / 2;
}

/**
 * C1 (no repetir rival) y, salvo que se relaje, C3 (Art. 2.1): no pueden
 * cruzarse dos jugadores con la MISMA preferencia absoluta de color si NINGUNO
 * es topscorer. Basta con que uno lo sea para que el cruce sea legal; el texto
 * oficial prohíbe solo cuando los dos son no topscorers.
 */
export function puedenJugar(
  a: JugadorHolandes,
  b: JugadorHolandes,
  e: EntradaHolandes,
  relajarC3: boolean
): boolean {
  if (a.rivales.includes(b.ficha) || b.rivales.includes(a.ficha)) return false;
  if (relajarC3) return true;
  const pa = preferencia(a);
  const pb = preferencia(b);
  const choque =
    pa.fuerza === "absoluta" && pb.fuerza === "absoluta" && pa.color === pb.color;
  if (choque && !esTopscorer(a, e) && !esTopscorer(b, e)) return false;
  return true;
}

/** C2 (Art. 2.1): un segundo descanso no se da. */
export function puedeDescansar(j: JugadorHolandes): boolean {
  return !j.haTenidoBye;
}

/**
 * C2 y, si se da `topeBye`, también C5 tal como lo aplica la FIDE (ver
 * `puntosDelDescanso`): el descanso solo puede ir a quien no lo tuvo y no
 * pasa de esa puntuación.
 */
export function puedeRecibirBye(j: JugadorHolandes, topeBye?: number): boolean {
  return puedeDescansar(j) && (topeBye === undefined || j.puntos <= topeBye);
}

/**
 * C5 (Art. 2.3.1) junto con C4 (Art. 2.2.1): la puntuación MÁS BAJA con la
 * que alguien puede recibir el descanso dejando una ronda completa legal.
 * Con número par no hay descanso (undefined); si nadie puede, null (no hay
 * ronda legal).
 *
 * Por qué se calcula ANTES de emparejar: en el reglamento de 2026 el C5 manda
 * en todos los grupos, no solo en el último. Cada grupo tiene que elegir sus
 * descendentes de forma que el descanso pueda acabar en alguien de esta
 * puntuación; si no, el candidato incumple C5 aunque cumpla C6–C21. Es como lo
 * resuelve el ejemplo de la Comisión Técnica de la FIDE "Mastering the Dutch"
 * (M. Held, versión 2026: "PAB-candidates pool", rondas 6, 8 y 9), y la ronda
 * 8 de ese ejemplo solo sale así (caso fijado en holandes.test.ts). Antes se
 * aplicaba solo en el último grupo y salían las parejas del reglamento viejo.
 * Solo se usa en la pasada ESTRICTA: con C3 relajado manda romper el mínimo
 * de colores (index.ts).
 */
export function puntosDelDescanso(
  jugadores: JugadorHolandes[],
  e: EntradaHolandes,
  relajarC3: boolean
): number | null | undefined {
  if (jugadores.length % 2 === 0) return undefined;
  const posibles = [...new Set(jugadores.filter(puedeDescansar).map((j) => j.puntos))].sort((a, b) => a - b);
  for (const p of posibles) if (hayEmparejamientoCompleto(jugadores, e, relajarC3, p)) return p;
  return null;
}

/**
 * C4 (Art. 2.2): ¿hay una forma legal de emparejar a todos? Con número impar
 * se añade un vértice "descanso" unido a quien puede descansar; así el bye es
 * una arista más y basta pedir un emparejamiento perfecto. Con número par no
 * hay descanso y todos deben tener pareja. Con `topeBye`, el descanso solo
 * puede ir a quien no pasa de esa puntuación (`puntosDelDescanso`).
 */
export function hayEmparejamientoCompleto(
  jugadores: JugadorHolandes[],
  e: EntradaHolandes,
  relajarC3: boolean,
  topeBye?: number
): boolean {
  const n = jugadores.length;
  const aristas: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    for (let k = i + 1; k < n; k++) {
      if (puedenJugar(jugadores[i], jugadores[k], e, relajarC3)) aristas.push([i, k]);
    }
  }
  let total = n;
  if (n % 2 === 1) {
    total = n + 1;
    for (let i = 0; i < n; i++) {
      if (puedeRecibirBye(jugadores[i], topeBye)) aristas.push([i, n]);
    }
  }
  const pareja = emparejamientoMaximo(total, aristas);
  return pareja.every((p) => p !== -1);
}

/**
 * Emparejamiento de cardinalidad máxima en un grafo general (Edmonds, con
 * "flores" o blossoms), O(V³). Un algoritmo codicioso no vale: en grafos con
 * ciclos impares (el de Petersen, por ejemplo) se queda corto, y aquí un
 * emparejamiento no máximo daría un falso "no hay ronda posible".
 * Determinista: recorre vértices y vecinos siempre en orden de índice.
 * Devuelve la pareja de cada vértice, o -1.
 *
 * `inicial` (opcional) es un emparejamiento de partida (pareja de cada
 * vértice o -1; sus parejas tienen que ser aristas). Solo se buscan caminos
 * de aumento desde los vértices libres, así que partir de uno ya máximo en
 * una parte del grafo ahorra casi todo el trabajo (lo usa el C4 de grupo.ts).
 */
export function emparejamientoMaximo(n: number, aristas: [number, number][], inicial?: number[]): number[] {
  const adj: number[][] = Array.from({ length: n }, () => []);
  for (const [a, b] of aristas) {
    if (a === b) continue;
    adj[a].push(b);
    adj[b].push(a);
  }
  for (const v of adj) v.sort((x, y) => x - y);

  const pareja = inicial ? [...inicial] : new Array<number>(n).fill(-1);
  const padre = new Array<number>(n).fill(-1);
  const base = new Array<number>(n).fill(0);
  const enCola = new Array<boolean>(n).fill(false);
  const enFlor = new Array<boolean>(n).fill(false);

  function ancestroComun(a: number, b: number): number {
    const usado = new Array<boolean>(n).fill(false);
    for (;;) {
      a = base[a];
      usado[a] = true;
      if (pareja[a] === -1) break;
      a = padre[pareja[a]];
    }
    for (;;) {
      b = base[b];
      if (usado[b]) return b;
      b = padre[pareja[b]];
    }
  }

  function marcarCamino(v: number, ancestro: number, hijo: number): void {
    while (base[v] !== ancestro) {
      enFlor[base[v]] = true;
      enFlor[base[pareja[v]]] = true;
      padre[v] = hijo;
      hijo = pareja[v];
      v = padre[pareja[v]];
    }
  }

  /** Busca un camino de aumento desde `raiz`; devuelve su último vértice o -1. */
  function buscarCamino(raiz: number): number {
    enCola.fill(false);
    padre.fill(-1);
    for (let i = 0; i < n; i++) base[i] = i;
    const cola: number[] = [raiz];
    enCola[raiz] = true;
    for (let q = 0; q < cola.length; q++) {
      const v = cola[q];
      for (const a of adj[v]) {
        if (base[v] === base[a] || pareja[v] === a) continue;
        if (a === raiz || (pareja[a] !== -1 && padre[pareja[a]] !== -1)) {
          // Ciclo impar: se contrae la flor.
          const ancestro = ancestroComun(v, a);
          enFlor.fill(false);
          marcarCamino(v, ancestro, a);
          marcarCamino(a, ancestro, v);
          for (let i = 0; i < n; i++) {
            if (enFlor[base[i]]) {
              base[i] = ancestro;
              if (!enCola[i]) {
                enCola[i] = true;
                cola.push(i);
              }
            }
          }
        } else if (padre[a] === -1) {
          padre[a] = v;
          if (pareja[a] === -1) return a;
          enCola[pareja[a]] = true;
          cola.push(pareja[a]);
        }
      }
    }
    return -1;
  }

  for (let i = 0; i < n; i++) {
    if (pareja[i] !== -1) continue;
    let v = buscarCamino(i);
    while (v !== -1) {
      const pv = padre[v];
      const ppv = pareja[pv];
      pareja[v] = pv;
      pareja[pv] = v;
      v = ppv;
    }
  }
  return pareja;
}
