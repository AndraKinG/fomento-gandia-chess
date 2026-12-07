import { describe, expect, it } from "vitest";
import { anioDeTorneo, aniosConTorneos, elegirAnio, torneosDelAnio } from "./por-anio";

const t = (fecha_inicio: string | null, created_at: string, estado = "terminado") => ({ fecha_inicio, created_at, estado });

describe("torneos del club por años", () => {
  it("el año sale de la fecha de inicio y, sin ella, de la creación en hora de Madrid", () => {
    expect(anioDeTorneo(t("2025-11-02", "2026-03-01T10:00:00Z"))).toBe(2025);
    // 31 de diciembre a las 23:30 UTC ya es 1 de enero en Madrid.
    expect(anioDeTorneo(t(null, "2026-12-31T23:30:00Z"))).toBe(2027);
  });

  it("los años van del más nuevo al más viejo y el actual siempre está", () => {
    expect(aniosConTorneos([t("2024-05-01", "x"), t("2025-05-01", "x")], 2026)).toEqual([2026, 2025, 2024]);
    expect(aniosConTorneos([], 2026)).toEqual([2026]);
  });

  it("un año que no está en la lista vuelve al actual", () => {
    expect(elegirAnio("2025", [2026, 2025], 2026)).toBe(2025);
    expect(elegirAnio("1999", [2026, 2025], 2026)).toBe(2026);
    expect(elegirAnio("hola", [2026], 2026)).toBe(2026);
    expect(elegirAnio(undefined, [2026], 2026)).toBe(2026);
  });

  it("en el año actual salen también los vivos de antes; en uno pasado, solo los suyos", () => {
    const viejoTerminado = t("2025-03-01", "x");
    const viejoEnJuego = t("2025-12-10", "x", "en_curso");
    const nuevo = t("2026-02-01", "x", "inscripcion");
    const todos = [viejoTerminado, viejoEnJuego, nuevo];
    expect(torneosDelAnio(todos, 2026, 2026)).toEqual([viejoEnJuego, nuevo]);
    expect(torneosDelAnio(todos, 2025, 2026)).toEqual([viejoTerminado, viejoEnJuego]);
  });

  // Auditoría del 2026-12-07: en diciembre se crea el torneo de enero y se abre la
  // inscripción. Con fecha del año que viene no salía en la vista por defecto (el año
  // actual): el torneo al que hay que apuntarse estaba escondido tras el desplegable.
  it("en el año actual salen también los vivos del año que viene; terminados no", () => {
    const deEnero = t("2027-01-10", "x", "inscripcion");
    const futuroTerminado = t("2027-01-03", "x", "terminado");
    const esteAnio = t("2026-11-01", "x", "terminado");
    const todos = [esteAnio, deEnero, futuroTerminado];
    expect(torneosDelAnio(todos, 2026, 2026)).toEqual([esteAnio, deEnero]);
    // En su propio año también sale, con los suyos.
    expect(torneosDelAnio(todos, 2027, 2026)).toEqual([deEnero, futuroTerminado]);
  });
});
