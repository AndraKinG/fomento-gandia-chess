import { describe, expect, it } from "vitest";
import { derivarEstado } from "./estado";
import type { RondaJugada } from "../clasificacion";

const ins = [
  { ficha: "a", tpn: 1 },
  { ficha: "b", tpn: 2 },
  { ficha: "c", tpn: 3 },
];
const ins4 = [...ins, { ficha: "d", tpn: 4 }];
const r = (
  numero: number,
  e: [string, string, "1" | "0.5" | "0" | null][],
  descansa: string | null = null
): RondaJugada => ({
  numero,
  emparejamientos: e.map(([blancas, negras, resultado]) => ({ blancas, negras, resultado })),
  descansa,
});
const de = (js: ReturnType<typeof derivarEstado>, f: string) => js.find((j) => j.ficha === f)!;

describe("derivarEstado", () => {
  it("puntos, con el bye a puntosBye", () => {
    const js = derivarEstado([r(1, [["a", "b", "1"]], "c")], ins, 1);
    expect(de(js, "a").puntos).toBe(1);
    expect(de(js, "b").puntos).toBe(0);
    expect(de(js, "c").puntos).toBe(1);
    expect(de(js, "c").haTenidoBye).toBe(true);
    expect(de(derivarEstado([r(1, [["a", "b", "0.5"]], "c")], ins, 0.5), "c").puntos).toBe(0.5);
  });

  it("los rivales solo cuentan partidas con resultado", () => {
    const js = derivarEstado([r(1, [["a", "b", null]], "c")], ins, 1);
    expect(de(js, "a").rivales).toEqual([]);
    expect(de(js, "a").colores).toEqual([]);
    expect(de(js, "a").puntos).toBe(0);
    const js2 = derivarEstado([r(1, [["a", "b", "0"]], "c")], ins, 1);
    expect(de(js2, "a").rivales).toEqual(["b"]);
    expect(de(js2, "b").rivales).toEqual(["a"]);
  });

  it("colores en orden y el bye no añade color", () => {
    const js = derivarEstado(
      [r(1, [["a", "b", "1"]], "c"), r(2, [["c", "a", "0.5"]], "b")],
      ins,
      1
    );
    expect(de(js, "a").colores).toEqual(["blancas", "negras"]);
    expect(de(js, "c").colores).toEqual(["blancas"]);
    expect(de(js, "b").colores).toEqual(["negras"]);
  });

  it("el bye es flotación abajo y quien no hace nada tiene null", () => {
    const js = derivarEstado([r(1, [["a", "b", "1"]], "c")], ins, 1);
    expect(de(js, "c").flotantes).toEqual(["abajo"]);
    // a y b empezaron la ronda con los mismos puntos: sin flotación.
    expect(de(js, "a").flotantes).toEqual([null]);
    expect(de(js, "b").flotantes).toEqual([null]);
  });

  it("flotantes por diferencia de puntos al empezar la ronda", () => {
    const js = derivarEstado(
      [
        r(1, [["a", "b", "1"], ["c", "d", "1"]]),
        r(2, [["a", "d", "1"], ["c", "b", "1"]]),
      ],
      ins4,
      1
    );
    // Tras R1: a=1, c=1, b=0, d=0. R2: a(1) vs d(0) y c(1) vs b(0).
    expect(de(js, "a").flotantes).toEqual([null, "abajo"]);
    expect(de(js, "d").flotantes).toEqual([null, "arriba"]);
    expect(de(js, "c").flotantes).toEqual([null, "abajo"]);
    expect(de(js, "b").flotantes).toEqual([null, "arriba"]);
  });

  it("con los mismos puntos al empezar la ronda, null", () => {
    const js = derivarEstado(
      [
        r(1, [["a", "b", "1"], ["c", "d", "1"]]),
        r(2, [["a", "c", "1"], ["b", "d", "1"]]),
      ],
      ins4,
      1
    );
    expect(de(js, "a").flotantes).toEqual([null, null]);
    expect(de(js, "c").flotantes).toEqual([null, null]);
  });

  it("los puntos de 'al empezar la ronda' salen de las rondas anteriores, aunque lleguen desordenadas", () => {
    const js = derivarEstado(
      [r(2, [["a", "d", "1"]]), r(1, [["a", "b", "1"]])],
      ins4,
      1
    );
    expect(de(js, "a").flotantes).toEqual([null, "abajo"]);
    expect(de(js, "d").flotantes).toEqual([null, "arriba"]);
  });

  it("una partida sin resultado no genera flotación", () => {
    const js = derivarEstado([r(1, [["a", "b", "1"]]), r(2, [["a", "c", null]])], ins, 1);
    expect(de(js, "a").flotantes).toEqual([null, null]);
  });
});
