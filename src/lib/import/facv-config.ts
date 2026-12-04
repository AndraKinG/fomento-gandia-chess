/**
 * Identificadores FACV usados por los importadores de este directorio (orden
 * de fuerza, calendario, resultados/clasificación). Centralizados aquí para
 * no tener que buscar en varios ficheros cuando cambien.
 * El nombre del club para filtrado de encuentros vive en la tabla teams (no aquí).
 */

/**
 * Id del club en la web pública FACV (parámetro `id` de `of_publico.php`).
 * Estable entre temporadas: sólo cambiaría si la FACV reasigna el id del
 * club, algo que no ha ocurrido nunca hasta ahora.
 */
export const CLUB_ID_FACV = 56;

/**
 * Id de la temporada de Interclubs en la web pública FACV (parámetro `id` de
 * `calendario_publico.php`). ACTUALIZAR CADA TEMPORADA: la FACV asigna un id
 * nuevo cada año para el calendario de Interclubs.
 */
export const TEMPORADA_ID_FACV = 1428;

/**
 * Id del calendario de Interclubs que hay que pedir a la FACV para una temporada.
 *
 * POR QUÉ VIVE EN LA TEMPORADA (migración 0055, Interclubs 2027): la FACV publica el
 * calendario el 4 de enero y la primera jornada es el 9. Con el id en código, cambiarlo
 * obligaba a desplegar justo esa semana; guardado en `seasons.calendario_id_facv`, el
 * admin lo pone desde Admin → Equipos y capitanes. `TEMPORADA_ID_FACV` queda solo como
 * respaldo cuando la temporada no lo tiene (las viejas, o una recién abierta sin él).
 *
 * Un valor que no sea un entero positivo se trata como "sin dato": nunca se pide a la
 * FACV un `id=0`.
 */
export function idCalendarioFACV(
  temporada: { calendario_id_facv: number | null } | null
): number {
  const id = temporada?.calendario_id_facv;
  return typeof id === "number" && Number.isInteger(id) && id > 0 ? id : TEMPORADA_ID_FACV;
}

/**
 * Lee el id del calendario tal como lo escribe el admin: el número suelto o la URL
 * entera de la página del calendario (lo natural es copiarla del navegador).
 *
 * Devuelve `null` si viene vacío (sin dato: se usará el de código), el id si vale, y
 * `undefined` si no se entiende — para que la acción lo diga en vez de guardar basura.
 */
export function parsearIdCalendario(texto: string): number | null | undefined {
  const limpio = texto.trim();
  if (!limpio) return null;
  const deUrl = /[?&]id=(\d+)/.exec(limpio);
  const bruto = deUrl ? deUrl[1] : limpio;
  if (!/^\d+$/.test(bruto)) return undefined;
  const id = Number(bruto);
  // Tope de un `integer` de Postgres: más allá la escritura fallaría con un error raro.
  return id > 0 && id <= 2147483647 ? id : undefined;
}
