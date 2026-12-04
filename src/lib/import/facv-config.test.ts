import { describe, expect, it } from "vitest";
import {
  CLUB_ID_FACV,
  TEMPORADA_ID_FACV,
  idCalendarioFACV,
  parsearIdCalendario,
} from "./facv-config";
import { URL_OF_CLUB } from "./facv-orden-fuerza";
import { URL_CALENDARIO, urlCalendarioFACV } from "./facv-calendario";

describe("FACV configuration URLs", () => {
  it("URL_OF_CLUB construye la URL correcta con CLUB_ID_FACV=56", () => {
    expect(URL_OF_CLUB).toBe(
      "https://www.facv.org/appwebfacv/public/staff/of_club/of_publico.php?id=56"
    );
  });

  it("URL_CALENDARIO contiene TEMPORADA_ID_FACV=1428", () => {
    expect(URL_CALENDARIO).toContain("id=1428");
  });

  it("CLUB_ID_FACV es 56 (Fomento Gandia)", () => {
    expect(CLUB_ID_FACV).toBe(56);
  });

  it("TEMPORADA_ID_FACV es 1428 (temporada actual)", () => {
    expect(TEMPORADA_ID_FACV).toBe(1428);
  });
});

describe("idCalendarioFACV", () => {
  it("usa el id guardado en la temporada", () => {
    expect(idCalendarioFACV({ calendario_id_facv: 1517 })).toBe(1517);
  });

  it("sin id en la temporada, cae al de código", () => {
    expect(idCalendarioFACV({ calendario_id_facv: null })).toBe(TEMPORADA_ID_FACV);
  });

  it("sin temporada, cae al de código", () => {
    expect(idCalendarioFACV(null)).toBe(TEMPORADA_ID_FACV);
  });

  it("un id que no es un entero positivo no vale: cae al de código", () => {
    expect(idCalendarioFACV({ calendario_id_facv: 0 })).toBe(TEMPORADA_ID_FACV);
    expect(idCalendarioFACV({ calendario_id_facv: -3 })).toBe(TEMPORADA_ID_FACV);
    expect(idCalendarioFACV({ calendario_id_facv: 12.5 })).toBe(TEMPORADA_ID_FACV);
  });
});

describe("urlCalendarioFACV", () => {
  it("pone el id pedido en la URL, con el resto de parámetros de siempre", () => {
    expect(urlCalendarioFACV(1517)).toBe(
      "https://www.facv.org/appwebfacv/public/staff/interclubs/calendario_publico.php?id=1517&modo=completo&sede_id=0&club_id=0&r=0"
    );
  });

  it("URL_CALENDARIO es la del id de código", () => {
    expect(URL_CALENDARIO).toBe(urlCalendarioFACV(TEMPORADA_ID_FACV));
  });
});

describe("parsearIdCalendario", () => {
  it("vacío es null (sin dato: se usa el de código)", () => {
    expect(parsearIdCalendario("")).toBeNull();
    expect(parsearIdCalendario("   ")).toBeNull();
  });

  it("un entero positivo vale, con espacios alrededor", () => {
    expect(parsearIdCalendario("1517")).toBe(1517);
    expect(parsearIdCalendario(" 1517 ")).toBe(1517);
  });

  it("acepta la URL entera del calendario y saca el id", () => {
    expect(
      parsearIdCalendario(
        "https://www.facv.org/appwebfacv/public/staff/interclubs/calendario_publico.php?id=1517&modo=completo"
      )
    ).toBe(1517);
  });

  it("lo demás no vale (undefined)", () => {
    expect(parsearIdCalendario("0")).toBeUndefined();
    expect(parsearIdCalendario("-5")).toBeUndefined();
    expect(parsearIdCalendario("15.5")).toBeUndefined();
    expect(parsearIdCalendario("abc")).toBeUndefined();
    expect(parsearIdCalendario("99999999999")).toBeUndefined();
  });
});
