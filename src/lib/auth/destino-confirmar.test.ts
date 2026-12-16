import { describe, expect, it } from "vitest";
import { destinoTrasConfirmar } from "./destino-confirmar";

describe("destinoTrasConfirmar", () => {
  it("la recuperación con su `next` va a poner la contraseña", () => {
    expect(destinoTrasConfirmar("/nueva-contrasena", "recovery")).toBe("/nueva-contrasena");
  });

  it("la recuperación SIN `next` (correo del panel de Supabase) también", () => {
    expect(destinoTrasConfirmar(null, "recovery")).toBe("/nueva-contrasena");
  });

  it("confirmar el email sin `next` lleva a la app", () => {
    expect(destinoTrasConfirmar(null, "email")).toBe("/club");
  });

  it("una ruta de la app de socios se respeta", () => {
    expect(destinoTrasConfirmar("/club/jugar/torneos/abc", "email")).toBe("/club/jugar/torneos/abc");
  });

  describe("nunca lleva a otra web (redirect abierto)", () => {
    const intentos = [
      "//otra-web.com",
      "/\\otra-web.com",
      "/\t/otra-web.com",
      "https://otra-web.com",
      "/club//otra-web.com",
      "/club/\\otra-web.com",
      "javascript:alert(1)",
    ];
    for (const next of intentos) {
      it(`rechaza ${JSON.stringify(next)}`, () => {
        expect(destinoTrasConfirmar(next, "email")).toBe("/club");
        expect(destinoTrasConfirmar(next, "recovery")).toBe("/nueva-contrasena");
      });
    }
  });

  it("una ruta nuestra pero fuera de la lista tampoco vale", () => {
    expect(destinoTrasConfirmar("/login", "email")).toBe("/club");
  });
});
