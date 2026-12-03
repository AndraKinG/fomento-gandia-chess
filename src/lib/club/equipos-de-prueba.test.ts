import { describe, expect, it } from "vitest";
import { equipoVisible, veEquiposDePrueba } from "./equipos-de-prueba";

describe("veEquiposDePrueba", () => {
  it("un socio normal NO ve los equipos de prueba", () => {
    expect(veEquiposDePrueba({ esAdmin: false, fichaDePrueba: false })).toBe(false);
  });

  it("un admin sí los ve", () => {
    expect(veEquiposDePrueba({ esAdmin: true, fichaDePrueba: false })).toBe(true);
  });

  it("una ficha de prueba sí los ve", () => {
    expect(veEquiposDePrueba({ esAdmin: false, fichaDePrueba: true })).toBe(true);
  });

  it("sin sesión, no", () => {
    expect(veEquiposDePrueba(null)).toBe(false);
    expect(veEquiposDePrueba(undefined)).toBe(false);
  });
});

describe("equipoVisible", () => {
  it("un equipo de verdad lo ve todo el mundo", () => {
    expect(equipoVisible({ de_prueba: false }, false)).toBe(true);
    expect(equipoVisible({ de_prueba: false }, true)).toBe(true);
  });

  it("un equipo de prueba solo quien puede verlos", () => {
    expect(equipoVisible({ de_prueba: true }, false)).toBe(false);
    expect(equipoVisible({ de_prueba: true }, true)).toBe(true);
  });

  it("sin dato del equipo se trata como de verdad (como antes de la 0055)", () => {
    expect(equipoVisible(null, false)).toBe(true);
    expect(equipoVisible({}, false)).toBe(true);
    expect(equipoVisible({ de_prueba: null }, false)).toBe(true);
  });
});
