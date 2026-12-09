/**
 * Revisión de las cuentas de ANTES de la casilla de edad, con el año de la ficha FIDE.
 *
 * DE DÓNDE SALE: desde el 2026-12-01 quien se registra marca una casilla obligatoria
 * ("Tengo 14 años o más, o mi familia me da permiso"). Las cuentas de antes no marcaron
 * nada, y la junta tenía que revisarlas a mano. El propietario apuntó que la ficha FIDE
 * pública enseña el año de nacimiento ("B-Year"), así que el script
 * `scripts/revisar-menores.mjs` lo lee para ahorrar casi todo ese trabajo.
 *
 * NO SE GUARDA EL AÑO EN NINGÚN SITIO, a propósito: solo hace falta para esta revisión,
 * y guardarlo sería un dato más de menores que custodiar — justo lo que la política de
 * privacidad intenta evitar. El script lo lee, lo enseña en la consola y lo olvida.
 *
 * CON EL AÑO SOLO NO SE SABE LA EDAD EXACTA: quien cumple 14 este año puede tener aún 13.
 * Por eso ese caso sale como "dudoso" y no se da por bueno.
 */

/** Edad mínima para dar sus datos sin permiso de la familia (España, LOPDGDD art. 7). */
export const EDAD_MINIMA = 14;

/**
 * Desde cuándo existe la casilla. Se toma el día siguiente al cambio (2026-12-01): las
 * cuentas creadas ese mismo día pudieron entrar antes de que se desplegara, y revisar
 * una de más no cuesta nada.
 */
export const CASILLA_DE_EDAD_DESDE = "2026-12-02T00:00:00+01:00";

/**
 * El año de nacimiento de un perfil de ratings.fide.com, o null.
 *
 * En su HTML va así: `<p class="profile-info-byear ">1990 </p>`. Algunos perfiles lo
 * traen vacío o con "0"; eso es "no lo sé", no un año.
 */
export function anoDeNacimientoFide(html: string): number | null {
  const m = /class="profile-info-byear[^"]*"[^>]*>\s*(\d{4})\s*</.exec(html);
  if (!m) return null;
  const ano = Number(m[1]);
  return ano >= 1900 && ano <= 2100 ? ano : null;
}

export type EdadSegunAno = "menor" | "dudoso" | "mayor" | "sin_dato";

/**
 * Qué se puede decir de su edad con el año de nacimiento.
 *
 * - `menor`: este año cumple 13 o menos, así que hoy tiene menos de 14 seguro.
 * - `dudoso`: este año cumple 14; hasta su cumpleaños tiene 13.
 * - `mayor`: este año cumple 15 o más, así que hoy tiene 14 como mínimo.
 */
export function edadSegunAno(ano: number | null, hoy: Date): EdadSegunAno {
  if (ano === null) return "sin_dato";
  const cumpleEsteAno = hoy.getFullYear() - ano;
  if (cumpleEsteAno < EDAD_MINIMA) return "menor";
  if (cumpleEsteAno === EDAD_MINIMA) return "dudoso";
  return "mayor";
}

/** Si una cuenta se creó antes de la casilla y, por tanto, hay que revisarla. */
export function anteriorALaCasilla(creadaEn: string): boolean {
  return new Date(creadaEn).getTime() < new Date(CASILLA_DE_EDAD_DESDE).getTime();
}
