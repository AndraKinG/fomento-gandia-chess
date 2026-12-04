import { describe, expect, it } from "vitest";
import {
  equipoVisible,
  equipoVisiblePorId,
  equiposDePruebaDeLectura,
  equiposDelMismoMundo,
  faltaLaColumna,
  fichaEsDePrueba,
  ordenDelMismoMundo,
  veEquiposDePrueba,
} from "./equipos-de-prueba";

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

describe("equiposDePruebaDeLectura (lo que dice la base)", () => {
  it("con la lectura buena, los ids que vienen", () => {
    const s = equiposDePruebaDeLectura([{ id: "t9" }], null);
    expect(s).not.toBeNull();
    expect([...s!]).toEqual(["t9"]);
  });

  it("sin filas, ninguno de prueba", () => {
    expect(equiposDePruebaDeLectura(null, null)?.size).toBe(0);
  });

  it("ANTES DE LA 0055 (falta la columna): ninguno de prueba, que es lo que hay", () => {
    const sinColumna = { code: "42703", message: "column teams.de_prueba does not exist" };
    expect(equiposDePruebaDeLectura(null, sinColumna)?.size).toBe(0);
    expect(
      equiposDePruebaDeLectura(null, { code: "PGRST204", message: "Could not find the 'de_prueba' column" })?.size
    ).toBe(0);
    expect(
      equiposDePruebaDeLectura(null, { message: "Could not find the 'de_prueba' column of 'teams' in the schema cache" })?.size
    ).toBe(0);
  });

  it("cualquier otro error: NO SE SABE (null), nunca 'ninguno'", () => {
    expect(equiposDePruebaDeLectura(null, { code: "57014", message: "canceling statement due to statement timeout" })).toBeNull();
    expect(equiposDePruebaDeLectura(null, { message: "fetch failed" })).toBeNull();
  });
});

describe("faltaLaColumna", () => {
  it("solo el error de columna inexistente cuenta", () => {
    expect(faltaLaColumna({ code: "42703", message: "column teams.de_prueba does not exist" })).toBe(true);
    expect(faltaLaColumna({ code: "42P01", message: "relation does not exist" })).toBe(false);
    expect(faltaLaColumna(null)).toBe(false);
  });

  it("un 42703 de OTRA columna no es la 0055 sin aplicar: no se sabe (null)", () => {
    const otra = { code: "42703", message: "column teams.nombre_corto does not exist" };
    expect(faltaLaColumna(otra)).toBe(false);
    expect(faltaLaColumna({ code: "42703" })).toBe(false);
    expect(equiposDePruebaDeLectura(null, otra)).toBeNull();
  });
});

describe("equipoVisiblePorId", () => {
  const prueba = new Set(["tE"]);

  it("quien ve las pruebas lo ve todo, también sin saber cuáles son", () => {
    expect(equipoVisiblePorId("tE", prueba, true)).toBe(true);
    expect(equipoVisiblePorId("tE", null, true)).toBe(true);
  });

  it("un socio de verdad no ve el equipo de prueba, sí los demás", () => {
    expect(equipoVisiblePorId("tE", prueba, false)).toBe(false);
    expect(equipoVisiblePorId("tA", prueba, false)).toBe(true);
  });

  it("si no se sabe cuáles son de prueba, al socio no se le enseña nada (lado seguro)", () => {
    expect(equipoVisiblePorId("tA", null, false)).toBe(false);
  });

  it("sin id de equipo, tampoco", () => {
    expect(equipoVisiblePorId(null, prueba, false)).toBe(false);
    expect(equipoVisiblePorId(undefined, new Set(), false)).toBe(false);
  });
});

describe("el ensayo y lo de verdad no se mezclan", () => {
  const equipos = [{ id: "tA" }, { id: "tB" }, { id: "tE" }];
  const prueba = new Set(["tE"]);
  const filas = [
    { player_id: "p1", players: { de_prueba: false } },
    { player_id: "p2", players: [{ de_prueba: null }] },
    { player_id: "x1", players: { de_prueba: true } },
    { player_id: "p3", players: null },
  ];

  it("un equipo de verdad cuenta solo con los equipos de verdad", () => {
    expect(equiposDelMismoMundo(equipos, prueba, false).map((e) => e.id)).toEqual(["tA", "tB"]);
  });

  it("un equipo de prueba cuenta solo con los de prueba", () => {
    expect(equiposDelMismoMundo(equipos, prueba, true).map((e) => e.id)).toEqual(["tE"]);
  });

  it("el orden de un equipo de verdad no lleva fichas de prueba (sin dato = de verdad)", () => {
    expect(ordenDelMismoMundo(filas, false).map((f) => f.player_id)).toEqual(["p1", "p2", "p3"]);
  });

  it("el orden de un equipo de prueba lleva solo fichas de prueba", () => {
    expect(ordenDelMismoMundo(filas, true).map((f) => f.player_id)).toEqual(["x1"]);
  });

  it("fichaEsDePrueba lee el embed como objeto o como lista", () => {
    expect(fichaEsDePrueba({ de_prueba: true })).toBe(true);
    expect(fichaEsDePrueba([{ de_prueba: true }])).toBe(true);
    expect(fichaEsDePrueba([])).toBe(false);
    expect(fichaEsDePrueba(null)).toBe(false);
  });
});
