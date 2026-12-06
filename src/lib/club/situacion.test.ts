import { describe, expect, it } from "vitest";
import type { RondaJugada } from "./clasificacion";
import { esVUR, juegaLaRonda, puntosDeSituacion, situaciones, valoresDeDescansos } from "./situacion";

// Datos sintéticos: fichas "a".."e". Nada toca la base.
const REGLA = { medioPunto: 2, finalesSinBye: 1, rondasTotales: 5 };

describe("valoresDeDescansos (cupo de medio punto)", () => {
  it("cupo 2: los dos primeros valen ½ y el tercero 0", () => {
    const v = valoresDeDescansos([1, 2, 3], REGLA);
    expect([...v.entries()]).toEqual([
      [1, 0.5],
      [2, 0.5],
      [3, 0],
    ]);
  });

  it("en la última ronda vale 0 aunque quede cupo, y no gasta cupo", () => {
    const v = valoresDeDescansos([5, 2], REGLA);
    expect(v.get(2)).toBe(0.5);
    expect(v.get(5)).toBe(0);
  });

  it("pedir uno más adelante no cambia lo que valen los de antes", () => {
    expect(valoresDeDescansos([1, 2], REGLA).get(2)).toBe(0.5);
    expect(valoresDeDescansos([1, 2, 3], REGLA).get(2)).toBe(0.5);
  });

  it("sin rondas totales ninguna es final", () => {
    expect(valoresDeDescansos([9], { ...REGLA, rondasTotales: null }).get(9)).toBe(0.5);
  });
});

describe("situaciones", () => {
  const rondas: RondaJugada[] = [
    {
      numero: 1,
      descansa: "e",
      emparejamientos: [
        { blancas: "a", negras: "b", resultado: "1" },
        { blancas: "c", negras: "d", resultado: "0", incomparecencia: "blancas" },
      ],
    },
    {
      numero: 2,
      descansa: null,
      emparejamientos: [
        { blancas: "b", negras: "a", resultado: "0", incomparecencia: "ambas" },
        { blancas: "d", negras: "e", resultado: null },
      ],
    },
  ];

  it("cuenta partidas, incomparecencias (también 'ambas'), descanso y pendientes", () => {
    const m = situaciones(rondas, [{ ficha: "a" }, { ficha: "b" }, { ficha: "c" }, { ficha: "d" }, { ficha: "e" }]);
    expect(m.get("a")!.get(1)).toEqual({ tipo: "partida", rival: "b", color: "blancas", puntos: 1 });
    expect(m.get("b")!.get(1)).toEqual({ tipo: "partida", rival: "a", color: "negras", puntos: 0 });
    expect(m.get("c")!.get(1)).toEqual({ tipo: "incomparecencia", rival: "d", color: "blancas", gana: false });
    expect(m.get("d")!.get(1)).toEqual({ tipo: "incomparecencia", rival: "c", color: "negras", gana: true });
    expect(m.get("e")!.get(1)).toEqual({ tipo: "descanso" });
    expect(m.get("a")!.get(2)).toMatchObject({ tipo: "incomparecencia", gana: false });
    expect(m.get("b")!.get(2)).toMatchObject({ tipo: "incomparecencia", gana: false });
    expect(m.get("d")!.get(2)).toEqual({ tipo: "pendiente", rival: "e", color: "blancas" });
    // c no tiene mesa en la ronda 2 ni motivo: fuera, a 0.
    expect(m.get("c")!.get(2)).toEqual({ tipo: "fuera", motivo: "sin_mesa" });
  });

  it("tardío, retirado y descanso pedido, con el cupo (el pedido del tardío cuenta)", () => {
    const solo: RondaJugada[] = [1, 2, 3].map((numero) => ({
      numero,
      descansa: null,
      emparejamientos: [{ blancas: "a", negras: "b", resultado: "0.5" }],
    }));
    const m = situaciones(
      solo,
      [
        { ficha: "a" },
        { ficha: "b" },
        { ficha: "t", entraEnRonda: 3 },
        { ficha: "r", retiradoDesde: 2 },
        { ficha: "p" },
      ],
      [
        { ficha: "p", ronda: 1 },
        { ficha: "p", ronda: 2 },
        { ficha: "p", ronda: 3 },
        { ficha: "t", ronda: 1 },
      ],
      REGLA
    );
    expect(m.get("t")!.get(1)).toEqual({ tipo: "pedido", puntos: 0.5 });
    expect(m.get("t")!.get(2)).toEqual({ tipo: "fuera", motivo: "antes" });
    expect(m.get("t")!.get(3)).toEqual({ tipo: "fuera", motivo: "sin_mesa" });
    expect(m.get("r")!.get(1)).toEqual({ tipo: "fuera", motivo: "sin_mesa" });
    expect(m.get("r")!.get(2)).toEqual({ tipo: "fuera", motivo: "retirado" });
    expect(m.get("p")!.get(1)).toEqual({ tipo: "pedido", puntos: 0.5 });
    expect(m.get("p")!.get(2)).toEqual({ tipo: "pedido", puntos: 0.5 });
    expect(m.get("p")!.get(3)).toEqual({ tipo: "pedido", puntos: 0 });
  });

  it("puntos y VUR de cada situación", () => {
    expect(puntosDeSituacion({ tipo: "descanso" }, 0.5)).toBe(0.5);
    expect(puntosDeSituacion({ tipo: "incomparecencia", rival: "x", color: "blancas", gana: true }, 0.5)).toBe(1);
    expect(esVUR({ tipo: "incomparecencia", rival: "x", color: "blancas", gana: false })).toBe(true);
    expect(esVUR({ tipo: "incomparecencia", rival: "x", color: "blancas", gana: true })).toBe(false);
    expect(esVUR({ tipo: "pedido", puntos: 0.5 })).toBe(true);
    expect(esVUR({ tipo: "descanso" })).toBe(false);
  });
});

describe("situaciones: ronda sin mesas", () => {
  it("una ronda guardada sin mesas (a medias) no da a nadie ronda no jugada", () => {
    const m = situaciones(
      [
        { numero: 1, descansa: null, emparejamientos: [{ blancas: "a", negras: "b", resultado: "1" }] },
        { numero: 2, descansa: null, emparejamientos: [] },
      ],
      [{ ficha: "a" }, { ficha: "b" }]
    );
    expect(m.get("a")!.has(2)).toBe(false);
    expect(m.get("b")!.has(2)).toBe(false);
  });
});

describe("juegaLaRonda", () => {
  it("no juega antes de entrar, retirado ni con descanso pedido", () => {
    const pedidos = [{ ficha: "a", ronda: 3 }];
    expect(juegaLaRonda({ ficha: "a" }, 2, pedidos)).toBe(true);
    expect(juegaLaRonda({ ficha: "a" }, 3, pedidos)).toBe(false);
    expect(juegaLaRonda({ ficha: "a", entraEnRonda: 4 }, 3, [])).toBe(false);
    expect(juegaLaRonda({ ficha: "a", retiradoDesde: 3 }, 3, [])).toBe(false);
    expect(juegaLaRonda({ ficha: "a", retiradoDesde: 3 }, 2, [])).toBe(true);
  });
});
