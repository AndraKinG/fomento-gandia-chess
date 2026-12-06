import { describe, it, expect } from "vitest";
import { ordenInicial, tpnsCompletos, tpnsConTardio } from "./siembra";

describe("tpnsCompletos", () => {
  it("vale con 1..N en cualquier orden", () => {
    expect(tpnsCompletos([2, 1, 3])).toBe(true);
    expect(tpnsCompletos([])).toBe(true);
  });
  it("no vale con alguno a null, con un hueco o con repetidos", () => {
    expect(tpnsCompletos([1, null, 3])).toBe(false);
    expect(tpnsCompletos([1, 3, 4, 5])).toBe(false);
    expect(tpnsCompletos([1, 1, 2])).toBe(false);
    expect(tpnsCompletos([0, 1, 2])).toBe(false);
  });
});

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

describe("tpnsConTardio (incorporación tardía, C.04.2 2.3 y 2.4)", () => {
  const actuales = [
    { ficha: "b", nombreOficial: "Beto", eloSiembra: 2000, tpn: 1 },
    { ficha: "c", nombreOficial: "Cris", eloSiembra: 1700, tpn: 2 },
    { ficha: "a", nombreOficial: "Ana", eloSiembra: 1500, tpn: 3 },
  ];

  it("antes de emparejar la ronda 4, se le coloca por fuerza y se renumera", () => {
    expect(tpnsConTardio(actuales, j("x", "Xavi", 1800), 3).map((t) => [t.ficha, t.tpn])).toEqual([
      ["b", 1],
      ["x", 2],
      ["c", 3],
      ["a", 4],
    ]);
  });

  it("el más fuerte de todos pasa a ser el 1", () => {
    expect(tpnsConTardio(actuales, j("x", "Xavi", 2400), 1)[0]).toEqual({ ficha: "x", tpn: 1, eloSiembra: 2400 });
  });

  it("sin ELO, al final; con el mismo ELO, por nombre oficial", () => {
    expect(tpnsConTardio(actuales, j("x", "Xavi", null), 1).at(-1)).toEqual({ ficha: "x", tpn: 4, eloSiembra: null });
    expect(tpnsConTardio(actuales, j("x", "Bea", 1700), 1).map((t) => t.ficha)).toEqual(["b", "x", "c", "a"]);
  });

  it("emparejada la ronda 4, va al final aunque sea el más fuerte", () => {
    expect(tpnsConTardio(actuales, j("x", "Xavi", 2400), 4).map((t) => [t.ficha, t.tpn])).toEqual([
      ["b", 1],
      ["c", 2],
      ["a", 3],
      ["x", 4],
    ]);
  });

  it("con un orden guardado que no sigue el ELO, entra delante del primero más flojo que él y nadie más se mueve", () => {
    const raros = [
      { ficha: "a", nombreOficial: "Ana", eloSiembra: 1500, tpn: 1 },
      { ficha: "b", nombreOficial: "Beto", eloSiembra: 2000, tpn: 2 },
    ];
    expect(tpnsConTardio(raros, j("x", "Xavi", 1800), 1).map((t) => t.ficha)).toEqual(["x", "a", "b"]);
  });
});
