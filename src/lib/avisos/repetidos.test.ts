import { describe, expect, it } from "vitest";
import { avisoRepetido, VENTANA_MOTE_MS, VENTANA_PARTIDA_PEDIDA_MS } from "./repetidos";

/**
 * Auditoría del 2026-12-07: pedir mote mandaba un push a toda la junta EN CADA LLAMADA, y
 * pedir partida, cancelar y volver a pedir, uno al rival cada vez. Sin tope, una sola
 * persona (o un dedo nervioso) podía llenar de avisos los móviles de otros.
 */
describe("avisoRepetido", () => {
  const ahora = Date.parse("2026-12-07T12:00:00Z");

  it("sin aviso anterior, se avisa", () => {
    expect(avisoRepetido(null, ahora, VENTANA_MOTE_MS)).toBe(false);
  });

  it("dentro de la ventana es repetido; fuera, no", () => {
    const hace5min = new Date(ahora - 5 * 60_000).toISOString();
    const hace11min = new Date(ahora - 11 * 60_000).toISOString();
    expect(avisoRepetido(hace5min, ahora, VENTANA_PARTIDA_PEDIDA_MS)).toBe(true);
    expect(avisoRepetido(hace11min, ahora, VENTANA_PARTIDA_PEDIDA_MS)).toBe(false);
  });

  it("el del mote, una vez al día", () => {
    const hace23h = new Date(ahora - 23 * 3_600_000).toISOString();
    const hace25h = new Date(ahora - 25 * 3_600_000).toISOString();
    expect(avisoRepetido(hace23h, ahora, VENTANA_MOTE_MS)).toBe(true);
    expect(avisoRepetido(hace25h, ahora, VENTANA_MOTE_MS)).toBe(false);
  });

  it("una fecha ilegible no frena el aviso", () => {
    expect(avisoRepetido("no es una fecha", ahora, VENTANA_MOTE_MS)).toBe(false);
  });
});
