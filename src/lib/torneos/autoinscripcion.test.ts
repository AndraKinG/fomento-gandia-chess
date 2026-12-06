import { describe, expect, it } from "vitest";
import {
  DE_BAJA,
  desenlaceTrasEmpezar,
  mismasFichas,
  mostrarApuntarme,
  motivoParaNoApuntarse,
  NO_TIENE_FICHA,
  POR_PAREJAS_SOLO_JUNTA,
  SOLO_APP,
  YA_CERRADO,
  type ParaApuntarse,
} from "./autoinscripcion";

const BASE: ParaApuntarse = {
  miFicha: "joan",
  organizadoEn: "app",
  estadoTorneo: "inscripcion",
  hayRondas: false,
  fichaActiva: true,
  apuntar: true,
};

describe("motivoParaNoApuntarse", () => {
  it("un socio activo se apunta y se desapunta con la lista abierta", () => {
    expect(motivoParaNoApuntarse(BASE)).toBeNull();
    expect(motivoParaNoApuntarse({ ...BASE, apuntar: false })).toBeNull();
  });

  it("sin ficha vinculada no puede", () => {
    expect(motivoParaNoApuntarse({ ...BASE, miFicha: null })).toBe(NO_TIENE_FICHA);
    expect(motivoParaNoApuntarse({ ...BASE, miFicha: null, apuntar: false })).toBe(NO_TIENE_FICHA);
  });

  it("en un torneo de ChessPairings no se apunta ni se desapunta aquí", () => {
    expect(motivoParaNoApuntarse({ ...BASE, organizadoEn: "chesspairings" })).toBe(SOLO_APP);
    expect(motivoParaNoApuntarse({ ...BASE, organizadoEn: "chesspairings", apuntar: false })).toBe(
      SOLO_APP
    );
  });

  it("con el torneo en curso o terminado la lista está cerrada, para entrar y para salir", () => {
    for (const estadoTorneo of ["en_curso", "terminado"]) {
      expect(motivoParaNoApuntarse({ ...BASE, estadoTorneo })).toBe(YA_CERRADO);
      expect(motivoParaNoApuntarse({ ...BASE, estadoTorneo, apuntar: false })).toBe(YA_CERRADO);
    }
  });

  it("si ya hay rondas la lista está cerrada aunque el estado diga inscripción", () => {
    expect(motivoParaNoApuntarse({ ...BASE, hayRondas: true })).toBe(YA_CERRADO);
    expect(motivoParaNoApuntarse({ ...BASE, hayRondas: true, apuntar: false })).toBe(YA_CERRADO);
  });

  it("de baja no se apunta, pero sí puede desapuntarse", () => {
    expect(motivoParaNoApuntarse({ ...BASE, fichaActiva: false })).toBe(DE_BAJA);
    expect(motivoParaNoApuntarse({ ...BASE, fichaActiva: false, apuntar: false })).toBeNull();
  });
});

describe("mostrarApuntarme", () => {
  const vista = {
    miFicha: BASE.miFicha,
    organizadoEn: BASE.organizadoEn,
    estadoTorneo: BASE.estadoTorneo,
    hayRondas: false,
  };

  it("se enseña con ficha y la lista abierta (a quien está de baja también: con el motivo)", () => {
    expect(mostrarApuntarme(vista)).toBe(true);
  });

  it("no se enseña sin ficha, en ChessPairings, con el torneo empezado o con rondas", () => {
    expect(mostrarApuntarme({ ...vista, miFicha: null })).toBe(false);
    expect(mostrarApuntarme({ ...vista, organizadoEn: "chesspairings" })).toBe(false);
    expect(mostrarApuntarme({ ...vista, estadoTorneo: "en_curso" })).toBe(false);
    expect(mostrarApuntarme({ ...vista, hayRondas: true })).toBe(false);
  });

  it("no se enseña en un torneo por parejas: las parejas las forma la junta (0062)", () => {
    expect(mostrarApuntarme({ ...vista, porParejas: true })).toBe(false);
    expect(motivoParaNoApuntarse({ ...BASE, porParejas: true })).toBe(POR_PAREJAS_SOLO_JUNTA);
  });
});

describe("mismasFichas", () => {
  it("compara sin orden", () => {
    expect(mismasFichas(["a", "b"], ["b", "a"])).toBe(true);
    expect(mismasFichas([], [])).toBe(true);
  });
  it("una de más o de menos no es la misma lista", () => {
    expect(mismasFichas(["a", "b"], ["a", "b", "c"])).toBe(false);
    expect(mismasFichas(["a", "b", "c"], ["a", "b"])).toBe(false);
    expect(mismasFichas(["a", "b"], ["a", "c"])).toBe(false);
  });
});

describe("desenlaceTrasEmpezar", () => {
  const PARES = [{ blancas: "joan", negras: "miguel" }];

  it("si ha vuelto a inscripción sin ronda, lo hecho vale", () => {
    expect(desenlaceTrasEmpezar({ estadoTorneo: "inscripcion", ronda: null, pares: [] }, "joan")).toBe(
      "abierto"
    );
  });

  it("en curso sin ronda, o con la ronda sin partidas todavía, hay que esperar", () => {
    expect(desenlaceTrasEmpezar({ estadoTorneo: "en_curso", ronda: null, pares: [] }, "joan")).toBe(
      "esperar"
    );
    expect(
      desenlaceTrasEmpezar({ estadoTorneo: "en_curso", ronda: { descansa: null }, pares: [] }, "joan")
    ).toBe("esperar");
  });

  it("sale en la ronda con mesa (blancas o negras) o descansando", () => {
    const v = { estadoTorneo: "en_curso", ronda: { descansa: "ana" }, pares: PARES };
    expect(desenlaceTrasEmpezar(v, "joan")).toBe("dentro");
    expect(desenlaceTrasEmpezar(v, "miguel")).toBe("dentro");
    expect(desenlaceTrasEmpezar(v, "ana")).toBe("dentro");
  });

  it("si la junta cierra el torneo sin rondas, se ha quedado fuera", () => {
    expect(desenlaceTrasEmpezar({ estadoTorneo: "terminado", ronda: null, pares: [] }, "joan")).toBe(
      "fuera"
    );
  });

  it("con la ronda escrita y sin él, se ha quedado fuera", () => {
    expect(
      desenlaceTrasEmpezar({ estadoTorneo: "en_curso", ronda: { descansa: null }, pares: PARES }, "pepe")
    ).toBe("fuera");
  });
});
