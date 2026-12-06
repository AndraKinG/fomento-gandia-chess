import { describe, expect, it } from "vitest";
import { motivoParaNoVincular } from "./vinculo-directo";

const CUENTA = { id: "u1", player_id: null };
const FICHA = { id: "p1", activo: true, de_prueba: false, invitado: false };
const BIEN = { cuenta: CUENTA, ficha: FICHA, otraCuenta: false, otraSolicitud: false };

describe("motivoParaNoVincular", () => {
  it("una cuenta sin ficha y una ficha libre de socio: se puede", () => {
    expect(motivoParaNoVincular(BIEN)).toBeNull();
    // Una ficha con `activo` sin rellenar (las antiguas) cuenta como activa.
    expect(motivoParaNoVincular({ ...BIEN, ficha: { ...FICHA, activo: null } })).toBeNull();
  });

  it("no se pisa una cuenta que ya tiene ficha", () => {
    expect(motivoParaNoVincular({ ...BIEN, cuenta: { id: "u1", player_id: "p9" } })).toMatch(/ya tiene ficha/);
  });

  it("ni fichas de prueba, ni de invitados, ni de baja", () => {
    expect(motivoParaNoVincular({ ...BIEN, ficha: { ...FICHA, de_prueba: true } })).toMatch(/pruebas/);
    expect(motivoParaNoVincular({ ...BIEN, ficha: { ...FICHA, invitado: true } })).toMatch(/invitado/);
    expect(motivoParaNoVincular({ ...BIEN, ficha: { ...FICHA, activo: false } })).toMatch(/baja/);
  });

  it("ni la ficha de otra cuenta, ni una que otro ha pedido", () => {
    expect(motivoParaNoVincular({ ...BIEN, otraCuenta: true })).toMatch(/otra cuenta/);
    expect(motivoParaNoVincular({ ...BIEN, otraSolicitud: true })).toMatch(/resuelve primero/);
  });

  it("lo que ya no existe se dice", () => {
    expect(motivoParaNoVincular({ ...BIEN, cuenta: null })).toMatch(/cuenta ya no existe/);
    expect(motivoParaNoVincular({ ...BIEN, ficha: null })).toMatch(/ficha ya no existe/);
  });
});
