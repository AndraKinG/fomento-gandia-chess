import { describe, expect, it } from "vitest";
import { enlaceMapa, leerSede, SEDE_MAX } from "./sede";

describe("leerSede", () => {
  it("recorta espacios y junta los de dentro", () => {
    expect(leerSede("  Casa de Cultura,   C/ Mayor 3  ")).toEqual({
      sede: "Casa de Cultura, C/ Mayor 3",
    });
  });

  it("vacío o solo espacios es quitar la sede (null)", () => {
    expect(leerSede("")).toEqual({ sede: null });
    expect(leerSede("   ")).toEqual({ sede: null });
  });

  it("lo que no es texto no se acepta", () => {
    expect(leerSede(42)).toEqual({ error: "La sede no es válida." });
    expect(leerSede(null)).toEqual({ error: "La sede no es válida." });
  });

  it(`más de ${SEDE_MAX} caracteres, no`, () => {
    expect(leerSede("a".repeat(SEDE_MAX))).toEqual({ sede: "a".repeat(SEDE_MAX) });
    expect(leerSede("a".repeat(SEDE_MAX + 1))).toEqual({
      error: `La sede es demasiado larga (máximo ${SEDE_MAX} caracteres).`,
    });
  });
});

describe("enlaceMapa", () => {
  it("búsqueda de Google Maps con la sede codificada", () => {
    expect(enlaceMapa("Club d'Escacs Alzira, C/ Sant Roc 5")).toBe(
      "https://www.google.com/maps/search/?api=1&query=Club%20d'Escacs%20Alzira%2C%20C%2F%20Sant%20Roc%205"
    );
  });

  it("no deja colar otro parámetro", () => {
    expect(enlaceMapa("a&b=c#d")).toBe(
      "https://www.google.com/maps/search/?api=1&query=a%26b%3Dc%23d"
    );
  });
});
