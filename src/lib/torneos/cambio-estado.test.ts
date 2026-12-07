import { describe, expect, it } from "vitest";
import { estadosDeLosQueSeViene } from "./cambio-estado";

/**
 * Auditoría del 2026-12-07: `cambiarEstadoTorneo` aceptaba cualquier estado y escribía sin
 * mirar el de ahora. Llamada a mano podía devolver a "inscripcion" un torneo con rondas
 * (o saltarse el cerrojo de `generarRonda`); y dos "Cerrar" a la vez sacaban dos
 * borradores de crónica.
 */
describe("estadosDeLosQueSeViene", () => {
  it("se cierra uno en curso (o en inscripción: los de ChessPairings) y se reabre uno terminado", () => {
    expect(estadosDeLosQueSeViene("terminado")).toEqual(["inscripcion", "en_curso"]);
    expect(estadosDeLosQueSeViene("en_curso")).toEqual(["terminado"]);
  });

  it("cualquier otro destino no vale", () => {
    expect(estadosDeLosQueSeViene("inscripcion")).toBeNull();
    expect(estadosDeLosQueSeViene("")).toBeNull();
    expect(estadosDeLosQueSeViene(undefined)).toBeNull();
    expect(estadosDeLosQueSeViene(1)).toBeNull();
  });
});
