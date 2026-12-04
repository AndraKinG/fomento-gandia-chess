import { describe, expect, it } from "vitest";
import * as config from "./facv-config";
import {
  AVISO_SIN_CALENDARIO,
  CLUB_ID_FACV,
  idCalendarioFACV,
  parsearIdCalendario,
} from "./facv-config";
import { URL_OF_CLUB } from "./facv-orden-fuerza";
import { urlCalendarioFACV } from "./facv-calendario";

describe("FACV configuration URLs", () => {
  it("URL_OF_CLUB construye la URL correcta con CLUB_ID_FACV=56", () => {
    expect(URL_OF_CLUB).toBe(
      "https://www.facv.org/appwebfacv/public/staff/of_club/of_publico.php?id=56"
    );
  });

  it("CLUB_ID_FACV es 56 (Fomento Gandia)", () => {
    expect(CLUB_ID_FACV).toBe(56);
  });

  it("ya no hay id de calendario en código: nada puede caer al de 2026", () => {
    expect("TEMPORADA_ID_FACV" in config).toBe(false);
  });
});

describe("idCalendarioFACV", () => {
  it("usa el id guardado en la temporada", () => {
    expect(idCalendarioFACV({ calendario_id_facv: 1517 })).toBe(1517);
  });

  it("sin id en la temporada: null (NO se cae al de la temporada pasada)", () => {
    expect(idCalendarioFACV({ calendario_id_facv: null })).toBeNull();
  });

  it("sin temporada: null", () => {
    expect(idCalendarioFACV(null)).toBeNull();
  });

  it("un id que no es un entero positivo no vale: null", () => {
    expect(idCalendarioFACV({ calendario_id_facv: 0 })).toBeNull();
    expect(idCalendarioFACV({ calendario_id_facv: -3 })).toBeNull();
    expect(idCalendarioFACV({ calendario_id_facv: 12.5 })).toBeNull();
  });

  it("el aviso dice qué falta y dónde ponerlo", () => {
    expect(AVISO_SIN_CALENDARIO).toContain("Falta el id del calendario FACV");
    expect(AVISO_SIN_CALENDARIO).toContain("Admin → Equipos y capitanes");
  });
});

describe("urlCalendarioFACV", () => {
  it("pone el id pedido en la URL, con el resto de parámetros de siempre", () => {
    expect(urlCalendarioFACV(1517)).toBe(
      "https://www.facv.org/appwebfacv/public/staff/interclubs/calendario_publico.php?id=1517&modo=completo&sede_id=0&club_id=0&r=0"
    );
  });
});

describe("parsearIdCalendario", () => {
  it("vacío es null (sin dato: no se sincroniza el calendario)", () => {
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
