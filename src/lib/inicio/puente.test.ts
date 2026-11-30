import { describe, expect, it } from "vitest";
import { ESCENA, avance, fotograma } from "./puente";

const MUESTRAS = Array.from({ length: 101 }, (_, i) => i / 100);

describe("avance", () => {
  it("vale 0 antes de su ventana y 1 después", () => {
    expect(avance(0.1, { inicio: 0.2, duracion: 0.2 })).toBe(0);
    expect(avance(0.5, { inicio: 0.2, duracion: 0.2 })).toBe(1);
  });

  it("crece sin retroceder dentro de la ventana", () => {
    const v = { inicio: 0.2, duracion: 0.4 };
    for (let i = 1; i < MUESTRAS.length; i++) {
      expect(avance(MUESTRAS[i], v)).toBeGreaterThanOrEqual(avance(MUESTRAS[i - 1], v));
    }
  });
});

describe("fotograma", () => {
  it("al principio no se ve nada: el puente aún no ha empezado", () => {
    const f = fotograma(0);
    expect(f.rey.opacidad).toBe(0);
    expect(f.tablero).toBe(0);
    expect(f.cables.every((c) => c === 0)).toBe(true);
    expect(f.fondo.every((p) => p.opacidad === 0)).toBe(true);
    expect(f.peones.every((p) => p.opacidad === 0)).toBe(true);
    expect(f.nombre).toBe(0);
  });

  it("al final todo está EXACTAMENTE en su sitio", () => {
    // Es el estado que se pinta quieto cuando no hay animación (reducir movimiento):
    // si no fuera exacto, el dibujo quieto saldría con piezas a medio llegar.
    const f = fotograma(1);
    expect(f.rey).toEqual({ y: 0, opacidad: 1 });
    expect(f.tablero).toBe(1);
    expect(f.cables.every((c) => c === 1)).toBe(true);
    expect(f.fondo.every((p) => p.y === 0 && p.opacidad === 1)).toBe(true);
    expect(f.peones.every((p) => p.y === 0 && p.opacidad === 1)).toBe(true);
    expect(f.nombre).toBe(1);
  });

  it("nada da marcha atrás al bajar: cada pieza solo avanza", () => {
    for (let i = 1; i < MUESTRAS.length; i++) {
      const a = fotograma(MUESTRAS[i - 1]);
      const b = fotograma(MUESTRAS[i]);
      expect(b.rey.opacidad).toBeGreaterThanOrEqual(a.rey.opacidad);
      expect(b.tablero).toBeGreaterThanOrEqual(a.tablero);
      b.cables.forEach((c, j) => expect(c).toBeGreaterThanOrEqual(a.cables[j]));
      b.peones.forEach((p, j) => expect(p.opacidad).toBeGreaterThanOrEqual(a.peones[j].opacidad));
    }
  });

  it("fuera de rango se queda en los extremos", () => {
    expect(fotograma(-0.5)).toEqual(fotograma(0));
    expect(fotograma(1.7)).toEqual(fotograma(1));
  });

  it("los cables se tienden desde la torre hacia fuera, como en una obra de verdad", () => {
    // A mitad del tendido, un cable cercano a la torre va siempre por delante de uno lejano.
    const f = fotograma(0.45);
    const distancia = ESCENA.cables.map((c) => Math.abs(c.x - ESCENA.ancla.x));
    for (let i = 0; i < ESCENA.cables.length; i++) {
      for (let j = 0; j < ESCENA.cables.length; j++) {
        if (distancia[i] < distancia[j]) expect(f.cables[i]).toBeGreaterThanOrEqual(f.cables[j]);
      }
    }
  });

  it("el orden de la obra: primero la torre, luego el tablero, luego los cables", () => {
    // El primer cable no empieza hasta que hay tablero donde atarlo.
    const p = MUESTRAS.find((m) => fotograma(m).cables.some((c) => c > 0))!;
    expect(fotograma(p).tablero).toBeGreaterThan(0.5);
    expect(fotograma(p).rey.opacidad).toBe(1);
  });
});

describe("ESCENA", () => {
  it("todo cabe en el dibujo", () => {
    for (const c of ESCENA.cables) {
      expect(c.x).toBeGreaterThan(0);
      expect(c.x).toBeLessThan(ESCENA.ancho);
    }
    for (const p of [...ESCENA.peones, ...ESCENA.fondo]) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x + p.lado).toBeLessThanOrEqual(ESCENA.ancho);
      expect(p.y + p.lado).toBeLessThanOrEqual(ESCENA.alto);
    }
  });

  it("los cables acaban en el tablero, a los dos lados de la torre", () => {
    expect(ESCENA.cables.some((c) => c.x < ESCENA.ancla.x)).toBe(true);
    expect(ESCENA.cables.some((c) => c.x > ESCENA.ancla.x)).toBe(true);
    for (const c of ESCENA.cables) {
      expect(c.x).toBeGreaterThanOrEqual(ESCENA.tablero.desde);
      expect(c.x).toBeLessThanOrEqual(ESCENA.tablero.hasta);
    }
  });
});
