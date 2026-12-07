import { describe, expect, it } from "vitest";
import { MENSAJE_PARTIDA_ABIERTA, seAbrioUnaPartida } from "./partidas-de-mesas";

describe("seAbrioUnaPartida", () => {
  it("la clave de la 0064 que lo impide (23503) es una partida abierta entre medias", () => {
    expect(seAbrioUnaPartida({ code: "23503", message: "violates foreign key constraint" })).toBe(true);
  });

  it("cualquier otro error no lo es", () => {
    expect(seAbrioUnaPartida({ code: "42501", message: "permission denied" })).toBe(false);
    expect(seAbrioUnaPartida(null)).toBe(false);
  });

  it("el mensaje dice qué ha pasado y qué hacer", () => {
    expect(MENSAJE_PARTIDA_ABIERTA.ronda).toMatch(/acaba de empezar/);
    expect(MENSAJE_PARTIDA_ABIERTA.torneo).toMatch(/acaba de empezar/);
    expect(MENSAJE_PARTIDA_ABIERTA.mesas).toMatch(/acaba de abrir/);
  });
});
