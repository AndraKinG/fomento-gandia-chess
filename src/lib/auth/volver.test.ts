import { describe, expect, it } from "vitest";
import { rutaDeVuelta } from "./volver";

describe("rutaDeVuelta", () => {
  it("acepta rutas de la app de socios, con parámetros", () => {
    expect(rutaDeVuelta("/club/jugar/torneos/abc")).toBe("/club/jugar/torneos/abc");
    expect(rutaDeVuelta("/club/jugar/torneos/abc?ronda=2")).toBe("/club/jugar/torneos/abc?ronda=2");
    expect(rutaDeVuelta("/club")).toBe("/club");
  });

  it("rechaza lo que podría mandar fuera del club", () => {
    expect(rutaDeVuelta("https://malo.com")).toBeNull();
    expect(rutaDeVuelta("//malo.com")).toBeNull();
    expect(rutaDeVuelta("/club//malo.com")).toBeNull();
    expect(rutaDeVuelta("/club\\malo")).toBeNull();
    expect(rutaDeVuelta("/clubfalso")).toBeNull();
    expect(rutaDeVuelta("/login")).toBeNull();
    expect(rutaDeVuelta("/club/\nx")).toBeNull();
    expect(rutaDeVuelta("/club/" + "a".repeat(400))).toBeNull();
    expect(rutaDeVuelta(null)).toBeNull();
    expect(rutaDeVuelta(undefined)).toBeNull();
  });
});
