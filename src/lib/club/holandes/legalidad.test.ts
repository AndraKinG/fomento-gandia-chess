import { describe, expect, it } from "vitest";
import {
  emparejamientoMaximo,
  esTopscorer,
  hayEmparejamientoCompleto,
  puedeDescansar,
  puedenJugar,
  puntosDelDescanso,
} from "./legalidad";
import type { Color, EntradaHolandes, JugadorHolandes } from "./tipos";

function jug(ficha: string, extra: Partial<JugadorHolandes> = {}): JugadorHolandes {
  return {
    ficha,
    tpn: 1,
    puntos: 0,
    rivales: [],
    colores: [],
    haTenidoBye: false,
    flotantes: [],
    ...extra,
  };
}

function entrada(
  jugadores: JugadorHolandes[],
  ronda = 3,
  rondasTotales = 5
): EntradaHolandes {
  return { jugadores, ronda, rondasTotales, colorInicial: "blancas", puntosBye: 0.5 };
}

const dosBlancas: Color[] = ["blancas", "blancas"]; // preferencia absoluta por negras
const dosNegras: Color[] = ["negras", "negras"]; // preferencia absoluta por blancas

function pares(m: number[]): number {
  return m.filter((x, i) => x > i).length;
}

describe("emparejamientoMaximo (Edmonds)", () => {
  it("un triángulo da 1 par", () => {
    const m = emparejamientoMaximo(3, [[0, 1], [1, 2], [0, 2]]);
    expect(pares(m)).toBe(1);
  });

  it("un ciclo de 5 con una cuerda da 2 pares", () => {
    const m = emparejamientoMaximo(5, [[0, 1], [1, 2], [2, 3], [3, 4], [4, 0], [0, 2]]);
    expect(pares(m)).toBe(2);
  });

  it("Petersen da 5 pares (rompe a los codiciosos)", () => {
    const aristas: [number, number][] = [];
    for (let i = 0; i < 5; i++) {
      aristas.push([i, (i + 1) % 5]); // exterior
      aristas.push([i, i + 5]); // radios
      aristas.push([5 + i, 5 + ((i + 2) % 5)]); // estrella interior
    }
    const m = emparejamientoMaximo(10, aristas);
    expect(pares(m)).toBe(5);
    // coherencia: la pareja de mi pareja soy yo
    m.forEach((p, i) => expect(m[p]).toBe(i));
  });

  it("un grafo vacío da todo -1", () => {
    expect(emparejamientoMaximo(4, [])).toEqual([-1, -1, -1, -1]);
  });

  it("es determinista: misma entrada, misma salida; aristas barajadas, mismo tamaño", () => {
    const a: [number, number][] = [[0, 1], [1, 2], [2, 3], [3, 0], [0, 2], [3, 4], [4, 5]];
    expect(emparejamientoMaximo(6, a)).toEqual(emparejamientoMaximo(6, a));
    const barajadas: [number, number][] = [a[5], a[2], a[6], a[0], a[4], a[1], a[3]];
    expect(pares(emparejamientoMaximo(6, barajadas))).toBe(pares(emparejamientoMaximo(6, a)));
  });
});

describe("esTopscorer (Art. 1.8)", () => {
  it("solo en la última ronda y con más de la mitad de lo jugado hasta entonces", () => {
    const j = jug("a", { puntos: 2 });
    expect(esTopscorer(j, entrada([j], 3, 3))).toBe(true); // 2 > 1
    expect(esTopscorer(j, entrada([j], 2, 3))).toBe(false); // no es la última
    expect(esTopscorer(jug("b", { puntos: 1 }), entrada([], 3, 3))).toBe(false); // 1 = 1
  });

  it("el máximo posible son las rondas ya jugadas, no las totales", () => {
    // Ronda 5 de 5: máximo posible 4; la mitad es 2.
    expect(esTopscorer(jug("a", { puntos: 2.5 }), entrada([], 5, 5))).toBe(true);
    expect(esTopscorer(jug("b", { puntos: 2 }), entrada([], 5, 5))).toBe(false);
  });
});

describe("puedenJugar", () => {
  it("falla si ya jugaron (C1)", () => {
    const a = jug("a", { rivales: ["b"] });
    const b = jug("b", { rivales: ["a"] });
    expect(puedenJugar(a, b, entrada([a, b]), false)).toBe(false);
    expect(puedenJugar(a, b, entrada([a, b]), true)).toBe(false);
  });

  it("C3: misma preferencia absoluta y ninguno topscorer no juegan; relajando sí", () => {
    const a = jug("a", { colores: dosBlancas, puntos: 1 });
    const b = jug("b", { colores: dosBlancas, puntos: 1 });
    const e = entrada([a, b], 3, 5);
    expect(puedenJugar(a, b, e, false)).toBe(false);
    expect(puedenJugar(a, b, e, true)).toBe(true);
  });

  it("C3: en la última ronda, con topscorers, sí pueden", () => {
    const a = jug("a", { colores: dosNegras, puntos: 2 });
    const b = jug("b", { colores: dosNegras, puntos: 2 });
    expect(puedenJugar(a, b, entrada([a, b], 3, 3), false)).toBe(true);
  });

  it("C3 (2.1): basta con que UNO sea topscorer", () => {
    const a = jug("a", { colores: dosNegras, puntos: 2 });
    const b = jug("b", { colores: dosNegras, puntos: 1 });
    expect(puedenJugar(a, b, entrada([a, b], 3, 3), false)).toBe(true);
  });

  it("C3: preferencias absolutas contrarias o no absolutas no chocan", () => {
    const a = jug("a", { colores: dosBlancas });
    const b = jug("b", { colores: dosNegras });
    const c = jug("c", { colores: ["blancas"] });
    const d = jug("d", { colores: ["blancas"] });
    const e = entrada([a, b, c, d]);
    expect(puedenJugar(a, b, e, false)).toBe(true);
    expect(puedenJugar(c, d, e, false)).toBe(true);
  });
});

describe("puedeDescansar (C2)", () => {
  it("solo quien no ha tenido bye", () => {
    expect(puedeDescansar(jug("a"))).toBe(true);
    expect(puedeDescansar(jug("a", { haTenidoBye: true }))).toBe(false);
  });
});

describe("hayEmparejamientoCompleto (C4)", () => {
  it("caso ChessPairings de 2026-08-26: dos sin bye que ya jugaron a los tres con bye → false", () => {
    const a = jug("a", { rivales: ["c", "d", "e"] });
    const b = jug("b", { rivales: ["c", "d", "e"] });
    const c = jug("c", { haTenidoBye: true, rivales: ["a", "b"] });
    const d = jug("d", { haTenidoBye: true, rivales: ["a", "b"] });
    const e = jug("e", { haTenidoBye: true, rivales: ["a", "b"] });
    const js = [a, b, c, d, e];
    expect(hayEmparejamientoCompleto(js, entrada(js), false)).toBe(false);
  });

  it("variante factible: b no ha jugado a e → a descansa, b-e, c-d", () => {
    // Misma situación, pero b solo ha jugado a c y d. Hay un emparejamiento legal:
    // a descansa (sin bye gastado), b-e (no se han visto) y c-d (no se han visto).
    const a = jug("a", { rivales: ["c", "d", "e"] });
    const b = jug("b", { rivales: ["c", "d"] });
    const c = jug("c", { haTenidoBye: true, rivales: ["a", "b"] });
    const d = jug("d", { haTenidoBye: true, rivales: ["a", "b"] });
    const e = jug("e", { haTenidoBye: true, rivales: ["a"] });
    const js = [a, b, c, d, e];
    expect(hayEmparejamientoCompleto(js, entrada(js), false)).toBe(true);
  });

  it("par de jugadores: sin bye posible, todos deben emparejarse", () => {
    const a = jug("a", { rivales: ["b"] });
    const b = jug("b", { rivales: ["a"] });
    const js = [a, b];
    expect(hayEmparejamientoCompleto(js, entrada(js), false)).toBe(false);
    expect(hayEmparejamientoCompleto([jug("a"), jug("b")], entrada([]), false)).toBe(true);
  });

  it("C3 puede impedir la completitud y relajarlo la devuelve", () => {
    const a = jug("a", { colores: dosBlancas, puntos: 1 });
    const b = jug("b", { colores: dosBlancas, puntos: 1 });
    const js = [a, b];
    expect(hayEmparejamientoCompleto(js, entrada(js, 3, 5), false)).toBe(false);
    expect(hayEmparejamientoCompleto(js, entrada(js, 3, 5), true)).toBe(true);
  });
});

describe("puntosDelDescanso (C5 con C4)", () => {
  it("con número par no hay descanso", () => {
    expect(puntosDelDescanso([jug("a"), jug("b")], entrada([]), false)).toBeUndefined();
  });

  it("la puntuación más baja con la que alguien puede descansar y el resto se empareja", () => {
    // c (0 puntos) ya descansó. d (0,5) no puede descansar sin dejar a c sin
    // rival: c ya jugó contra a, b y e. Así que descansa alguien de 1 punto.
    const a = jug("a", { puntos: 1, rivales: ["c"] });
    const b = jug("b", { puntos: 1, rivales: ["c"] });
    const d = jug("d", { puntos: 0.5 });
    const e = jug("e", { puntos: 1, rivales: ["c"] });
    const c = jug("c", { puntos: 0, rivales: ["a", "b", "e"], haTenidoBye: true });
    expect(puntosDelDescanso([a, b, c, d, e], entrada([]), false)).toBe(1);
    // Si c todavía puede jugar contra e, ya puede descansar d.
    const cLibre = jug("c", { puntos: 0, rivales: ["a", "b"], haTenidoBye: true });
    expect(puntosDelDescanso([a, b, cLibre, d, jug("e", { puntos: 1 })], entrada([]), false)).toBe(0.5);
  });

  it("null si nadie puede descansar dejando la ronda completa", () => {
    const todos = ["a", "b", "c"].map((f) => jug(f, { haTenidoBye: true }));
    expect(puntosDelDescanso(todos, entrada([]), false)).toBeNull();
  });
});
