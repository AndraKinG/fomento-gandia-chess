import { describe, expect, it } from "vitest";
import { motivoNoCambiarTableros, validarEdicionEquipo } from "./editar-equipo";

describe("validarEdicionEquipo", () => {
  it("acepta categoría, margen y tableros, y limpia espacios", () => {
    expect(
      validarEdicionEquipo({ categoria: "  1ª  Autonómica Sur ", margenElo: 200, numTableros: 8 })
    ).toEqual({ datos: { categoria: "1ª Autonómica Sur", margenElo: 200, numTableros: 8 } });
  });

  it("acepta un nombre nuevo y lo limpia", () => {
    expect(
      validarEdicionEquipo({
        nombre: " Fomento de  Gandia B ",
        categoria: "1ª Prov.",
        margenElo: null,
        numTableros: 4,
      })
    ).toEqual({
      datos: { nombre: "Fomento de Gandia B", categoria: "1ª Prov.", margenElo: null, numTableros: 4 },
    });
  });

  it("sin nombre (undefined) no lo cambia", () => {
    const r = validarEdicionEquipo({ categoria: "x", margenElo: null, numTableros: 8 });
    expect(r).toEqual({ datos: { categoria: "x", margenElo: null, numTableros: 8 } });
    expect("datos" in r && "nombre" in r.datos).toBe(false);
  });

  it("rechaza un nombre vacío si se manda", () => {
    expect(
      validarEdicionEquipo({ nombre: "   ", categoria: "x", margenElo: null, numTableros: 8 })
    ).toHaveProperty("error");
  });

  it("rechaza una categoría vacía o que no es texto", () => {
    expect(validarEdicionEquipo({ categoria: "  ", margenElo: null, numTableros: 8 })).toHaveProperty("error");
    expect(validarEdicionEquipo({ categoria: 3, margenElo: null, numTableros: 8 })).toHaveProperty("error");
  });

  it("rechaza textos larguísimos", () => {
    expect(
      validarEdicionEquipo({ categoria: "x".repeat(101), margenElo: null, numTableros: 8 })
    ).toHaveProperty("error");
    expect(
      validarEdicionEquipo({ nombre: "x".repeat(101), categoria: "x", margenElo: null, numTableros: 8 })
    ).toHaveProperty("error");
  });

  it("margen: null o entero razonable; 0 se guarda como sin margen", () => {
    expect(validarEdicionEquipo({ categoria: "x", margenElo: 100, numTableros: 8 })).toEqual({
      datos: { categoria: "x", margenElo: 100, numTableros: 8 },
    });
    expect(validarEdicionEquipo({ categoria: "x", margenElo: 0, numTableros: 8 })).toEqual({
      datos: { categoria: "x", margenElo: null, numTableros: 8 },
    });
    for (const malo of [-100, 12.5, 5000, Number.NaN, "100", undefined]) {
      expect(
        validarEdicionEquipo({ categoria: "x", margenElo: malo, numTableros: 8 })
      ).toHaveProperty("error");
    }
  });

  it("tableros: solo 4 u 8", () => {
    for (const malo of [0, 1, 6, 9, "8", null, undefined]) {
      expect(
        validarEdicionEquipo({ categoria: "x", margenElo: null, numTableros: malo })
      ).toHaveProperty("error");
    }
  });
});

describe("motivoNoCambiarTableros", () => {
  it("sin cambio de tableros, nada lo impide", () => {
    expect(
      motivoNoCambiarTableros({ actual: 8, nuevo: 8, publicadasDelEquipo: 3, publicadasDeLaTemporada: 5 })
    ).toBeNull();
  });

  it("con cambio y sin convocatorias publicadas, se puede", () => {
    expect(
      motivoNoCambiarTableros({ actual: 8, nuevo: 4, publicadasDelEquipo: 0, publicadasDeLaTemporada: 0 })
    ).toBeNull();
  });

  it("con convocatorias publicadas del propio equipo, no", () => {
    expect(
      motivoNoCambiarTableros({ actual: 8, nuevo: 4, publicadasDelEquipo: 1, publicadasDeLaTemporada: 1 })
    ).toMatch(/convocatoria publicada/);
  });

  it("con convocatorias publicadas de otro equipo de la temporada, tampoco (mueve los bloques)", () => {
    expect(
      motivoNoCambiarTableros({ actual: 8, nuevo: 4, publicadasDelEquipo: 0, publicadasDeLaTemporada: 2 })
    ).toMatch(/bloques/);
  });
});
