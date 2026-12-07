/**
 * AVISOS QUE NO SE REPITEN (auditoría del 2026-12-07).
 *
 * Pedir mote mandaba un push a toda la junta en cada llamada, y pedir partida de torneo,
 * cancelar y volver a pedir mandaba uno al rival cada vez. Lo que se pide se sigue
 * guardando y viéndose en pantalla; lo que se frena es solo el AVISO repetido dentro de
 * una ventana:
 * - mote pedido: uno al día por socio (la junta ya lo tiene en la bandeja);
 * - partida pedida: uno cada 10 minutos al mismo rival (la petición le sale en pantalla
 *   al momento, por difusión).
 *
 * `ultimo`: cuándo se mandó el último aviso igual (`notifications.creado_en`), o null.
 */
export const VENTANA_MOTE_MS = 24 * 60 * 60_000;
export const VENTANA_PARTIDA_PEDIDA_MS = 10 * 60_000;

export function avisoRepetido(ultimo: string | null, ahora: number, ventanaMs: number): boolean {
  if (!ultimo) return false;
  const t = Date.parse(ultimo);
  if (Number.isNaN(t)) return false;
  return ahora - t < ventanaMs;
}
