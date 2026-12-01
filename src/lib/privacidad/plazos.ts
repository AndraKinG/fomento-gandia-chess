/**
 * Plazos de conservación de datos personales (política de privacidad, puntos 7 y 9).
 * Módulo puro: solo calcula las fechas de corte; borrar es cosa de `limpiar.ts`.
 */
export const PLAZOS = { intentosDias: 30, usoMeses: 12, solicitudesMeses: 12 } as const;

/** Fecha de corte `meses` meses atrás POR CALENDARIO (no 30 días × n) y en UTC. */
function restarMeses(ahora: Date, meses: number): Date {
  const d = new Date(ahora.getTime());
  d.setUTCMonth(d.getUTCMonth() - meses);
  return d;
}

export function cortes(ahora: Date): { intentos: string; uso: string; solicitudes: string } {
  const intentos = new Date(ahora.getTime() - PLAZOS.intentosDias * 24 * 60 * 60 * 1000);
  return {
    intentos: intentos.toISOString(),
    // `uso_socios_dia.dia` es `date`: se compara con YYYY-MM-DD.
    uso: restarMeses(ahora, PLAZOS.usoMeses).toISOString().slice(0, 10),
    solicitudes: restarMeses(ahora, PLAZOS.solicitudesMeses).toISOString(),
  };
}
