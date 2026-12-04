import { describe, expect, it } from "vitest";
import { avisoBajaEnOrden, avisosBajasEnOrden } from "./bajas-en-orden";

const fichas = new Map([
  ["a", { nombre: "Pérez, Ana", activo: true }],
  ["b", { nombre: "García, Luis", activo: false }],
  ["c", { nombre: "Soler, Marta", activo: false }],
]);

describe("avisoBajaEnOrden", () => {
  it("usa el texto acordado", () => {
    expect(avisoBajaEnOrden("García, Luis")).toBe(
      "Está en el orden de fuerza pero de baja: García, Luis. Reactívala desde su ficha si sigue en el club."
    );
  });
});

describe("avisosBajasEnOrden", () => {
  it("lista solo las fichas de baja, en el orden en que salen", () => {
    expect(avisosBajasEnOrden(["c", "a", "b"], fichas)).toEqual([
      avisoBajaEnOrden("Soler, Marta"),
      avisoBajaEnOrden("García, Luis"),
    ]);
  });

  it("sin bajas no dice nada", () => {
    expect(avisosBajasEnOrden(["a"], fichas)).toEqual([]);
  });

  it("una ficha que no conoce (recién creada) no es una baja", () => {
    expect(avisosBajasEnOrden(["nueva"], fichas)).toEqual([]);
  });

  it("no repite a la misma persona", () => {
    expect(avisosBajasEnOrden(["b", "b"], fichas)).toEqual([avisoBajaEnOrden("García, Luis")]);
  });

  it("no avisa de quien ya estaba en el orden de esta temporada (baja a mitad de temporada)", () => {
    expect(avisosBajasEnOrden(["b", "c"], fichas, new Set(["b"]))).toEqual([
      avisoBajaEnOrden("Soler, Marta"),
    ]);
  });
});
