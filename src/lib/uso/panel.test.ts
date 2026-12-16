import { describe, expect, it } from "vitest";
import { alturasBarras, embudo, sinEntrarDesde, tendencia, tramos } from "./panel";

describe("embudo", () => {
  it("calcula el porcentaje sobre el primer paso, redondeado", () => {
    expect(embudo({ socios: 40, conCuenta: 19, entraron: 19, conAvisos: 6 }).map((p) => p.porcentaje)).toEqual([100, 48, 48, 15]);
  });
  it("con 0 socios todo es 0, sin NaN", () => {
    expect(embudo({ socios: 0, conCuenta: 0, entraron: 0, conAvisos: 0 }).every((p) => p.porcentaje === 0)).toBe(true);
  });
});

describe("sinEntrarDesde", () => {
  const cuentas = [
    { profileId: "a", nombre: "Ana" },
    { profileId: "b", nombre: "Bea" },
    { profileId: "c", nombre: "Carlos" },
  ];
  it("primero los nunca, luego de más a menos días", () => {
    const ultima = new Map([["a", "2026-12-15"], ["b", "2026-11-01"]]);
    expect(sinEntrarDesde(cuentas, ultima, "2026-12-16")).toEqual([
      { profileId: "c", nombre: "Carlos", diasSinEntrar: null },
      { profileId: "b", nombre: "Bea", diasSinEntrar: 45 },
    ]);
  });
  it("21 días justos no cuentan; 22 sí", () => {
    const ultima = new Map([["a", "2026-11-25"], ["b", "2026-11-24"], ["c", "2026-12-16"]]);
    expect(sinEntrarDesde(cuentas, ultima, "2026-12-16").map((x) => x.profileId)).toEqual(["b"]);
  });
  it("el empate se resuelve por nombre", () => {
    const ultima = new Map([["a", "2026-10-01"], ["b", "2026-10-01"]]);
    expect(sinEntrarDesde(cuentas.slice(0, 2).reverse(), ultima, "2026-12-16").map((x) => x.nombre)).toEqual(["Ana", "Bea"]);
  });
});

describe("tramos", () => {
  it("semana", () => {
    expect(tramos("2026-12-16", "semana")).toEqual({
      actual: { desde: "2026-12-14", hasta: "2026-12-16" },
      anterior: { desde: "2026-12-07", hasta: "2026-12-09" },
    });
  });
  it("mes", () => {
    expect(tramos("2026-12-16", "mes")).toEqual({
      actual: { desde: "2026-12-01", hasta: "2026-12-16" },
      anterior: { desde: "2026-11-01", hasta: "2026-11-16" },
    });
  });
  it("mes con el anterior más corto no se sale del mes", () => {
    expect(tramos("2027-03-31", "mes").anterior).toEqual({ desde: "2027-02-01", hasta: "2027-02-28" });
  });
  it("día", () => {
    expect(tramos("2026-12-16", "dia")).toEqual({
      actual: { desde: "2026-12-16", hasta: "2026-12-16" },
      anterior: { desde: "2026-12-15", hasta: "2026-12-15" },
    });
  });
});

describe("tendencia", () => {
  it("casos", () => {
    expect(tendencia(12, 8)).toEqual({ direccion: "sube", diferencia: 4, texto: "+4" });
    expect(tendencia(5, 9)).toEqual({ direccion: "baja", diferencia: -4, texto: "−4" });
    expect(tendencia(3, 3).direccion).toBe("igual");
    expect(tendencia(4, 0)).toEqual({ direccion: "nuevo", diferencia: 4, texto: "+4" });
    expect(tendencia(0, 0).direccion).toBe("igual");
  });
});

describe("alturasBarras", () => {
  it("el 0 se ve como raya de 2", () => {
    expect(alturasBarras([0, 5, 10], 100)).toEqual([2, 50, 100]);
  });
  it("sin dividir por 0", () => {
    expect(alturasBarras([0, 0], 100)).toEqual([2, 2]);
  });
});
