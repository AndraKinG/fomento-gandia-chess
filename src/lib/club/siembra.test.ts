import { describe, it, expect } from "vitest";
import { ordenInicial } from "./siembra";

const j = (ficha: string, nombreOficial: string, elo: number | null) => ({
  ficha,
  nombreOficial,
  elo,
});

describe("ordenInicial", () => {
  it("ordena por ELO de mayor a menor y da TPN 1..N", () => {
    const r = ordenInicial([j("a", "Ana", 1500), j("b", "Beto", 2000), j("c", "Cris", 1700)]);
    expect(r).toEqual([
      { ficha: "b", tpn: 1, eloSiembra: 2000 },
      { ficha: "c", tpn: 2, eloSiembra: 1700 },
      { ficha: "a", tpn: 3, eloSiembra: 1500 },
    ]);
  });

  it('a igual ELO, por nombre oficial con localeCompare("es")', () => {
    const r = ordenInicial([j("c", "Carlos", 1800), j("b", "Bea", 1800)]);
    expect(r.map((x) => x.ficha)).toEqual(["b", "c"]);
  });

  it("sin ELO van al final, ordenados por nombre, y eloSiembra es null", () => {
    const r = ordenInicial([j("z", "Zoe", null), j("a", "Ana", null), j("m", "Marta", 1200)]);
    expect(r).toEqual([
      { ficha: "m", tpn: 1, eloSiembra: 1200 },
      { ficha: "a", tpn: 2, eloSiembra: null },
      { ficha: "z", tpn: 3, eloSiembra: null },
    ]);
  });

  it("no depende del orden de llegada", () => {
    const base = [
      j("a", "Ana", 1500),
      j("b", "Bea", 1500),
      j("c", "Carlos", null),
      j("d", "Dani", 1900),
      j("e", "Eva", null),
    ];
    const esperado = ordenInicial(base);
    expect(ordenInicial([...base].reverse())).toEqual(esperado);
    expect(ordenInicial([base[2], base[4], base[0], base[3], base[1]])).toEqual(esperado);
  });

  it("todos sin ELO: TPN únicos y consecutivos", () => {
    const r = ordenInicial([j("c", "Carlos", null), j("a", "Ana", null), j("b", "Bea", null)]);
    expect(r.map((x) => x.tpn)).toEqual([1, 2, 3]);
    expect(r.map((x) => x.ficha)).toEqual(["a", "b", "c"]);
    expect(r.every((x) => x.eloSiembra === null)).toBe(true);
  });
});
