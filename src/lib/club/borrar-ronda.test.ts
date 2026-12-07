import { describe, expect, it } from "vitest";
import { motivoParaNoBorrarRonda } from "./borrar-ronda";

/**
 * Auditoría del 2026-12-07: "Borrar la ronda" borraba la que fuera la última AL LLEGAR la
 * petición. Dos de la junta (o dos pestañas) confirmando "¿Borrar la ronda 3?" borraban
 * la 3 y luego la 2, con sus resultados, sin que nadie hubiera aceptado perder la 2.
 */
describe("motivoParaNoBorrarRonda", () => {
  it("se borra la ronda confirmada si sigue siendo la última", () => {
    expect(motivoParaNoBorrarRonda(3, 3)).toBeNull();
  });

  it("si ya no es la última (otro la borró antes), no se borra ninguna", () => {
    expect(motivoParaNoBorrarRonda(2, 3)).toMatch(/ya se ha borrado/);
  });

  it("si hay una ronda nueva desde que se confirmó, tampoco", () => {
    expect(motivoParaNoBorrarRonda(4, 3)).toMatch(/ya no es la última/);
  });

  it("sin rondas, o con un número que no es de ronda", () => {
    expect(motivoParaNoBorrarRonda(null, 1)).toMatch(/ninguna ronda/);
    expect(motivoParaNoBorrarRonda(3, 0)).toMatch(/ronda/);
    expect(motivoParaNoBorrarRonda(3, Number.NaN)).toMatch(/ronda/);
  });
});
