import { describe, expect, it } from "vitest";
import { entraEnElClub } from "./vinculado";

describe("entraEnElClub", () => {
  it("sin sesión, no entra", () => {
    expect(entraEnElClub(null)).toBe(false);
  });

  it("con ficha aprobada, entra", () => {
    expect(entraEnElClub({ playerId: "ficha-1", esAdmin: false })).toBe(true);
  });

  it("cuenta sin ficha y sin admin, no entra", () => {
    expect(entraEnElClub({ playerId: null, esAdmin: false })).toBe(false);
  });

  it("admin sin ficha, entra", () => {
    expect(entraEnElClub({ playerId: null, esAdmin: true })).toBe(true);
  });
});
