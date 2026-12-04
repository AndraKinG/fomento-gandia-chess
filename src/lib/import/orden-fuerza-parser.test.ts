import { describe, expect, it } from "vitest";
import { parseOrdenFuerza } from "./orden-fuerza-parser";

describe("parseOrdenFuerza", () => {
  it("parsea lineas con ; y con tabulador", () => {
    const r = parseOrdenFuerza(
      "1; Perez Lopez, Ana; 11111111; 22222222\n2\tGarcia Ruiz, Luis\t33333333\t44444444"
    );
    expect(r.errores).toEqual([]);
    expect(r.filas).toEqual([
      { numero: 1, bisIndex: 0, nombre: "Perez Lopez, Ana", fideId: "11111111", fedaId: "22222222", eloOficial: null },
      { numero: 2, bisIndex: 0, nombre: "Garcia Ruiz, Luis", fideId: "33333333", fedaId: "44444444", eloOficial: null },
    ]);
  });
  it("soporta numeros bis, incluido 0bis (RGC art. 50.2)", () => {
    const r = parseOrdenFuerza("0bis; Vidal, Marc\n7bis; Imaginari, Pau; 55555555");
    expect(r.filas[0]).toMatchObject({ numero: 0, bisIndex: 1, nombre: "Vidal, Marc" });
    expect(r.filas[1]).toMatchObject({ numero: 7, bisIndex: 1, fideId: "55555555", fedaId: null });
  });
  it("ignora lineas vacias y reporta lineas invalidas con su numero", () => {
    const r = parseOrdenFuerza("1; Bien, Uno\n\nsin numero valido\n3; Bien, Tres");
    expect(r.filas).toHaveLength(2);
    expect(r.errores).toEqual([{ linea: 3, motivo: "Número de orden no reconocido" }]);
  });
  it("rechaza numeros duplicados", () => {
    const r = parseOrdenFuerza("4; Uno, A\n4; Dos, B");
    expect(r.errores).toEqual([{ linea: 2, motivo: "Número 4 duplicado" }]);
  });
  it("no marca un numero como visto si la linea se rechaza por falta de nombre", () => {
    const r = parseOrdenFuerza("5; \n5; Correcto, Nombre");
    expect(r.filas).toHaveLength(1);
    expect(r.errores).toEqual([{ linea: 1, motivo: "Falta el nombre" }]);
  });
  it("rechaza fide_id no numerico", () => {
    const r = parseOrdenFuerza("1; Nombre, X; 12a45");
    expect(r.filas).toHaveLength(0);
    expect(r.errores).toEqual([{ linea: 1, motivo: "ID federativo no numérico" }]);
  });
  it("rechaza feda_id no numerico", () => {
    const r = parseOrdenFuerza("1; Nombre, X; 12345; 55ab");
    expect(r.filas).toHaveLength(0);
    expect(r.errores).toEqual([{ linea: 1, motivo: "ID federativo no numérico" }]);
  });
  it("lee el ELO del orden de fuerza en la quinta columna, si la línea lo trae", () => {
    const r = parseOrdenFuerza(
      "1; Perez Lopez, Ana; 11111111; ; 2105\n2; Garcia Ruiz, Luis; ; ; \n3\tImaginari, Pau\t\t\t1850"
    );
    expect(r.errores).toEqual([]);
    expect(r.filas.map((f) => f.eloOficial)).toEqual([2105, null, 1850]);
    expect(r.filas[0]).toMatchObject({ fideId: "11111111", fedaId: null });
  });
  it("rechaza un ELO que no es un entero entre 0 y 3500", () => {
    const r = parseOrdenFuerza(
      "1; Nombre, X; ; ; 21a5\n2; Nombre, Y; ; ; 4000\n3; Nombre, Z; ; ; 1800.5"
    );
    expect(r.filas).toHaveLength(0);
    expect(r.errores).toEqual([
      { linea: 1, motivo: "ELO no válido (entero entre 0 y 3500)" },
      { linea: 2, motivo: "ELO no válido (entero entre 0 y 3500)" },
      { linea: 3, motivo: "ELO no válido (entero entre 0 y 3500)" },
    ]);
  });
});
