import { describe, expect, it } from "vitest";
import { avisoRivalDistinto, mismoRival } from "./mismo-rival";

describe("mismoRival", () => {
  it("el mismo nombre, sin mirar mayúsculas ni acentos", () => {
    expect(mismoRival("Xàbia", "XABIA")).toBe(true);
    expect(mismoRival("Escacs Xàtiva: la Ruta Dels Borja B", "escacs xativa: la ruta dels borja b")).toBe(true);
  });

  it("da igual la puntuación y los espacios de sobra (entidades del HTML, dobles espacios)", () => {
    expect(mismoRival("Ribera Baixa - L'Agricultura  C", "Ribera Baixa L Agricultura C")).toBe(true);
    expect(mismoRival("  Sueca  ", "Sueca")).toBe(true);
  });

  it("otro equipo del mismo club NO es el mismo rival", () => {
    expect(mismoRival("Sueca", "Sueca B")).toBe(false);
    expect(mismoRival("Chesschool Carcaixent B", "Carcaixent")).toBe(false);
  });

  it("otro club, no", () => {
    expect(mismoRival("Xàbia", "Alcoy")).toBe(false);
  });

  it("sin rival guardado (jornada a medio crear) no se puede comprobar: no casa", () => {
    expect(mismoRival("", "Xàbia")).toBe(false);
    expect(mismoRival(null, "Xàbia")).toBe(false);
  });
});

describe("avisoRivalDistinto", () => {
  it("sin filas saltadas, nada que decir", () => {
    expect(avisoRivalDistinto([])).toBeNull();
  });

  it("cuenta las filas y nombra las primeras con los dos rivales", () => {
    const aviso = avisoRivalDistinto([
      { equipo: "Fomento de Gandia", ronda: 1, rivalFACV: "Xàbia", rivalApp: "Alcoy" },
      { equipo: "Fomento de Gandia B", ronda: 2, rivalFACV: "Sueca", rivalApp: "Carcaixent" },
    ]);
    expect(aviso).toContain("2 filas");
    expect(aviso).toContain("Fomento de Gandia R1 (FACV: Xàbia; app: Alcoy)");
    expect(aviso).toContain("Fomento de Gandia B R2 (FACV: Sueca; app: Carcaixent)");
  });

  it("una sola fila, en singular", () => {
    const aviso = avisoRivalDistinto([
      { equipo: "Fomento de Gandia", ronda: 3, rivalFACV: "Xàbia", rivalApp: "Alcoy" },
    ]);
    expect(aviso).toContain("1 fila ");
  });

  it("con muchas, nombra solo las cinco primeras y dice cuántas más", () => {
    const filas = Array.from({ length: 8 }, (_, i) => ({
      equipo: "Fomento de Gandia",
      ronda: i + 1,
      rivalFACV: "Xàbia",
      rivalApp: "Alcoy",
    }));
    const aviso = avisoRivalDistinto(filas)!;
    expect(aviso).toContain("8 filas");
    expect(aviso).toContain("R5 ");
    expect(aviso).not.toContain("R6 ");
    expect(aviso).toContain("y 3 más");
  });
});
