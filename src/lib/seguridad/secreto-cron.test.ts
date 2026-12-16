import { describe, expect, it } from "vitest";
import { cronAutorizado } from "./secreto-cron";

describe("cronAutorizado", () => {
  it("con el secreto correcto, entra", () => {
    expect(cronAutorizado("Bearer abc123", "abc123")).toBe(true);
  });

  it("con otro secreto, no entra", () => {
    expect(cronAutorizado("Bearer abc124", "abc123")).toBe(false);
  });

  it("sin la palabra Bearer, no entra", () => {
    expect(cronAutorizado("abc123", "abc123")).toBe(false);
  });

  it("sin cabecera, no entra", () => {
    expect(cronAutorizado(null, "abc123")).toBe(false);
  });

  it("sin secreto configurado, no entra nadie (ni con 'Bearer ' vacío)", () => {
    expect(cronAutorizado("Bearer ", undefined)).toBe(false);
    expect(cronAutorizado("Bearer ", "")).toBe(false);
  });

  it("con longitudes distintas no lanza, solo dice que no", () => {
    expect(cronAutorizado("Bearer x", "un-secreto-mucho-mas-largo")).toBe(false);
  });
});
