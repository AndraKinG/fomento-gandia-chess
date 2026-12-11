import { afterEach, describe, expect, it } from "vitest";
import { guardarLocal, leerLocal } from "./almacen-local";

type ConAlmacen = { window?: { localStorage: unknown } };
const global = globalThis as unknown as ConAlmacen;

afterEach(() => {
  delete global.window;
});

describe("almacén local a prueba de navegadores que lo prohíben", () => {
  it("lee y guarda cuando el navegador deja", () => {
    const datos = new Map<string, string>();
    global.window = {
      localStorage: {
        getItem: (k: string) => datos.get(k) ?? null,
        setItem: (k: string, v: string) => void datos.set(k, v),
      },
    };
    expect(leerLocal("tema")).toBeNull();
    expect(guardarLocal("tema", "oscuro")).toBe(true);
    expect(leerLocal("tema")).toBe("oscuro");
  });

  it("si el navegador prohíbe el almacenamiento, no rompe: lee null y no guarda", () => {
    // Lo que hace Chrome en Android con los datos de sitios bloqueados: ACCEDER a
    // `window.localStorage` ya lanza, antes de llamar a getItem (2026-12-11).
    global.window = {} as { localStorage: unknown };
    Object.defineProperty(global.window, "localStorage", {
      get() {
        throw new DOMException("Access is denied for this document.", "SecurityError");
      },
    });
    expect(leerLocal("tema")).toBeNull();
    expect(guardarLocal("tema", "oscuro")).toBe(false);
  });

  it("si getItem o setItem lanzan (cuota llena, modo privado), tampoco rompe", () => {
    global.window = {
      localStorage: {
        getItem: () => {
          throw new Error("no");
        },
        setItem: () => {
          throw new DOMException("QuotaExceededError");
        },
      },
    };
    expect(leerLocal("tema")).toBeNull();
    expect(guardarLocal("tema", "oscuro")).toBe(false);
  });

  it("en el servidor (sin window) devuelve null y no guarda", () => {
    expect(leerLocal("tema")).toBeNull();
    expect(guardarLocal("tema", "claro")).toBe(false);
  });
});
