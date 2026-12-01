import { describe, expect, it } from "vitest";
import {
  generarSlug,
  inicioDelDiaMadrid,
  LIMITES,
  nombrePublico,
  parrafos,
  validarRedaccion,
} from "./texto";

describe("nombrePublico", () => {
  it("pasa 'Apellidos, Nombre' a 'Nombre Apellidos'", () => {
    expect(nombrePublico("GARCIA LOPEZ, PAU")).toBe("Pau Garcia Lopez");
    expect(nombrePublico("Martínez Ribes, Joan")).toBe("Joan Martínez Ribes");
  });
  it("sin coma se deja como está", () => {
    expect(nombrePublico("Joan Martínez Ribes")).toBe("Joan Martínez Ribes");
  });
  it("partículas en minúscula salvo la primera palabra", () => {
    expect(nombrePublico("DE LA TORRE, ANA MARIA")).toBe("Ana Maria de la Torre");
  });
  it("aguanta espacios de más", () => {
    expect(nombrePublico("  ruiz ,  luis ")).toBe("Luis Ruiz");
  });
});

describe("generarSlug", () => {
  it("quita signos y pone el id corto", () => {
    expect(generarSlug("¡Victoria del A en Alzira!", "3f2a9c10-aaaa-bbbb-cccc-000000000000")).toBe(
      "victoria-del-a-en-alzira-3f2a9c10"
    );
  });
  it("quita tildes y la eñe", () => {
    expect(generarSlug("Ñandú y ÁGUILA", "abcdef12-0000-0000-0000-000000000000")).toBe(
      "nandu-y-aguila-abcdef12"
    );
  });
  it("corta el título a 60", () => {
    expect(
      generarSlug("x".repeat(200), "abcdef12-0000-0000-0000-000000000000").length
    ).toBeLessThanOrEqual(69);
  });
});

describe("parrafos", () => {
  it("separa por líneas en blanco y descarta vacíos", () => {
    expect(parrafos("Uno.\n\nDos\ncon salto.\n\n\n  \nTres.")).toEqual([
      "Uno.",
      "Dos\ncon salto.",
      "Tres.",
    ]);
  });
  it("no toca el HTML (lo escapa React al pintar)", () => {
    expect(parrafos("Hola <script>alert(1)</script>")).toEqual([
      "Hola <script>alert(1)</script>",
    ]);
  });
});

describe("validarRedaccion", () => {
  it("recorta y descarta campos sobrantes", () => {
    expect(validarRedaccion({ titulo: " T ", entradilla: "E", cuerpo: "C", sobra: 1 })).toEqual({
      titulo: "T",
      entradilla: "E",
      cuerpo: "C",
    });
  });
  it("rechaza vacíos, pasados de límite y no-objetos", () => {
    expect(validarRedaccion({ titulo: "", entradilla: "E", cuerpo: "C" })).toBeNull();
    expect(
      validarRedaccion({ titulo: "x".repeat(LIMITES.titulo + 1), entradilla: "E", cuerpo: "C" })
    ).toBeNull();
    expect(validarRedaccion("no")).toBeNull();
  });
});

describe("inicioDelDiaMadrid", () => {
  it("invierno UTC+1", () => {
    expect(inicioDelDiaMadrid(new Date("2026-12-01T23:30:00Z")).toISOString()).toBe(
      "2026-12-01T23:00:00.000Z"
    );
    expect(inicioDelDiaMadrid(new Date("2026-12-01T22:59:00Z")).toISOString()).toBe(
      "2026-11-30T23:00:00.000Z"
    );
  });
  it("verano UTC+2", () => {
    expect(inicioDelDiaMadrid(new Date("2026-07-10T10:00:00Z")).toISOString()).toBe(
      "2026-07-09T22:00:00.000Z"
    );
  });
});
