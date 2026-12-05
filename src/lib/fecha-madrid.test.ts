import { describe, expect, it } from "vitest";
import {
  fechaMadrid,
  formatearFechaMadrid,
  horaMadridParaInput,
  instanteDesdeHoraMadrid,
  limitesDiaMadrid,
} from "./fecha-madrid";

describe("instanteDesdeHoraMadrid (hora de ronda)", () => {
  it("las 19:00 de invierno en Madrid son las 18:00 UTC, corra donde corra el servidor", () => {
    expect(instanteDesdeHoraMadrid("2026-12-12T19:00")).toBe("2026-12-12T18:00:00.000Z");
  });

  it("las 19:00 de verano en Madrid son las 17:00 UTC", () => {
    expect(instanteDesdeHoraMadrid("2026-07-18T19:00")).toBe("2026-07-18T17:00:00.000Z");
  });

  it("acepta segundos, y rechaza lo que no es una fecha-hora sin zona", () => {
    expect(instanteDesdeHoraMadrid("2026-12-12T19:00:30")).toBe("2026-12-12T18:00:30.000Z");
    expect(instanteDesdeHoraMadrid("")).toBeNull();
    expect(instanteDesdeHoraMadrid("mañana")).toBeNull();
    expect(instanteDesdeHoraMadrid("2026-12-12T19:00Z")).toBeNull();
  });

  it("ida y vuelta con horaMadridParaInput deja la misma hora en el campo", () => {
    for (const v of ["2026-12-12T19:00", "2026-07-18T09:05", "2026-03-29T12:00"]) {
      expect(horaMadridParaInput(instanteDesdeHoraMadrid(v))).toBe(v);
    }
  });
});

describe("horaMadridParaInput", () => {
  it("enseña en hora de Madrid un instante guardado en UTC", () => {
    expect(horaMadridParaInput("2026-12-12T18:00:00.000Z")).toBe("2026-12-12T19:00");
    expect(horaMadridParaInput("2026-07-18T17:00:00+00:00")).toBe("2026-07-18T19:00");
  });

  it("vacío si no hay fecha o no vale", () => {
    expect(horaMadridParaInput(null)).toBe("");
    expect(horaMadridParaInput("basura")).toBe("");
  });
});

describe("fechaMadrid", () => {
  it("mapea un instante UTC de invierno a su fecha local de Madrid (+01:00)", () => {
    // 15 de enero 2026, 23:30 UTC = 16 enero 00:30 en Madrid (invierno).
    expect(fechaMadrid("2026-01-15T23:30:00+00:00")).toBe("2026-01-16");
  });

  it("mapea un instante UTC de verano a su fecha local de Madrid (+02:00)", () => {
    // 15 de julio 2026, 22:30 UTC = 16 julio 00:30 en Madrid (verano).
    expect(fechaMadrid("2026-07-15T22:30:00+00:00")).toBe("2026-07-16");
  });

  it("una hora normal de sábado por la tarde cae en el mismo día", () => {
    // 17:00 hora Madrid en verano = 15:00 UTC.
    expect(fechaMadrid("2026-07-18T15:00:00+00:00")).toBe("2026-07-18");
  });
});

describe("limitesDiaMadrid", () => {
  it("da un rango [desde, hasta) que cubre exactamente ese día en Madrid (invierno)", () => {
    const { desde, hasta } = limitesDiaMadrid("2026-01-16");
    expect(desde).toBe("2026-01-16T00:00:00+01:00");
    expect(hasta).toBe("2026-01-17T00:00:00+01:00");
  });

  it("da un rango [desde, hasta) que cubre exactamente ese día en Madrid (verano)", () => {
    const { desde, hasta } = limitesDiaMadrid("2026-07-18");
    expect(desde).toBe("2026-07-18T00:00:00+02:00");
    expect(hasta).toBe("2026-07-19T00:00:00+02:00");
  });

  it("ida y vuelta: un instante al mediodía de ese día vuelve a la misma fecha", () => {
    const { desde } = limitesDiaMadrid("2026-07-18");
    const medioDia = new Date(desde);
    medioDia.setUTCHours(medioDia.getUTCHours() + 12);
    expect(fechaMadrid(medioDia.toISOString())).toBe("2026-07-18");
  });
});

describe("formatearFechaMadrid", () => {
  it("formatea correctamente una jornada de invierno (+01:00) sea cual sea la TZ del proceso", () => {
    // 15 de enero 2026, 18:30 UTC = 19:30 en Madrid (invierno).
    expect(
      formatearFechaMadrid("2026-01-15T18:30:00+00:00", {
        day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
      })
    ).toBe("15/01/2026, 19:30");
  });

  it("formatea correctamente una jornada de verano (+02:00) sea cual sea la TZ del proceso", () => {
    // 18 de julio 2026, 17:00 UTC = 19:00 en Madrid (verano).
    expect(
      formatearFechaMadrid("2026-07-18T17:00:00+00:00", {
        day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
      })
    ).toBe("18/07/2026, 19:00");
  });

  it("devuelve 'Sin fecha' si la fecha es null o inválida", () => {
    expect(formatearFechaMadrid(null)).toBe("Sin fecha");
    expect(formatearFechaMadrid("no-es-una-fecha")).toBe("Sin fecha");
  });
});
