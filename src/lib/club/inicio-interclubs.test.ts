import { describe, expect, it } from "vitest";
import { convocatoriaMasProxima, jornadasDelSocio, textoConvocado } from "./inicio-interclubs";

describe("jornadasDelSocio", () => {
  const jornadas = [
    { id: "m1", team_id: "A" },
    { id: "m2", team_id: "B" },
    { id: "m3", team_id: "A" },
  ];

  it("si el socio está en el orden de la temporada, se queda con las de esos equipos", () => {
    expect(jornadasDelSocio(jornadas, new Set(["A"])).map((j) => j.id)).toEqual(["m1", "m3"]);
  });

  it("si no está en ningún orden, la del club entera", () => {
    expect(jornadasDelSocio(jornadas, new Set()).map((j) => j.id)).toEqual(["m1", "m2", "m3"]);
  });

  it("si sus equipos no tienen jornadas próximas (orden viejo), cae a las del club", () => {
    expect(jornadasDelSocio(jornadas, new Set(["X"])).map((j) => j.id)).toEqual([
      "m1",
      "m2",
      "m3",
    ]);
  });

  it("respeta el orden de llegada (ya viene por fecha)", () => {
    expect(jornadasDelSocio(jornadas, new Set(["A", "B"])).map((j) => j.id)).toEqual([
      "m1",
      "m2",
      "m3",
    ]);
  });
});

describe("convocatoriaMasProxima", () => {
  const ahora = "2027-01-05T10:00:00Z";
  const base = { tablero: 3, equipo: "Fomento de Gandia B", de_prueba: false };

  it("elige la convocatoria futura más cercana", () => {
    const r = convocatoriaMasProxima(
      [
        { ...base, matchId: "m2", fechaHora: "2027-01-16T16:00:00Z" },
        { ...base, matchId: "m1", fechaHora: "2027-01-09T16:00:00Z", tablero: 5 },
      ],
      ahora,
      false
    );
    expect(r?.matchId).toBe("m1");
    expect(r?.tablero).toBe(5);
  });

  it("ignora las pasadas y las que no tienen fecha", () => {
    expect(
      convocatoriaMasProxima(
        [
          { ...base, matchId: "m0", fechaHora: "2027-01-02T16:00:00Z" },
          { ...base, matchId: "mx", fechaHora: null },
        ],
        ahora,
        false
      )
    ).toBeNull();
  });

  it("un socio normal no ve la de un equipo de prueba; una ficha de prueba sí", () => {
    const filas = [{ ...base, de_prueba: true, matchId: "e1", fechaHora: "2027-01-09T16:00:00Z" }];
    expect(convocatoriaMasProxima(filas, ahora, false)).toBeNull();
    expect(convocatoriaMasProxima(filas, ahora, true)?.matchId).toBe("e1");
  });

  it("sin filas, null", () => {
    expect(convocatoriaMasProxima([], ahora, true)).toBeNull();
  });
});

describe("textoConvocado", () => {
  it("dice equipo, tablero y fecha", () => {
    expect(
      textoConvocado({ equipo: "Fomento de Gandia B", tablero: 4, fechaTexto: "sáb, 09 ene · 17:00" })
    ).toBe("Estás convocado: Fomento de Gandia B · tablero 4 · sáb, 09 ene · 17:00");
  });
});
