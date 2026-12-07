import { describe, expect, it } from "vitest";
import { eloParaSembrar, modalidadDeCadencia } from "./modalidad";

describe("modalidadDeCadencia (FIDE, Leyes del Ajedrez, apéndices A y B)", () => {
  it("blitz: 10 minutos o menos contando 60 jugadas de incremento", () => {
    expect(modalidadDeCadencia(3, 2)).toBe("blitz");
    expect(modalidadDeCadencia(5, 3)).toBe("blitz");
    expect(modalidadDeCadencia(10, 0)).toBe("blitz");
  });

  it("rápidas: más de 10 y menos de 60", () => {
    expect(modalidadDeCadencia(10, 5)).toBe("rapidas");
    expect(modalidadDeCadencia(8, 3)).toBe("rapidas");
    expect(modalidadDeCadencia(15, 10)).toBe("rapidas");
    expect(modalidadDeCadencia(45, 14)).toBe("rapidas");
  });

  it("clásicas: 60 o más", () => {
    expect(modalidadDeCadencia(60, 0)).toBe("clasicas");
    expect(modalidadDeCadencia(50, 10)).toBe("clasicas");
    expect(modalidadDeCadencia(90, 30)).toBe("clasicas");
  });
});

describe("eloParaSembrar", () => {
  const todos = { eloFide: 2000, eloFideRapidas: 1900, eloFideBlitz: 1800, eloOtro: 1500, eloOficial: 1400 };

  it("usa el ELO FIDE de la modalidad del torneo", () => {
    expect(eloParaSembrar(todos, "clasicas")).toBe(2000);
    expect(eloParaSembrar(todos, "rapidas")).toBe(1900);
    expect(eloParaSembrar(todos, "blitz")).toBe(1800);
  });

  it("sin el de la modalidad, el de la más cercana y luego el de siempre", () => {
    const sinRapidas = { ...todos, eloFideRapidas: null };
    expect(eloParaSembrar(sinRapidas, "rapidas")).toBe(2000);
    const soloClasicas = { ...todos, eloFideRapidas: null, eloFideBlitz: null };
    expect(eloParaSembrar(soloClasicas, "blitz")).toBe(2000);
    const soloRapidas = { ...todos, eloFide: null, eloFideBlitz: null };
    expect(eloParaSembrar(soloRapidas, "blitz")).toBe(1900);
  });

  it("sin ningún FIDE, el estimado y después el del orden de fuerza", () => {
    const sinFide = { eloFide: null, eloFideRapidas: null, eloFideBlitz: null, eloOtro: 1500, eloOficial: 1400 };
    expect(eloParaSembrar(sinFide, "rapidas")).toBe(1500);
    expect(eloParaSembrar({ ...sinFide, eloOtro: null }, "blitz")).toBe(1400);
    expect(eloParaSembrar({ ...sinFide, eloOtro: null, eloOficial: null }, "clasicas")).toBeNull();
  });

  it("en clásicas no mira rápidas ni blitz: es el orden de siempre", () => {
    const soloRapidas = { eloFide: null, eloFideRapidas: 1900, eloFideBlitz: 1800, eloOtro: 1500, eloOficial: null };
    expect(eloParaSembrar(soloRapidas, "clasicas")).toBe(1500);
  });
});
