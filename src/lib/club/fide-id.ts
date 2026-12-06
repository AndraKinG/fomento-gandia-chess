/**
 * El ID FIDE de un socio escrito a mano por la junta (2026-12-06): hasta ahora solo se
 * podía poner al crear la ficha, y un socio que se federa después, o un ID mal escrito,
 * no tenía arreglo desde la app. Con el ID puesto, la actualización semanal del ELO FIDE
 * (`scripts/actualizar-elo-fide.mjs`) le trae su ELO solo.
 *
 * Los IDs de la FIDE son números de 4 a 10 cifras. Se aceptan espacios por en medio (al
 * copiarlo de su web a veces se cuelan) y se guardan sin ellos.
 *
 * Devuelve el ID limpio, null si viene vacío (quitarlo) o undefined si no es válido.
 */
export function normalizarFideId(valor: string | null | undefined): string | null | undefined {
  const limpio = String(valor ?? "").replace(/\s+/g, "");
  if (!limpio) return null;
  return /^\d{4,10}$/.test(limpio) ? limpio : undefined;
}
