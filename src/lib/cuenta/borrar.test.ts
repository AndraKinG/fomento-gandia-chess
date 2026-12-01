import { describe, expect, it } from "vitest";
import { avisoCuentaBorrada, confirmacionValida, esUltimoAdmin } from "./borrar";

describe("confirmacionValida", () => {
  it("acepta BORRAR tal cual", () => {
    expect(confirmacionValida("BORRAR")).toBe(true);
  });

  it("acepta minúsculas y espacios alrededor", () => {
    expect(confirmacionValida(" borrar ")).toBe(true);
  });

  it("rechaza vacío, a medias o con más palabras", () => {
    expect(confirmacionValida("")).toBe(false);
    expect(confirmacionValida("BORRA")).toBe(false);
    expect(confirmacionValida("borrar cuenta")).toBe(false);
  });
});

describe("esUltimoAdmin", () => {
  it("es el último si es el único admin", () => {
    expect(esUltimoAdmin("a", ["a"])).toBe(true);
  });

  it("no lo es si hay otro admin", () => {
    expect(esUltimoAdmin("a", ["a", "b"])).toBe(false);
  });

  it("no lo es si ni siquiera es admin", () => {
    expect(esUltimoAdmin("a", ["b"])).toBe(false);
  });

  it("el mismo id dos veces (por columna y por rol) sigue siendo uno solo", () => {
    expect(esUltimoAdmin("a", ["a", "a"])).toBe(true);
  });
});

describe("avisoCuentaBorrada", () => {
  it("con ficha: dice quién y lleva a su ficha", () => {
    expect(avisoCuentaBorrada("Pere Gómez Soler", "p1")).toEqual({
      titulo: "Un socio ha borrado su cuenta",
      cuerpo: "Pere Gómez Soler ha borrado su cuenta de la app. Su ficha sigue en el club.",
      url: "/club/socios/p1",
    });
  });

  it("sin ficha: no hay nombre que dar ni ficha a la que ir", () => {
    expect(avisoCuentaBorrada(null, null)).toEqual({
      titulo: "Un socio ha borrado su cuenta",
      cuerpo: "Una cuenta sin ficha vinculada se ha borrado de la app.",
      url: "/club/admin/roles",
    });
  });
});

