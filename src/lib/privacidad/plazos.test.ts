import { describe, expect, it } from "vitest";
import { cortes, PLAZOS } from "./plazos";

describe("cortes", () => {
  it("calcula los tres cortes por calendario y en UTC", () => {
    const c = cortes(new Date("2026-12-01T10:00:00Z"));
    expect(c.intentos).toBe("2026-11-01T10:00:00.000Z");
    expect(c.uso).toBe("2025-12-01");
    expect(c.solicitudes).toBe("2025-12-01T10:00:00.000Z");
  });

  it("29 de febrero: setUTCMonth desborda al 1 de marzo del año anterior", () => {
    // 2028-02-29 menos 12 meses = 2027-02-29, que no existe; JS lo desborda a
    // 2027-03-01. Basta: el corte queda un día DESPUÉS del "ideal" (28 feb), así que
    // se borra un día de datos algo menos de 12 meses viejos, una vez cada cuatro años;
    // para un plazo de privacidad de "un año" es irrelevante y no merece lógica extra.
    const c = cortes(new Date("2028-02-29T00:00:00Z"));
    expect(c.uso).toBe("2027-03-01");
    expect(c.solicitudes).toBe("2027-03-01T00:00:00.000Z");
  });

  it("los plazos son los de la política", () => {
    expect(PLAZOS).toEqual({ intentosDias: 30, usoMeses: 12, solicitudesMeses: 12 });
  });
});
