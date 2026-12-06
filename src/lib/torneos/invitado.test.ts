import { describe, expect, it } from "vitest";
import { claveDeNombre, validarInvitado } from "./invitado";

describe("validarInvitado", () => {
  it("limpia espacios y acepta el ELO vacío como 'no se sabe'", () => {
    expect(validarInvitado("  Juan   Pérez  ", "")).toEqual({ nombre: "Juan Pérez", elo: null });
  });

  it("acepta un ELO entero", () => {
    expect(validarInvitado("Ana López", " 1850 ")).toEqual({ nombre: "Ana López", elo: 1850 });
  });

  it("rechaza un nombre corto, largo o sin letras", () => {
    expect(validarInvitado("Al", "")).toHaveProperty("error");
    expect(validarInvitado("x".repeat(81), "")).toHaveProperty("error");
    expect(validarInvitado("1234", "")).toHaveProperty("error");
  });

  it("rechaza un ELO que no es un entero o se sale del rango", () => {
    expect(validarInvitado("Ana López", "1850.5")).toHaveProperty("error");
    expect(validarInvitado("Ana López", "-5")).toHaveProperty("error");
    expect(validarInvitado("Ana López", "abc")).toHaveProperty("error");
    expect(validarInvitado("Ana López", "4000")).toHaveProperty("error");
  });
});

describe("claveDeNombre", () => {
  it("ignora tildes, mayúsculas, comas y el orden de las palabras", () => {
    expect(claveDeNombre("Pérez García, Juan")).toBe(claveDeNombre("juan perez garcia"));
  });

  it("distingue nombres distintos", () => {
    expect(claveDeNombre("Juan Pérez")).not.toBe(claveDeNombre("Juan Pérez García"));
  });
});
