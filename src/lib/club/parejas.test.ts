import { describe, expect, it } from "vitest";
import {
  clasificarParejas,
  encuentrosDeRonda,
  mapaDeParejas,
  ordenDeParejas,
  parejasListas,
  partidasDeEncuentros,
  rondaDeParejas,
  type ParejaCompleta,
} from "./parejas";
import type { EmparejamientoJugado, Resultado } from "./clasificacion";

// Datos sintéticos: parejas P1..P4 con jugadores a1/a2, b1/b2… Nada toca la base.
const P: ParejaCompleta[] = [
  { id: "P1", nombre: "Alfiles", tablero1: "a1", tablero2: "a2" },
  { id: "P2", nombre: "Caballos", tablero1: "b1", tablero2: "b2" },
  { id: "P3", nombre: "Damas", tablero1: "c1", tablero2: "c2" },
  { id: "P4", nombre: "Torres", tablero1: "d1", tablero2: "d2" },
];
const IDS = P.map((p) => p.id);
const MAPA = mapaDeParejas(P);
const partida = (blancas: string, negras: string, resultado: Resultado | null, incomparecencia: EmparejamientoJugado["incomparecencia"] = null): EmparejamientoJugado => ({
  blancas,
  negras,
  resultado,
  incomparecencia,
});

describe("parejasListas", () => {
  const parejas = [{ id: "P1", nombre: "Alfiles" }, { id: "P2", nombre: "Caballos" }];
  const ins = (ficha: string, pareja: string | null, tablero: 1 | 2 | null) => ({ ficha, nombre: ficha.toUpperCase(), pareja, tablero });

  it("da las parejas completas con su jugador de cada tablero", () => {
    const r = parejasListas(parejas, [ins("a1", "P1", 1), ins("a2", "P1", 2), ins("b2", "P2", 2), ins("b1", "P2", 1)]);
    expect(r).toEqual({
      parejas: [
        { id: "P1", nombre: "Alfiles", tablero1: "a1", tablero2: "a2" },
        { id: "P2", nombre: "Caballos", tablero1: "b1", tablero2: "b2" },
      ],
    });
  });

  it("para si alguien está sin pareja o una pareja está a medias", () => {
    expect(parejasListas(parejas, [ins("a1", "P1", 1), ins("a2", "P1", 2), ins("b1", "P2", 1), ins("x", null, null)])).toEqual({
      error: "X está inscrito sin pareja: ponle pareja o quítalo.",
    });
    expect(parejasListas(parejas, [ins("a1", "P1", 1), ins("a2", "P1", 2), ins("b1", "P2", 1)])).toHaveProperty("error");
  });

  it("pide al menos dos parejas", () => {
    expect(parejasListas([parejas[0]], [ins("a1", "P1", 1), ins("a2", "P1", 2)])).toEqual({
      error: "Hacen falta al menos dos parejas.",
    });
  });
});

describe("ordenDeParejas", () => {
  it("ordena por la suma de los TPN de sus jugadores, y luego por el mejor", () => {
    const tpn = new Map([["a1", 4], ["a2", 5], ["b1", 1], ["b2", 8], ["c1", 2], ["c2", 3], ["d1", 6], ["d2", 7]]);
    // Sumas: P1 9, P2 9 (mejor 1), P3 5, P4 13.
    expect([...ordenDeParejas(P, tpn).entries()]).toEqual([["P3", 1], ["P2", 2], ["P1", 3], ["P4", 4]]);
  });
});

describe("partidasDeEncuentros", () => {
  it("la pareja de blancas lleva blancas en el tablero 1 y negras en el 2", () => {
    const porId = new Map(P.map((p) => [p.id, p]));
    expect(partidasDeEncuentros([{ blancas: "P1", negras: "P2" }], porId)).toEqual([
      { blancas: "a1", negras: "b1" },
      { blancas: "b2", negras: "a2" },
    ]);
  });
});

describe("encuentrosDeRonda", () => {
  it("suma los puntos de las partidas y reconoce a la pareja de blancas por el tablero 1", () => {
    const { encuentros, descansa } = encuentrosDeRonda(
      // Orden de mesa cambiado a propósito: el tablero manda, no el orden.
      { emparejamientos: [partida("b2", "a2", "0.5"), partida("a1", "b1", "1")] },
      MAPA,
      ["P1", "P2"]
    );
    expect(descansa).toBeNull();
    expect(encuentros).toEqual([{ blancas: "P1", negras: "P2", puntos: { blancas: 1.5, negras: 0.5 }, nadieVino: false, noVino: null }]);
  });

  it("un encuentro con una partida sin resultado no tiene puntos todavía", () => {
    const { encuentros } = encuentrosDeRonda({ emparejamientos: [partida("a1", "b1", "1"), partida("b2", "a2", null)] }, MAPA, ["P1", "P2"]);
    expect(encuentros[0].puntos).toBeNull();
  });

  it("la pareja que no juega descansa, y una incomparecencia de los dos da 0 a cada lado", () => {
    const { encuentros, descansa } = encuentrosDeRonda(
      { emparejamientos: [partida("a1", "b1", "0", "ambas"), partida("b2", "a2", "0", "ambas")] },
      MAPA,
      ["P1", "P2", "P3"]
    );
    expect(descansa).toBe("P3");
    expect(encuentros[0]).toEqual({ blancas: "P1", negras: "P2", puntos: { blancas: 0, negras: 0 }, nadieVino: true, noVino: "ambas" });
  });

  it("si falta uno solo, el encuentro se jugó; si falta la pareja entera, es incomparecencia de esa pareja", () => {
    // Falta b1 (tablero 1 de P2) pero b2 juega: encuentro jugado.
    const uno = encuentrosDeRonda({ emparejamientos: [partida("a1", "b1", "1", "negras"), partida("b2", "a2", "0.5")] }, MAPA, ["P1", "P2"]);
    expect(uno.encuentros[0].noVino).toBeNull();
    // No viene nadie de P2: incomparecencia de la pareja de negras.
    const dos = encuentrosDeRonda({ emparejamientos: [partida("a1", "b1", "1", "negras"), partida("b2", "a2", "0", "blancas")] }, MAPA, ["P1", "P2"]);
    expect(dos.encuentros[0]).toMatchObject({ puntos: { blancas: 2, negras: 0 }, nadieVino: false, noVino: "negras" });
  });
});

describe("rondaDeParejas", () => {
  it("convierte cada encuentro en una 'partida' de la pareja de blancas", () => {
    const r = rondaDeParejas(
      { numero: 1, descansa: null, emparejamientos: [partida("a1", "b1", "0.5"), partida("b2", "a2", "0.5"), partida("c1", "d1", "0"), partida("d2", "c2", "1")] },
      MAPA,
      IDS
    );
    expect(r.emparejamientos).toEqual([
      { blancas: "P1", negras: "P2", resultado: "0.5", incomparecencia: null },
      // P3 (blancas) 0 en el tablero 1 y 0 en el 2 (d2 ganó con blancas): pierde.
      { blancas: "P3", negras: "P4", resultado: "0", incomparecencia: null },
    ]);
  });

  it("un encuentro sin nadie de una pareja, o de ninguna, llega al emparejador como incomparecencia (no como tablas)", () => {
    const r = rondaDeParejas(
      {
        numero: 1,
        descansa: null,
        emparejamientos: [
          partida("a1", "b1", "0", "ambas"), partida("b2", "a2", "0", "ambas"), // nadie de P1 ni P2
          partida("c1", "d1", "0", "blancas"), partida("d2", "c2", "1", "negras"), // nadie de P3
        ],
      },
      MAPA,
      IDS
    );
    expect(r.emparejamientos).toEqual([
      { blancas: "P1", negras: "P2", resultado: "0", incomparecencia: "ambas" },
      { blancas: "P3", negras: "P4", resultado: "0", incomparecencia: "blancas" },
    ]);
  });
});

describe("clasificarParejas", () => {
  it("manda el encuentro (2/1/0) y desempatan los puntos de las partidas", () => {
    const filas = clasificarParejas(
      [
        {
          emparejamientos: [
            partida("a1", "b1", "1"), partida("b2", "a2", "0.5"), // P1 1½–½ P2
            partida("c1", "d1", "1"), partida("d2", "c2", "0"), // P3 2–0 P4
          ],
        },
      ],
      P,
      "suizo"
    );
    expect(filas.map((f) => [f.pareja, f.puntos, f.partidas])).toEqual([
      ["P3", 2, 2],
      ["P1", 2, 1.5],
      ["P2", 0, 0.5],
      ["P4", 0, 0],
    ]);
  });

  it("si nadie de las dos parejas vino, pierden las dos", () => {
    const filas = clasificarParejas(
      [{ emparejamientos: [partida("a1", "b1", "0", "ambas"), partida("b2", "a2", "0", "ambas")] }],
      P.slice(0, 2),
      "liguilla"
    );
    expect(filas.every((f) => f.puntos === 0 && f.perdidos === 1)).toBe(true);
  });

  it("la pareja que descansa suma como ganar el encuentro (2 de encuentro, 2 de partidas)", () => {
    const filas = clasificarParejas(
      [{ emparejamientos: [partida("a1", "b1", "1"), partida("b2", "a2", "1")] }],
      P.slice(0, 3),
      "suizo"
    );
    const p3 = filas.find((f) => f.pareja === "P3")!;
    expect([p3.puntos, p3.partidas, p3.descansos]).toEqual([2, 2, 1]);
  });

  it("con dos empatadas en todo, decide el encuentro entre ellas", () => {
    // R1: P1 2–0 P2 y P3 2–0 P4. R2: P2 2–0 P3 y P4 2–0 P1. P1 y P2 empatan a 2 y 2: P1 ganó a P2.
    const filas = clasificarParejas(
      [
        { emparejamientos: [partida("a1", "b1", "1"), partida("b2", "a2", "0"), partida("c1", "d1", "1"), partida("d2", "c2", "0")] },
        { emparejamientos: [partida("b1", "c1", "1"), partida("c2", "b2", "0"), partida("d1", "a1", "1"), partida("a2", "d2", "0")] },
      ],
      P,
      "liguilla"
    );
    const orden = filas.map((f) => f.pareja);
    expect(orden.indexOf("P1")).toBeLessThan(orden.indexOf("P2"));
  });
});
