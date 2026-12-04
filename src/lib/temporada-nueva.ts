/**
 * Reglas puras de "Abrir temporada nueva" (Admin → ELO de los socios).
 *
 * VIVEN AQUÍ Y NO EN `admin/orden-fuerza/actions.ts` a propósito: todo lo que se exporta
 * de un fichero `"use server"` es una acción que el navegador puede llamar, y esto son
 * solo reglas — las usan la acción (que decide) y la caja de la pantalla (que habilita
 * el botón).
 */

const LARGO_MINIMO = 3;
const LARGO_MAXIMO = 80;
const FECHA_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Espacios de alrededor fuera y los de dentro, de uno en uno. */
function limpiarNombre(nombre: string): string {
  return nombre.trim().replace(/\s+/g, " ");
}

/** ¿Es `texto` una fecha YYYY-MM-DD que existe en el calendario? */
function fechaValida(texto: string): boolean {
  const m = FECHA_RE.exec(texto);
  if (!m) return false;
  const [anio, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  return (
    fecha.getUTCFullYear() === anio && fecha.getUTCMonth() === mes - 1 && fecha.getUTCDate() === dia
  );
}

export type TemporadaNueva = {
  nombre: string;
  calendarioIdFacv: number | null;
  inicio: string;
};

/**
 * Comprueba lo que llega para abrir una temporada. Mira también los TIPOS: la acción se
 * puede llamar a mano desde el navegador, y un `inicio` que no es texto acabaría en un
 * error de Postgres a mitad del cambio de temporada.
 *
 * - `nombre`: entre 3 y 80 caracteres, sin espacios de sobra.
 * - `calendarioIdFacv`: null (sin dato todavía: se pondrá desde Equipos cuando la FACV
 *   publique el calendario) o un entero positivo.
 * - `inicio`: YYYY-MM-DD que exista. Es la fecha desde la que se aceptan jornadas.
 */
export function validarTemporadaNueva(
  nombre: string,
  calendarioIdFacv: number | null,
  inicio: string
): { datos: TemporadaNueva } | { error: string } {
  if (typeof nombre !== "string") return { error: "Escribe el nombre de la temporada." };
  const limpio = limpiarNombre(nombre);
  if (limpio.length < LARGO_MINIMO) return { error: "Escribe el nombre de la temporada." };
  if (limpio.length > LARGO_MAXIMO) {
    return { error: `El nombre de la temporada no puede pasar de ${LARGO_MAXIMO} caracteres.` };
  }

  if (
    calendarioIdFacv !== null &&
    !(
      typeof calendarioIdFacv === "number" &&
      Number.isInteger(calendarioIdFacv) &&
      calendarioIdFacv > 0 &&
      calendarioIdFacv <= 2147483647
    )
  ) {
    return { error: "El id del calendario FACV tiene que ser un número entero positivo." };
  }

  if (typeof inicio !== "string" || !fechaValida(inicio)) {
    return { error: "La fecha de inicio no es válida." };
  }

  return { datos: { nombre: limpio, calendarioIdFacv, inicio } };
}

/**
 * ¿Ha vuelto a escribir el nombre de la temporada? Es la confirmación de abrirla, igual
 * que "BORRAR" en Perfil: un segundo toque se da sin leer, un nombre escrito no.
 *
 * Da igual mayúsculas y espacios de sobra (el teclado del móvil los pone solo); un
 * nombre vacío nunca confirma.
 */
export function nombreConfirmado(nombre: string, escrito: string): boolean {
  const esperado = limpiarNombre(nombre).toLowerCase();
  return esperado.length > 0 && limpiarNombre(escrito).toLowerCase() === esperado;
}

/** Una fila de `force_order`, lo justo para comparar dos órdenes. */
export type FilaOrdenFuerza = { player_id: string; numero: number; bis_index: number };

/**
 * ¿Son el mismo orden de fuerza? Mismas personas en los mismos números (y bis), sin
 * mirar el ELO ni el orden de las filas.
 *
 * PARA QUÉ: la FACV no avisa de si ya ha publicado el orden nuevo. Si se abre la
 * temporada antes, la sincronización trae el de la temporada pasada sin ningún error, y
 * nadie lo notaría hasta la primera convocatoria. Dos órdenes vacíos no cuentan: no hay
 * nada repetido que avisar.
 */
export function mismoOrden(
  nuevo: readonly FilaOrdenFuerza[],
  anterior: readonly FilaOrdenFuerza[]
): boolean {
  if (nuevo.length === 0 || nuevo.length !== anterior.length) return false;
  const clave = (f: FilaOrdenFuerza) => `${f.player_id}/${f.numero}/${f.bis_index}`;
  const claves = new Set(anterior.map(clave));
  return nuevo.every((f) => claves.has(clave(f)));
}

export const AVISO_ORDEN_REPETIDO =
  "El orden de fuerza que hay ahora en la FACV es igual al de la temporada anterior: " +
  "puede que la FACV aún no haya publicado el nuevo. Revísalo y vuelve a pulsar " +
  "Sincronizar cuando salga.";
