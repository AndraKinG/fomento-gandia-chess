/**
 * Identificadores FACV usados por los importadores de este directorio. Desde el
 * Interclubs 2027 aquí solo queda el id del CLUB (el de la página del orden de fuerza y
 * del ranking de ELO), que no cambia entre temporadas. El id del CALENDARIO de cada
 * temporada vive en `seasons.calendario_id_facv` y lo pone el admin.
 * El nombre del club para filtrado de encuentros vive en la tabla teams (no aquí).
 */

/**
 * Id del club en la web pública FACV (parámetro `id` de `of_publico.php`).
 * Estable entre temporadas: sólo cambiaría si la FACV reasigna el id del
 * club, algo que no ha ocurrido nunca hasta ahora.
 */
export const CLUB_ID_FACV = 56;

/**
 * Lo que dicen el calendario, los resultados y las actas cuando la temporada activa no
 * tiene el id de su calendario: no se sincroniza nada (ver `idCalendarioFACV`).
 */
export const AVISO_SIN_CALENDARIO =
  "Falta el id del calendario FACV de la temporada; ponlo en Admin → Equipos y capitanes. " +
  "Hasta entonces no se sincronizan ni el calendario, ni los resultados, ni las actas.";

/**
 * Id del calendario de Interclubs que hay que pedir a la FACV para una temporada.
 *
 * POR QUÉ VIVE EN LA TEMPORADA (migración 0055, Interclubs 2027): la FACV publica el
 * calendario el 4 de enero y la primera jornada es el 9. Con el id en código, cambiarlo
 * obligaba a desplegar justo esa semana; guardado en `seasons.calendario_id_facv`, el
 * admin lo pone desde Admin → Equipos y capitanes.
 *
 * SIN ID, NULL — Y NO EL DE LA TEMPORADA PASADA (revisión final del Interclubs 2027).
 * Antes había un id de respaldo en código (el 1428 de 2026). Con una temporada 2027 sin
 * id, los resultados y las actas pedían el calendario de 2026 y casaban sus filas con
 * las jornadas de 2027 solo por equipo y ronda: una jornada creada a mano se llevaba el
 * marcador de 2026 y quedaba "jugada". Ahora quien llama se salta la sincronización y
 * avisa con `AVISO_SIN_CALENDARIO`.
 *
 * Un valor que no sea un entero positivo se trata como "sin dato": nunca se pide a la
 * FACV un `id=0`.
 */
export function idCalendarioFACV(
  temporada: { calendario_id_facv: number | null } | null
): number | null {
  const id = temporada?.calendario_id_facv;
  return typeof id === "number" && Number.isInteger(id) && id > 0 ? id : null;
}

/**
 * Lee el id del calendario tal como lo escribe el admin: el número suelto o la URL
 * entera de la página del calendario (lo natural es copiarla del navegador).
 *
 * Devuelve `null` si viene vacío (sin dato: no se sincroniza el calendario), el id si vale, y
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
