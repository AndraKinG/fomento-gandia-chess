import { describe, expect, it } from "vitest";
import {
  columnaDeEvento,
  esteEvento,
  filaDeEvento,
  leerEvento,
  urlDeEvento,
  yaTienesCoche,
} from "./evento";

const UUID = "3f2b8c1e-9a4d-4c7e-8b1a-2d5e6f7a8b9c";

describe("leerEvento", () => {
  it("acepta un torneo y una jornada con id uuid", () => {
    expect(leerEvento({ tipo: "torneo", id: UUID })).toEqual({ tipo: "torneo", id: UUID });
    expect(leerEvento({ tipo: "jornada", id: UUID })).toEqual({ tipo: "jornada", id: UUID });
  });

  it("descarta lo que no tiene forma de evento (viene del navegador)", () => {
    expect(leerEvento(null)).toBeNull();
    expect(leerEvento("torneo")).toBeNull();
    expect(leerEvento({ tipo: "reto", id: UUID })).toBeNull();
    expect(leerEvento({ tipo: "torneo", id: "no-es-un-uuid" })).toBeNull();
    expect(leerEvento({ tipo: "torneo", id: 42 })).toBeNull();
  });

  it("no arrastra campos de más", () => {
    expect(leerEvento({ tipo: "torneo", id: UUID, match_id: "x" })).toEqual({
      tipo: "torneo",
      id: UUID,
    });
  });
});

describe("columna y fila de cada evento", () => {
  it("el torneo va en tournament_id y la jornada en match_id", () => {
    expect(columnaDeEvento({ tipo: "torneo", id: UUID })).toBe("tournament_id");
    expect(columnaDeEvento({ tipo: "jornada", id: UUID })).toBe("match_id");
  });

  it("la fila rellena una columna y deja la otra a null (check de la 0010)", () => {
    expect(filaDeEvento({ tipo: "torneo", id: UUID })).toEqual({
      tournament_id: UUID,
      match_id: null,
    });
    expect(filaDeEvento({ tipo: "jornada", id: UUID })).toEqual({
      tournament_id: null,
      match_id: UUID,
    });
  });
});

describe("textos y enlaces", () => {
  it("los avisos de un torneo enlazan a su ficha", () => {
    expect(urlDeEvento({ tipo: "torneo", id: UUID })).toBe(`/club/torneos/facv/${UUID}`);
    expect(urlDeEvento({ tipo: "jornada", id: UUID })).toBe(`/club/jornadas/${UUID}`);
  });

  it("habla de 'este torneo' o de 'esta jornada'", () => {
    expect(esteEvento("torneo")).toBe("este torneo");
    expect(esteEvento("jornada")).toBe("esta jornada");
  });

  it("el doble clic al ofrecer coche se explica igual antes y después de la 0055", () => {
    expect(yaTienesCoche("torneo")).toBe("Ya tienes un coche ofrecido para este torneo.");
    expect(yaTienesCoche("jornada")).toBe("Ya tienes un coche ofrecido para esta jornada.");
  });
});
