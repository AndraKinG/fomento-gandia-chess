import { describe, expect, it } from "vitest";
import { podioDeChessPairings, podioDeTabla } from "./podio";

describe("podioDeTabla", () => {
  it("deja a la ficha de prueba en su puesto, sin nombre", () => {
    const nombres = new Map([
      ["a", { nombre: "García López, Ana", anonimo: false }],
      ["b", { nombre: "Test, Prueba", anonimo: true }],
      ["c", { nombre: "Pérez Ruiz, Luis", anonimo: false }],
    ]);
    const p = podioDeTabla(
      [
        { ficha: "a", puntos: 3 },
        { ficha: "b", puntos: 2 },
        { ficha: "c", puntos: 1 },
        { ficha: "d", puntos: 0 },
      ],
      nombres
    );
    expect(p).toHaveLength(3);
    expect(p[1]).toEqual({ puesto: 2, nombre: "Un jugador del club", puntos: 2 });
    expect(p[0].puesto).toBe(1);
  });
  it("ficha desconocida es anónima", () => {
    expect(podioDeTabla([{ ficha: "x", puntos: 1 }], new Map())[0].nombre).toBe("Un jugador del club");
  });
});

describe("podioDeChessPairings", () => {
  it("toma tres y respeta la posición", () => {
    const p = podioDeChessPairings(
      [1, 2, 3, 4].map((n) => ({ posicion: n, nombre: "Gómez Soler, Pau", puntos: 5 - n }))
    );
    expect(p.map((x) => x.puesto)).toEqual([1, 2, 3]);
  });
});
