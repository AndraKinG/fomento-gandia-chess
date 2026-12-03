import { describe, expect, it } from "vitest";
import {
  cambiosDeConvocatoria,
  etiquetaJornada,
  textoRetirada,
  textoYaNoConvocado,
  type Tablero,
} from "./avisos";

const t = (tablero: number, playerId: string): Tablero => ({ tablero, playerId });

describe("cambiosDeConvocatoria", () => {
  it("sin versión anterior (primera publicación), todos son nuevos", () => {
    expect(cambiosDeConvocatoria(null, [t(1, "a"), t(2, "b")])).toEqual({
      nuevos: ["a", "b"],
      cambiados: [],
      quitados: [],
      iguales: [],
    });
  });

  it("separa nuevos, cambiados de tablero, quitados e iguales", () => {
    const antes = [t(1, "a"), t(2, "b"), t(3, "c"), t(4, "d")];
    const ahora = [t(1, "a"), t(2, "c"), t(3, "e"), t(4, "d")];
    expect(cambiosDeConvocatoria(antes, ahora)).toEqual({
      nuevos: ["e"],
      cambiados: ["c"],
      quitados: ["b"],
      iguales: ["a", "d"],
    });
  });

  it("vaciar la convocatoria deja a todos como quitados", () => {
    expect(cambiosDeConvocatoria([t(1, "a"), t(2, "b")], [])).toEqual({
      nuevos: [],
      cambiados: [],
      quitados: ["a", "b"],
      iguales: [],
    });
  });

  it("misma convocatoria en otro orden de filas: todos iguales", () => {
    const r = cambiosDeConvocatoria([t(2, "b"), t(1, "a")], [t(1, "a"), t(2, "b")]);
    expect(r.iguales.sort()).toEqual(["a", "b"]);
    expect([...r.nuevos, ...r.cambiados, ...r.quitados]).toEqual([]);
  });

  it("dos jugadores que se intercambian el tablero son cambiados los dos", () => {
    const r = cambiosDeConvocatoria([t(1, "a"), t(2, "b")], [t(1, "b"), t(2, "a")]);
    expect(r.cambiados.sort()).toEqual(["a", "b"]);
    expect(r.iguales).toEqual([]);
  });
});

describe("textos de los avisos", () => {
  const jornada = etiquetaJornada({
    equipoNombre: "Fomento de Gandia B",
    esLocal: false,
    rival: "Alzira",
    fechaTexto: "09 de enero",
  });

  it("etiqueta de la jornada", () => {
    expect(jornada).toBe("Fomento de Gandia B @ Alzira (09 de enero)");
    expect(
      etiquetaJornada({ equipoNombre: "Fomento de Gandia", esLocal: true, rival: "Ontinyent", fechaTexto: null })
    ).toBe("Fomento de Gandia vs Ontinyent");
  });

  it("retirada y ya no convocado", () => {
    expect(textoRetirada(jornada)).toBe(
      "La convocatoria de Fomento de Gandia B @ Alzira (09 de enero) se ha retirado; el capitán publicará otra."
    );
    expect(textoYaNoConvocado(jornada)).toBe("Ya no estás convocado para Fomento de Gandia B @ Alzira (09 de enero).");
  });
});
