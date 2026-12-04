import { describe, expect, it } from "vitest";
import {
  cambiosDeConvocatoria,
  convocadosDeTableros,
  etiquetaJornada,
  faltaColumnaConvocadosAnteriores,
  quitadosAlRepublicar,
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

describe("quitadosAlRepublicar", () => {
  it("sin versión anterior (null, primera publicación) no se avisa a nadie", () => {
    expect(quitadosAlRepublicar(null, [t(1, "a"), t(2, "b")])).toEqual([]);
    expect(quitadosAlRepublicar(undefined, [t(1, "a")])).toEqual([]);
  });

  it("con la misma gente (aunque cambie de tablero) no hay quitados", () => {
    expect(quitadosAlRepublicar(["a", "b"], [t(1, "b"), t(2, "a")])).toEqual([]);
  });

  it("uno quitado", () => {
    expect(quitadosAlRepublicar(["a", "b", "c"], [t(1, "a"), t(2, "c")])).toEqual(["b"]);
  });

  it("uno quitado y otro nuevo: solo el quitado", () => {
    expect(quitadosAlRepublicar(["a", "b"], [t(1, "a"), t(2, "x")])).toEqual(["b"]);
  });

  it("repetidos en la lista anterior salen una sola vez", () => {
    expect(quitadosAlRepublicar(["b", "a", "b", "c", "c"], [t(1, "a")])).toEqual(["b", "c"]);
  });

  it("vaciar del todo la anterior (lista vacía) no avisa a nadie", () => {
    expect(quitadosAlRepublicar([], [t(1, "a")])).toEqual([]);
  });
});

describe("convocadosDeTableros", () => {
  it("quita vacíos y repetidos, en orden de aparición", () => {
    expect(
      convocadosDeTableros([{ player_id: "a" }, { player_id: null }, { player_id: "b" }, { player_id: "a" }, {}])
    ).toEqual(["a", "b"]);
    expect(convocadosDeTableros(null)).toEqual([]);
  });
});

describe("faltaColumnaConvocadosAnteriores", () => {
  it("reconoce 42703 y PGRST204 que nombran la columna", () => {
    expect(
      faltaColumnaConvocadosAnteriores({
        code: "42703",
        message: 'column lineups.convocados_anteriores does not exist',
      })
    ).toBe(true);
    expect(
      faltaColumnaConvocadosAnteriores({
        code: "PGRST204",
        message: "Could not find the 'convocados_anteriores' column of 'lineups' in the schema cache",
      })
    ).toBe(true);
  });

  it("no se traga errores de otra columna ni otros errores", () => {
    expect(faltaColumnaConvocadosAnteriores({ code: "42703", message: "column lineups.otra does not exist" })).toBe(false);
    expect(faltaColumnaConvocadosAnteriores({ code: "P0001", message: "convocados_anteriores solo lo escribe el servidor" })).toBe(false);
    expect(faltaColumnaConvocadosAnteriores(null)).toBe(false);
  });
});
