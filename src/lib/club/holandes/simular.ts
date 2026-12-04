/**
 * Simulador de torneos suizos para las pruebas del holandés.
 *
 * SOLO DE PRUEBA: lo usan `propiedades.test.ts` y `diferencial.test.ts`;
 * producción no lo importa. Los resultados salen de un generador
 * pseudoaleatorio con semilla, así que el mismo torneo sale siempre igual.
 *
 * Cada ronda se empareja como lo hará producción: el estado de los jugadores
 * sale de `derivarEstado` a partir de las rondas ya jugadas. Al emparejar se
 * comprueban las propiedades que el motor debe cumplir siempre; lo que falle
 * se apunta en `fallos` (una línea por problema) y no se lanza nada, para que
 * la prueba pueda decir en qué semilla y ronda se rompió.
 */

import type { Resultado, RondaJugada } from "../clasificacion";
import { derivarEstado } from "./estado";
import { esTopscorer } from "./legalidad";
import type { Color, EntradaHolandes, JugadorHolandes, SalidaHolandes } from "./tipos";

export type OpcionesSimulacion = {
  jugadores: number;
  rondas: number;
  semilla: number;
  puntosBye: number;
  /** Sorteo de 5.1. Si no se da, sale de la semilla. */
  colorInicial?: Color;
};

/** Lo que ve `observar` en cada ronda, ANTES de jugarla. */
export type PasoSimulacion = {
  /** Rondas ya jugadas (la historia con la que se empareja esta). */
  jugadas: RondaJugada[];
  entrada: EntradaHolandes;
  salida: SalidaHolandes;
};

/** Generador pseudoaleatorio con semilla (mulberry32): repetible. */
export function azar(semilla: number): () => number {
  let s = semilla >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Inscritos sintéticos j1..jN con TPN 1..N. */
export const inscritosDe = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ ficha: `j${i + 1}`, tpn: i + 1 }));

/**
 * Juega un torneo entero con resultados al azar. Para en la primera ronda que
 * no sale (`ok: false` o una excepción), con el motivo en `fallos`.
 * `observar` (opcional) ve cada ronda emparejada: la usa el diferencial para
 * pedir la misma ronda a otro motor con la misma historia.
 */
export function simularTorneo(
  opciones: OpcionesSimulacion,
  emparejar: (e: EntradaHolandes) => SalidaHolandes,
  observar?: (paso: PasoSimulacion) => void
): { rondas: RondaJugada[]; fallos: string[] } {
  const { jugadores: n, rondas: rondasTotales, semilla, puntosBye } = opciones;
  const r = azar(semilla);
  const colorInicial: Color = opciones.colorInicial ?? (r() < 0.5 ? "blancas" : "negras");
  // Cada torneo tiene su propia proporción de tablas: con pocas tablas salen
  // muchos grupos de puntuación pequeños; con muchas, pocos y grandes.
  const tablas = 0.1 + 0.4 * r();
  const inscritos = inscritosDe(n);
  const jugadas: RondaJugada[] = [];
  const fallos: string[] = [];

  for (let ronda = 1; ronda <= rondasTotales; ronda++) {
    const jugadores = derivarEstado(jugadas, inscritos, puntosBye);
    const entrada: EntradaHolandes = { jugadores, ronda, rondasTotales, colorInicial, puntosBye };
    const donde = `N=${n} semilla=${semilla} ronda ${ronda}`;

    let salida: SalidaHolandes;
    try {
      salida = emparejar(entrada);
    } catch (x) {
      fallos.push(`${donde}: lanza ${x instanceof Error ? x.message : String(x)}`);
      break;
    }
    observar?.({ jugadas: [...jugadas], entrada, salida });
    if (!salida.ok) {
      fallos.push(`${donde}: ok:false (${salida.motivo})`);
      break;
    }
    fallos.push(...comprobarRonda(entrada, salida).map((f) => `${donde}: ${f}`));

    jugadas.push({
      numero: ronda,
      descansa: salida.descansa,
      emparejamientos: salida.pares.map((p) => {
        const x = r();
        const resultado: Resultado = x < tablas ? "0.5" : x < tablas + (1 - tablas) / 2 ? "1" : "0";
        return { blancas: p.blancas, negras: p.negras, resultado };
      }),
    });
  }
  return { rondas: jugadas, fallos };
}

/**
 * Propiedades de una ronda emparejada, comprobadas por su cuenta (sin fiarse
 * de lo que dice la salida):
 *  - C1: nadie repite rival.
 *  - C2: nadie descansa dos veces.
 *  - 1.9.1: todos emparejados una sola vez, salvo uno si son impares.
 *  - C3: tercer color seguido o diferencia mayor que 2 solo con C3 relajado o
 *    en una pareja con algún topscorer (Art. 1.8, última ronda). Y la lista
 *    `violacionesColor` de la salida dice exactamente esas.
 */
function comprobarRonda(e: EntradaHolandes, s: Extract<SalidaHolandes, { ok: true }>): string[] {
  const fallos: string[] = [];
  const porFicha = new Map(e.jugadores.map((j) => [j.ficha, j]));
  const vistos = new Map<string, number>();
  const cuenta = (f: string) => vistos.set(f, (vistos.get(f) ?? 0) + 1);

  for (const p of s.pares) {
    cuenta(p.blancas);
    cuenta(p.negras);
    const b = porFicha.get(p.blancas);
    const ng = porFicha.get(p.negras);
    if (!b || !ng) {
      fallos.push(`pareja con alguien que no está inscrito: ${p.blancas}-${p.negras}`);
      continue;
    }
    if (b.rivales.includes(ng.ficha)) fallos.push(`revancha ${p.blancas}-${p.negras}`);
  }
  if (s.descansa !== null) {
    cuenta(s.descansa);
    if (porFicha.get(s.descansa)?.haTenidoBye) fallos.push(`segundo descanso para ${s.descansa}`);
  }
  for (const [f, veces] of vistos) if (veces > 1) fallos.push(`${f} sale ${veces} veces`);
  const sinNada = e.jugadores.filter((j) => !vistos.has(j.ficha)).map((j) => j.ficha);
  if (sinNada.length) fallos.push(`sin pareja ni descanso: ${sinNada.join(", ")}`);
  if ((s.descansa === null) !== (e.jugadores.length % 2 === 0)) {
    fallos.push(`descansa ${s.descansa ?? "nadie"} con ${e.jugadores.length} jugadores`);
  }

  const esperadas: string[] = [];
  for (const p of s.pares) {
    const b = porFicha.get(p.blancas);
    const ng = porFicha.get(p.negras);
    if (!b || !ng) continue;
    const hayTopscorer = esTopscorer(b, e) || esTopscorer(ng, e);
    for (const [j, color] of [
      [b, "blancas"],
      [ng, "negras"],
    ] as [JugadorHolandes, Color][]) {
      for (const motivo of rompeColor(j.colores, color)) {
        esperadas.push(`${j.ficha}:${color}:${motivo}`);
        if (!s.relajoC3 && !hayTopscorer) {
          fallos.push(`${j.ficha} con ${color}: ${motivo} sin relajar C3 ni topscorer`);
        }
      }
    }
  }
  const dichas = s.violacionesColor.map((v) => `${v.ficha}:${v.color}:${v.motivo}`);
  if ([...dichas].sort().join() !== [...esperadas].sort().join()) {
    fallos.push(`violacionesColor no cuadra: dice [${dichas}] y son [${esperadas}]`);
  }
  return fallos;
}

/** Qué prohíbe C3 que pase al darle `color` a quien ya llevó `colores`. */
function rompeColor(colores: Color[], color: Color): ("tercera_seguida" | "diferencia_mayor_que_dos")[] {
  const todos = [...colores, color];
  const n = todos.length;
  const fuera: ("tercera_seguida" | "diferencia_mayor_que_dos")[] = [];
  if (n >= 3 && todos[n - 2] === color && todos[n - 3] === color) fuera.push("tercera_seguida");
  const d = todos.reduce((s, c) => s + (c === "blancas" ? 1 : -1), 0);
  if (Math.abs(d) > 2) fuera.push("diferencia_mayor_que_dos");
  return fuera;
}
