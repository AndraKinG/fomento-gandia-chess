import { normalizaNombre } from "@/lib/import/facv-calendario";

/**
 * ¿Es el mismo rival? Compara el rival guardado en una jornada (`matches.rival`) con el
 * que trae una fila de la FACV o de un acta de chess-results.
 *
 * PARA QUÉ (revisión final del Interclubs 2027): los resultados y las actas casan sus
 * filas con nuestras jornadas solo por equipo y ronda. Si la página es la de otra
 * temporada (un id de calendario equivocado), la ronda 3 de 2026 caería en la ronda 3 de
 * 2027 y la dejaría "jugada" con un marcador que no es suyo. El rival es la segunda
 * llave: casi nunca coincide de un año a otro en la misma ronda.
 *
 * Sin mayúsculas, acentos, puntuación ni espacios de sobra (en el HTML llegan "L&#039;"
 * y dobles espacios), pero el nombre ENTERO: "Sueca" y "Sueca B" son equipos distintos.
 * Un rival vacío no casa con nada: no se puede comprobar.
 */
export function mismoRival(guardado: string | null | undefined, deLaFila: string): boolean {
  const limpio = (texto: string) =>
    normalizaNombre(texto)
      .replace(/[^a-z0-9ñç]+/g, " ")
      .trim();
  const a = limpio(guardado ?? "");
  return a !== "" && a === limpio(deLaFila);
}

/** Una fila de la FACV o del acta que se ha saltado por no coincidir el rival. */
export type FilaRivalDistinto = {
  equipo: string;
  ronda: number;
  rivalFACV: string;
  rivalApp: string;
};

const NOMBRADAS = 5;

/**
 * El aviso del resumen con las filas saltadas por rival distinto, o null si no hay. Una
 * sola línea: con un calendario equivocado serían todas las rondas de los tres equipos.
 */
export function avisoRivalDistinto(filas: readonly FilaRivalDistinto[]): string | null {
  if (filas.length === 0) return null;
  const cuantas = filas.length === 1 ? "1 fila" : `${filas.length} filas`;
  const nombradas = filas
    .slice(0, NOMBRADAS)
    .map((f) => `${f.equipo} R${f.ronda} (FACV: ${f.rivalFACV}; app: ${f.rivalApp})`)
    .join(", ");
  const resto = filas.length > NOMBRADAS ? ` y ${filas.length - NOMBRADAS} más` : "";
  return (
    `Se ${filas.length === 1 ? "ha" : "han"} saltado ${cuantas} de la FACV porque el rival no es el de ` +
    `la jornada guardada (no se ha tocado nada): ${nombradas}${resto}. Si el id del calendario de ` +
    `la temporada es el de otro año, corrígelo en Admin → Equipos y capitanes.`
  );
}
