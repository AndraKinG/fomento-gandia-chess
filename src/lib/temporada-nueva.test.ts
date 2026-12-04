import { describe, expect, it } from "vitest";
import {
  AVISO_FACV_ORDEN_VIEJO,
  AVISO_TEMPORADA_SIN_ORDEN,
  esOrdenDeOtraTemporada,
  filasDeVerdad,
  mismoOrden,
  nombreConfirmado,
  peticionRepetida,
  validarTemporadaNueva,
} from "./temporada-nueva";

describe("validarTemporadaNueva", () => {
  it("acepta nombre, id y fecha, y limpia los espacios del nombre", () => {
    expect(validarTemporadaNueva("  Interclubs   2027 ", 1517, "2027-01-09")).toEqual({
      datos: { nombre: "Interclubs 2027", calendarioIdFacv: 1517, inicio: "2027-01-09" },
    });
  });

  it("el id del calendario puede ir vacío (null)", () => {
    expect(validarTemporadaNueva("Interclubs 2027", null, "2027-01-09")).toEqual({
      datos: { nombre: "Interclubs 2027", calendarioIdFacv: null, inicio: "2027-01-09" },
    });
  });

  it("rechaza un nombre vacío o demasiado corto", () => {
    expect(validarTemporadaNueva("   ", null, "2027-01-09")).toHaveProperty("error");
    expect(validarTemporadaNueva("ab", null, "2027-01-09")).toHaveProperty("error");
  });

  it("rechaza un nombre larguísimo", () => {
    expect(validarTemporadaNueva("x".repeat(81), null, "2027-01-09")).toHaveProperty("error");
  });

  it("rechaza un id que no es un entero positivo", () => {
    expect(validarTemporadaNueva("Interclubs 2027", 0, "2027-01-09")).toHaveProperty("error");
    expect(validarTemporadaNueva("Interclubs 2027", -1, "2027-01-09")).toHaveProperty("error");
    expect(validarTemporadaNueva("Interclubs 2027", 1.5, "2027-01-09")).toHaveProperty("error");
    expect(validarTemporadaNueva("Interclubs 2027", Number.NaN, "2027-01-09")).toHaveProperty(
      "error"
    );
  });

  it("rechaza una fecha que no es YYYY-MM-DD o que no existe", () => {
    expect(validarTemporadaNueva("Interclubs 2027", null, "")).toHaveProperty("error");
    expect(validarTemporadaNueva("Interclubs 2027", null, "09/01/2027")).toHaveProperty("error");
    expect(validarTemporadaNueva("Interclubs 2027", null, "2027-02-30")).toHaveProperty("error");
    expect(validarTemporadaNueva("Interclubs 2027", null, "2027-13-01")).toHaveProperty("error");
  });

  it("no revienta con valores que no son del tipo esperado (la acción se puede llamar a mano)", () => {
    expect(
      validarTemporadaNueva(undefined as unknown as string, null, "2027-01-09")
    ).toHaveProperty("error");
    expect(
      validarTemporadaNueva("Interclubs 2027", "1517" as unknown as number, "2027-01-09")
    ).toHaveProperty("error");
    expect(
      validarTemporadaNueva("Interclubs 2027", null, 20270109 as unknown as string)
    ).toHaveProperty("error");
  });
});

describe("nombreConfirmado", () => {
  it("vale si se escribe el mismo nombre, sin mirar mayúsculas ni espacios de más", () => {
    expect(nombreConfirmado("Interclubs 2027", "Interclubs 2027")).toBe(true);
    expect(nombreConfirmado("Interclubs 2027", " interclubs  2027 ")).toBe(true);
  });

  it("no vale con otro nombre ni con el nombre vacío", () => {
    expect(nombreConfirmado("Interclubs 2027", "Interclubs 2026")).toBe(false);
    expect(nombreConfirmado("Interclubs 2027", "Interclubs")).toBe(false);
    expect(nombreConfirmado("", "")).toBe(false);
    expect(nombreConfirmado("   ", "   ")).toBe(false);
  });
});

describe("mismoOrden", () => {
  const viejo = [
    { player_id: "a", numero: 1, bis_index: 0 },
    { player_id: "b", numero: 2, bis_index: 0 },
    { player_id: "c", numero: 2, bis_index: 1 },
  ];

  it("igual: mismas personas en los mismos números, da igual el orden de las filas", () => {
    expect(mismoOrden([...viejo].reverse(), viejo)).toBe(true);
  });

  it("alguien en otro número ya no es igual", () => {
    expect(
      mismoOrden(
        [
          { player_id: "a", numero: 2, bis_index: 0 },
          { player_id: "b", numero: 1, bis_index: 0 },
          { player_id: "c", numero: 2, bis_index: 1 },
        ],
        viejo
      )
    ).toBe(false);
  });

  it("una persona de más o de menos ya no es igual", () => {
    expect(mismoOrden(viejo.slice(0, 2), viejo)).toBe(false);
    expect(mismoOrden([...viejo, { player_id: "d", numero: 3, bis_index: 0 }], viejo)).toBe(false);
  });

  it("dos órdenes vacíos no cuentan como repetidos (no hay nada que comparar)", () => {
    expect(mismoOrden([], [])).toBe(false);
  });

});

describe("filasDeVerdad", () => {
  it("quita las filas de fichas de prueba (ensayo, 0040) y deja las demás", () => {
    expect(
      filasDeVerdad([
        { player_id: "a", numero: 1, bis_index: 0, de_prueba: false },
        { player_id: "p", numero: 901, bis_index: 0, de_prueba: true },
        { player_id: "b", numero: 2, bis_index: 0, de_prueba: null },
        { player_id: "c", numero: 3, bis_index: 0 },
      ])
    ).toEqual([
      { player_id: "a", numero: 1, bis_index: 0 },
      { player_id: "b", numero: 2, bis_index: 0 },
      { player_id: "c", numero: 3, bis_index: 0 },
    ]);
  });
});

describe("esOrdenDeOtraTemporada", () => {
  const ordenDe2026 = [
    { player_id: "a", numero: 1, bis_index: 0 },
    { player_id: "b", numero: 2, bis_index: 0 },
  ];
  const ordenDe2025 = [
    { player_id: "x", numero: 1, bis_index: 0 },
    { player_id: "a", numero: 2, bis_index: 0 },
  ];

  it("la FACV enseña el de la temporada pasada: sí", () => {
    expect(esOrdenDeOtraTemporada([...ordenDe2026].reverse(), [ordenDe2026, ordenDe2025])).toBe(true);
  });

  it("vale con cualquiera de las anteriores, no solo la última", () => {
    expect(esOrdenDeOtraTemporada(ordenDe2025, [ordenDe2026, ordenDe2025])).toBe(true);
  });

  it("un orden nuevo (alguien cambia de número): no", () => {
    expect(
      esOrdenDeOtraTemporada(
        [
          { player_id: "b", numero: 1, bis_index: 0 },
          { player_id: "a", numero: 2, bis_index: 0 },
        ],
        [ordenDe2026, ordenDe2025]
      )
    ).toBe(false);
  });

  it("sin temporadas anteriores, o con órdenes vacíos: no", () => {
    expect(esOrdenDeOtraTemporada(ordenDe2026, [])).toBe(false);
    expect(esOrdenDeOtraTemporada(ordenDe2026, [[]])).toBe(false);
    expect(esOrdenDeOtraTemporada([], [[]])).toBe(false);
  });
});

describe("avisos del orden de la temporada pasada", () => {
  it("la sincronización dice que no ha importado nada", () => {
    expect(AVISO_FACV_ORDEN_VIEJO).toContain(
      "La FACV aún enseña el orden de la temporada pasada; no se ha importado nada"
    );
  });

  it("abrir temporada dice que está abierta, que el calendario vale y cuándo llega el orden", () => {
    expect(AVISO_TEMPORADA_SIN_ORDEN).toContain("temporada pasada");
    expect(AVISO_TEMPORADA_SIN_ORDEN).toContain("abierta");
    expect(AVISO_TEMPORADA_SIN_ORDEN).toContain("calendario");
    expect(AVISO_TEMPORADA_SIN_ORDEN).toContain("Sincronizar con la FACV");
  });
});

describe("peticionRepetida (doble toque en Abrir temporada)", () => {
  const ahora = new Date("2027-01-04T10:00:30Z");

  it("una temporada con ese nombre creada hace menos de un minuto: es la misma petición", () => {
    const t = { id: "t1", nombre: "Interclubs 2027", created_at: "2027-01-04T10:00:00Z" };
    expect(peticionRepetida([t], " interclubs  2027 ", ahora)).toEqual(t);
  });

  it("creada hace más de un minuto: no (eso es un nombre repetido, otro mensaje)", () => {
    const t = { id: "t1", nombre: "Interclubs 2027", created_at: "2027-01-04T09:58:00Z" };
    expect(peticionRepetida([t], "Interclubs 2027", ahora)).toBeNull();
  });

  it("con otro nombre: no", () => {
    const t = { id: "t1", nombre: "Interclubs 2026", created_at: "2027-01-04T10:00:00Z" };
    expect(peticionRepetida([t], "Interclubs 2027", ahora)).toBeNull();
  });

  it("una fecha que no se entiende: no", () => {
    const t = { id: "t1", nombre: "Interclubs 2027", created_at: "ayer" };
    expect(peticionRepetida([t], "Interclubs 2027", ahora)).toBeNull();
  });
});
