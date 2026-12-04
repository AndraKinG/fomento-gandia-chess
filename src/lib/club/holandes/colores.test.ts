import { describe, expect, it } from "vitest";
import { asignarColores, preferencia } from "./colores";
import type { Color, JugadorHolandes } from "./tipos";

const B: Color = "blancas";
const N: Color = "negras";
const j = (ficha: string, tpn: number, colores: Color[], puntos = 0): JugadorHolandes => ({
  ficha,
  tpn,
  puntos,
  rivales: [],
  colores,
  haTenidoBye: false,
  flotantes: [],
});

describe("preferencia (Art. 1.7)", () => {
  it("sin partidas no hay preferencia", () => {
    expect(preferencia(j("a", 1, []))).toEqual({ color: null, fuerza: null });
  });
  it("dos iguales seguidas: absoluta por el contrario", () => {
    expect(preferencia(j("a", 1, [B, B]))).toEqual({ color: N, fuerza: "absoluta" });
    expect(preferencia(j("a", 1, [N, N]))).toEqual({ color: B, fuerza: "absoluta" });
  });
  it("diferencia +1: fuerte por negras", () => {
    expect(preferencia(j("a", 1, [B, N, B]))).toEqual({ color: N, fuerza: "fuerte" });
  });
  it("diferencia -1: fuerte por blancas", () => {
    expect(preferencia(j("a", 1, [N, B, N]))).toEqual({ color: B, fuerza: "fuerte" });
    expect(preferencia(j("a", 1, [N]))).toEqual({ color: B, fuerza: "fuerte" });
  });
  it("diferencia 0: suave, alternando desde la última", () => {
    expect(preferencia(j("a", 1, [B, N]))).toEqual({ color: B, fuerza: "suave" });
    expect(preferencia(j("a", 1, [N, B]))).toEqual({ color: N, fuerza: "suave" });
  });
  it("diferencia -2: absoluta por blancas", () => {
    expect(preferencia(j("a", 1, [N, N, B, N]))).toEqual({ color: B, fuerza: "absoluta" });
  });
  it("diferencia +2: absoluta por negras", () => {
    expect(preferencia(j("a", 1, [B, B, N, B]))).toEqual({ color: N, fuerza: "absoluta" });
  });
});

describe("asignarColores (Art. 5.2)", () => {
  it("5.2.1: preferencias compatibles", () => {
    expect(asignarColores(j("a", 1, [N]), j("b", 2, [B]), B)).toEqual({ blancas: "a", negras: "b" });
    expect(asignarColores(j("a", 1, [B]), j("b", 2, [N]), B)).toEqual({ blancas: "b", negras: "a" });
  });
  it("5.2.1: si solo uno tiene preferencia, se le da", () => {
    expect(asignarColores(j("a", 1, []), j("b", 2, [B]), B)).toEqual({ blancas: "a", negras: "b" });
    expect(asignarColores(j("a", 1, [B]), j("b", 2, []), B)).toEqual({ blancas: "b", negras: "a" });
  });
  it("5.2.2: gana la preferencia más fuerte", () => {
    // a absoluta por negras, b fuerte por negras
    expect(asignarColores(j("a", 1, [B, B]), j("b", 2, [B]), B)).toEqual({ blancas: "b", negras: "a" });
    // a suave por negras ([N,B]), b fuerte por negras ([B]): gana b
    expect(asignarColores(j("a", 1, [N, B]), j("b", 2, [B]), B)).toEqual({ blancas: "a", negras: "b" });
  });
  it("5.2.2: dos absolutas, gana la diferencia más ancha", () => {
    const a = j("a", 1, [B, N, B, B]); // +2
    const b = j("b", 2, [B, B, N, B, B]); // +3
    expect(asignarColores(a, b, B)).toEqual({ blancas: "a", negras: "b" });
    expect(asignarColores(b, a, B)).toEqual({ blancas: "a", negras: "b" });
  });
  it("5.2.3: alterna desde la última ronda con colores distintos", () => {
    // Los dos quieren blancas (suave). Ronda 2: a blancas, b negras -> ahora a negras, b blancas.
    const a = j("a", 1, [N, B, B, N]);
    const b = j("b", 2, [B, N, B, N]);
    expect(preferencia(a)).toEqual({ color: B, fuerza: "suave" });
    expect(preferencia(b)).toEqual({ color: B, fuerza: "suave" });
    expect(asignarColores(a, b, B)).toEqual({ blancas: "b", negras: "a" });
    expect(asignarColores(b, a, B)).toEqual({ blancas: "b", negras: "a" });
  });
  it("5.2.3: historias de distinta longitud se alinean por el final (C.04.2 3.4)", () => {
    // Desde el final: B/B, N/N, nunca distintos -> 5.2.4: el mejor clasificado (a) lleva negras.
    const a = j("a", 1, [B, N, N, B], 2);
    const b = j("b", 2, [N, B], 1);
    expect(preferencia(a)).toEqual({ color: N, fuerza: "suave" });
    expect(preferencia(b)).toEqual({ color: N, fuerza: "suave" });
    expect(asignarColores(a, b, B)).toEqual({ blancas: "b", negras: "a" });
    expect(asignarColores(b, a, B)).toEqual({ blancas: "b", negras: "a" });
  });
  it("5.2.4: sin ronda con colores distintos, gana el mejor clasificado", () => {
    const a = j("a", 5, [B, N], 1);
    const b = j("b", 3, [B, N], 1);
    // ambos suaves por blancas, misma historia, mismos puntos: menor TPN
    expect(asignarColores(a, b, B)).toEqual({ blancas: "b", negras: "a" });
    // más puntos manda sobre el TPN
    const c = j("c", 9, [B, N], 2);
    expect(asignarColores(b, c, B)).toEqual({ blancas: "c", negras: "b" });
  });
  it("5.2.5: ronda 1, TPN impar del mejor clasificado lleva el color inicial", () => {
    expect(asignarColores(j("a", 1, []), j("d", 4, []), B)).toEqual({ blancas: "a", negras: "d" });
    expect(asignarColores(j("d", 4, []), j("a", 1, []), B)).toEqual({ blancas: "a", negras: "d" });
    expect(asignarColores(j("b", 2, []), j("e", 5, []), B)).toEqual({ blancas: "e", negras: "b" });
    expect(asignarColores(j("a", 1, []), j("d", 4, []), N)).toEqual({ blancas: "d", negras: "a" });
  });
});
