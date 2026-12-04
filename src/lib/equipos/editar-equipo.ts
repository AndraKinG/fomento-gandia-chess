/**
 * Reglas puras para EDITAR un equipo desde Admin → Equipos y capitanes (Interclubs
 * 2027, punto 10 del diseño). La acción (`editarEquipo`) solo lee la base y escribe;
 * todo lo que se puede decidir sin base está aquí, con tests.
 *
 * LO QUE LLEGA NO SE CREE: una acción de servidor se puede llamar desde el navegador con
 * lo que sea, así que cada campo se mira como `unknown`.
 */

export type DatosEquipo = {
  /** Sin `nombre` no se toca el nombre. */
  nombre?: string;
  categoria: string;
  /** RGC 52.3: 100 (División de Honor), 200 (autonómicas) o null (orden estricto). */
  margenElo: number | null;
  numTableros: 4 | 8;
};

/** Más que esto no es un margen de ELO: es un error al teclear. */
const MARGEN_MAXIMO = 1000;
const LARGO_MAXIMO = 100;

function limpiar(texto: string): string {
  return texto.trim().replace(/\s+/g, " ");
}

export function validarEdicionEquipo(entrada: {
  nombre?: unknown;
  categoria: unknown;
  margenElo: unknown;
  numTableros: unknown;
}): { datos: DatosEquipo } | { error: string } {
  let nombre: string | undefined;
  if (entrada.nombre !== undefined) {
    if (typeof entrada.nombre !== "string" || !limpiar(entrada.nombre)) {
      return { error: "El nombre del equipo no puede estar vacío" };
    }
    nombre = limpiar(entrada.nombre);
    if (nombre.length > LARGO_MAXIMO) return { error: "El nombre del equipo es demasiado largo" };
  }

  if (typeof entrada.categoria !== "string" || !limpiar(entrada.categoria)) {
    return { error: "La categoría no puede estar vacía" };
  }
  const categoria = limpiar(entrada.categoria);
  if (categoria.length > LARGO_MAXIMO) return { error: "La categoría es demasiado larga" };

  const margen = entrada.margenElo;
  if (
    margen !== null &&
    (typeof margen !== "number" || !Number.isInteger(margen) || margen < 0 || margen > MARGEN_MAXIMO)
  ) {
    return { error: "Margen de ELO no válido: elige sin margen, 100 o 200" };
  }
  // 0 Y "SIN MARGEN" SON LO MISMO para quien lo lee en pantalla (la chapa enseña "Orden
  // estricto" con los dos), pero no para el validador, que con un 0 dejaría invertir
  // el orden con cualquier diferencia de ELO. Se guarda null.
  const margenElo = margen === 0 ? null : margen;

  if (entrada.numTableros !== 4 && entrada.numTableros !== 8) {
    return { error: "El número de tableros tiene que ser 4 u 8" };
  }

  return {
    datos: {
      ...(nombre !== undefined ? { nombre } : {}),
      categoria,
      margenElo,
      numTableros: entrada.numTableros,
    },
  };
}

/**
 * Por qué NO se puede cambiar el número de tableros, o null si se puede.
 *
 * DEL EQUIPO: una convocatoria publicada tiene sus tableros contados con el número de
 * antes; cambiarlo la dejaría con tableros de más o de menos.
 *
 * DE LA TEMPORADA (cualquier equipo): los bloques del orden de fuerza de cada equipo
 * (art. 51.4) se calculan con el número de tableros de TODOS los equipos, así que
 * cambiar el del A mueve dónde empieza el bloque del B y deja mal validada una
 * convocatoria del B ya publicada.
 */
export function motivoNoCambiarTableros(p: {
  actual: number;
  nuevo: number;
  publicadasDelEquipo: number;
  publicadasDeLaTemporada: number;
}): string | null {
  if (p.actual === p.nuevo) return null;
  if (p.publicadasDelEquipo > 0) {
    return (
      "No se puede cambiar el número de tableros: este equipo ya tiene una convocatoria publicada " +
      "con los tableros de ahora. El resto de cambios tampoco se ha guardado: vuelve a probar sin tocar los tableros."
    );
  }
  if (p.publicadasDeLaTemporada > 0) {
    return (
      "No se puede cambiar el número de tableros: otro equipo ya tiene una convocatoria publicada, y " +
      "cambiarlo movería los bloques del orden de fuerza con los que se validó. El resto de cambios " +
      "tampoco se ha guardado: vuelve a probar sin tocar los tableros."
    );
  }
  return null;
}
