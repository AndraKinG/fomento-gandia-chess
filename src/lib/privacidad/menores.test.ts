import { describe, expect, it } from "vitest";
import { anoDeNacimientoFide, anteriorALaCasilla, edadSegunAno } from "./menores";

// Trozo con la misma forma que el perfil público de ratings.fide.com (datos inventados).
const fila = (contenido: string) => `
  <div class="profile-info-row ">
    <h5>B-Year</h5>
    <p class="profile-info-byear ">${contenido}</p>
  </div>
  <div class="profile-info-row ">
    <h5>Gender</h5>
    <p class="profile-info-sex ">Male</p>
  </div>`;

describe("anoDeNacimientoFide", () => {
  it("lee el año aunque lleve espacios detrás", () => {
    expect(anoDeNacimientoFide(fila("2012 "))).toBe(2012);
  });

  it("vacío o 0 es que no se sabe", () => {
    expect(anoDeNacimientoFide(fila(""))).toBeNull();
    expect(anoDeNacimientoFide(fila("0"))).toBeNull();
  });

  it("sin la fila (página rota o rediseñada) es que no se sabe", () => {
    expect(anoDeNacimientoFide("<html><title>FIDE Profile</title></html>")).toBeNull();
  });
});

describe("edadSegunAno", () => {
  const hoy = new Date("2026-12-09T12:00:00+01:00");

  it("quien este año cumple 13 o menos es menor de 14 seguro", () => {
    expect(edadSegunAno(2013, hoy)).toBe("menor");
    expect(edadSegunAno(2018, hoy)).toBe("menor");
  });

  it("quien este año cumple 14 es dudoso: hasta su cumpleaños tiene 13", () => {
    expect(edadSegunAno(2012, hoy)).toBe("dudoso");
  });

  it("quien este año cumple 15 o más tiene 14 seguro", () => {
    expect(edadSegunAno(2011, hoy)).toBe("mayor");
    expect(edadSegunAno(1975, hoy)).toBe("mayor");
  });

  it("al cambiar de año, el dudoso pasa a mayor", () => {
    expect(edadSegunAno(2012, new Date("2027-01-02T12:00:00+01:00"))).toBe("mayor");
  });

  it("sin año no se dice nada", () => {
    expect(edadSegunAno(null, hoy)).toBe("sin_dato");
  });
});

describe("anteriorALaCasilla", () => {
  it("las cuentas del día del cambio o de antes se revisan", () => {
    expect(anteriorALaCasilla("2026-12-01T20:00:00+01:00")).toBe(true);
    expect(anteriorALaCasilla("2026-09-15T10:00:00Z")).toBe(true);
  });

  it("las de después ya marcaron la casilla", () => {
    expect(anteriorALaCasilla("2026-12-02T00:00:00+01:00")).toBe(false);
    expect(anteriorALaCasilla("2026-12-05T09:00:00Z")).toBe(false);
  });
});
