/**
 * Sede de una jornada de Interclubs (`matches.sede`), escrita a mano por el capitán del
 * equipo o un admin cuando la FACV no la trae (Interclubs 2027, punto 17).
 *
 * Módulo PURO: lo usan la acción que la guarda y la pantalla que la pinta.
 *
 * La sincronización del calendario FACV (`facv-calendario-apply.ts`) NO escribe `sede`,
 * así que una sede puesta a mano no se pisa el viernes.
 */

export const SEDE_MAX = 200;

/**
 * Valida lo que llega del navegador: texto, sin espacios sobrantes, como mucho
 * `SEDE_MAX` caracteres. Vacío = quitar la sede (`null`).
 */
export function leerSede(valor: unknown): { sede: string | null } | { error: string } {
  if (typeof valor !== "string") return { error: "La sede no es válida." };
  const sede = valor.replace(/\s+/g, " ").trim();
  if (sede.length === 0) return { sede: null };
  if (sede.length > SEDE_MAX) {
    return { error: `La sede es demasiado larga (máximo ${SEDE_MAX} caracteres).` };
  }
  return { sede };
}

/** Búsqueda de la sede en Google Maps (abre la app de mapas en el móvil). */
export function enlaceMapa(sede: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(sede)}`;
}
