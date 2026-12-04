import { describe, expect, it } from "vitest";
import { asignacionMinima, comparar, sumar, type Vec } from "./asignacion";

/** Generador pseudoaleatorio con semilla (mulberry32), para que sea repetible. */
function azar(semilla: number) {
  let s = semilla >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Mínimo por fuerza bruta: todas las inyecciones de filas en columnas. */
function bruta(f: number, c: number, coste: Vec[][], ancho: number): Vec {
  let min: Vec | null = null;
  const usado = new Array<boolean>(c).fill(false);
  const ir = (i: number, acc: Vec) => {
    if (i === f) {
      if (min === null || comparar(acc, min) < 0) min = acc;
      return;
    }
    for (let j = 0; j < c; j++) {
      if (usado[j]) continue;
      usado[j] = true;
      ir(i + 1, sumar(acc, coste[i][j]));
      usado[j] = false;
    }
  };
  ir(0, new Array<number>(ancho).fill(0));
  return min!;
}

describe("asignacionMinima (húngaro con costes vectoriales)", () => {
  it("coincide con la fuerza bruta en 300 casos al azar", () => {
    const r = azar(7);
    for (let caso = 0; caso < 300; caso++) {
      const f = 1 + Math.floor(r() * 5);
      const c = f + Math.floor(r() * 3);
      const ancho = 1 + Math.floor(r() * 3);
      const coste = Array.from({ length: f }, () =>
        Array.from({ length: c }, () => Array.from({ length: ancho }, () => Math.floor(r() * 3)))
      );
      const h = asignacionMinima(f, c, (i, j) => coste[i][j], ancho);
      expect(h.total).toEqual(bruta(f, c, coste, ancho));
      // La asignación devuelta es válida y suma lo que dice.
      expect(new Set(h.columna).size).toBe(f);
      const suma = h.columna.reduce((acc, j, i) => sumar(acc, coste[i][j]), new Array<number>(ancho).fill(0));
      expect(suma).toEqual(h.total);
    }
  });

  it("el orden es lexicográfico: un punto del primer criterio pesa más que muchos del segundo", () => {
    const coste = [
      [
        [1, 0],
        [0, 9],
      ],
      [
        [0, 9],
        [1, 0],
      ],
    ];
    expect(asignacionMinima(2, 2, (i, j) => coste[i][j], 2).total).toEqual([0, 18]);
  });

  it("sin filas devuelve cero", () => {
    expect(asignacionMinima(0, 3, () => [1], 1)).toEqual({ total: [0], columna: [] });
  });
});
