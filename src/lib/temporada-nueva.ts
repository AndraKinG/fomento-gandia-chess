/**
 * Reglas puras de "Abrir temporada nueva" (Admin → ELO de los socios).
 *
 * VIVEN AQUÍ Y NO EN `admin/orden-fuerza/actions.ts` a propósito: todo lo que se exporta
 * de un fichero `"use server"` es una acción que el navegador puede llamar, y esto son
 * solo reglas — las usan la acción (que decide) y la caja de la pantalla (que habilita
 * el botón).
 */

import { BIS_MANUAL_DESDE } from "@/lib/elo/colocar-ficha";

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
 * PARA QUÉ: la FACV no avisa de si ya ha publicado el orden nuevo. Si se pregunta antes,
 * su página enseña el de la temporada pasada sin ningún error. Dos órdenes vacíos no
 * cuentan: no hay nada repetido.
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

/**
 * Las filas de fichas de verdad: fuera las de prueba (`players.de_prueba`, las del
 * ensayo en los números 901-910). La FACV nunca las trae, así que con ellas dentro una
 * temporada vieja nunca sería "igual" a lo que enseña la FACV.
 */
export function filasDeVerdad(
  filas: readonly (FilaOrdenFuerza & { de_prueba?: boolean | null })[]
): FilaOrdenFuerza[] {
  return filas
    .filter((f) => f.de_prueba !== true)
    .map(({ player_id, numero, bis_index }) => ({ player_id, numero, bis_index }));
}

/**
 * Con menos filas que esto en la página de la FACV no se decide que sea un orden viejo:
 * con muy pocas, el 90 % sale por casualidad (y el orden real tiene unas 45).
 */
export const MIN_FILAS_ORDEN_VIEJO = 10;

/** Proporción de filas de la página que tienen que coincidir con una temporada vieja. */
export const PARECIDO_ORDEN_VIEJO = 0.9;

/**
 * ¿Es lo que enseña la FACV el orden de alguna temporada anterior?
 *
 * LA REGLA (revisión final del Interclubs 2027): si lo es, NO SE IMPORTA NADA. La FACV
 * publica el calendario el 4 de enero y los órdenes el 5; abriendo la temporada el 4 se
 * traía el de 2026, y como la sincronización nunca borra filas, quien se fue del club se
 * quedaba con su número para siempre y el que llegaba a ese número chocaba (23505) cada
 * semana. Se mira contra TODAS las anteriores que se pasen, no solo la última: una
 * temporada de pruebas vacía en medio no debe tapar la de verdad.
 *
 * TOLERANTE, NO IGUALDAD EXACTA (segunda revisión): con `mismoOrden` bastaba una fila de
 * más o de menos para no reconocerlo —una ficha manual metida en la temporada vieja, una
 * fila que la FACV quitó luego, una línea de la página que cayó en una ficha recién
 * creada— y el orden del año pasado volvía a entrar sin avisar. Ahora:
 * - de la temporada vieja no cuentan las filas de la franja manual
 *   (`bis_index >= BIS_MANUAL_DESDE`); las de prueba ya llegan quitadas (`filasDeVerdad`);
 * - se compara por (número, bis, ficha);
 * - es viejo si al menos el 90 % de las filas de la PÁGINA están igual en esa temporada
 *   y la página tiene al menos `MIN_FILAS_ORDEN_VIEJO` filas.
 * Es seguro porque un orden nuevo de verdad renumera: con altas, bajas y cambios de ELO
 * casi nadie se queda en el mismo número. Si alguna vez la FACV publica uno nuevo que se
 * parezca tanto, el admin tiene la casilla "Importar aunque se parezca…" junto al botón
 * de sincronizar (el cron nunca se la salta).
 */
export function esOrdenDeOtraTemporada(
  nuevo: readonly FilaOrdenFuerza[],
  anteriores: readonly (readonly FilaOrdenFuerza[])[]
): boolean {
  if (nuevo.length < MIN_FILAS_ORDEN_VIEJO) return false;
  const clave = (f: FilaOrdenFuerza) => `${f.numero}/${f.bis_index}/${f.player_id}`;
  return anteriores.some((anterior) => {
    const claves = new Set(
      anterior.filter((f) => f.bis_index < BIS_MANUAL_DESDE).map(clave)
    );
    if (claves.size === 0) return false;
    const iguales = nuevo.filter((f) => claves.has(clave(f))).length;
    return iguales / nuevo.length >= PARECIDO_ORDEN_VIEJO;
  });
}

/** Lo que dice la sincronización (botón y cron) cuando la FACV enseña un orden viejo. */
export const AVISO_FACV_ORDEN_VIEJO =
  "La FACV aún enseña el orden de la temporada pasada; no se ha importado nada. " +
  "Cuando publique el nuevo, entrará solo con la sincronización semanal (o pulsando " +
  "Sincronizar con la FACV). Si ya lo ha publicado y se parece mucho al anterior, marca " +
  "\"Importar aunque se parezca al de la temporada pasada\" junto al botón.";

/** Lo que dice "Abrir temporada nueva" cuando la FACV enseña aún el orden viejo. */
export const AVISO_TEMPORADA_SIN_ORDEN =
  "La FACV todavía enseña el orden de fuerza de la temporada pasada, así que no se ha " +
  "importado. La temporada está abierta y activa, y el calendario ya se puede usar " +
  "(Equipos y capitanes). El orden de fuerza entrará solo con la sincronización semanal " +
  "cuando la FACV lo publique (el 5 de enero), o antes si pulsas Sincronizar con la FACV " +
  "en esta página.";

/** Una temporada tal como se lee para detectar un doble toque. */
export type TemporadaReciente = { id: string; nombre: string; created_at: string };

/** Cuánto vale una temporada recién creada como "la misma petición" (un doble toque). */
export const VENTANA_DOBLE_TOQUE_MS = 60_000;

/**
 * La temporada con ese nombre creada hace menos de un minuto, o null.
 *
 * PARA QUÉ: dos toques seguidos en "Abrir temporada" son dos peticiones a la vez. La
 * segunda, al chocar con el nombre único, deshacía su alta y REACTIVABA la temporada
 * vieja, dejando desactivada la nueva que acababa de crear la primera. Con esto la
 * segunda se reconoce como repetida y no toca nada.
 */
export function peticionRepetida(
  temporadas: readonly TemporadaReciente[],
  nombre: string,
  ahora: Date
): TemporadaReciente | null {
  const buscado = limpiarNombre(nombre).toLowerCase();
  return (
    temporadas.find((t) => {
      if (limpiarNombre(String(t.nombre)).toLowerCase() !== buscado) return false;
      const creada = new Date(t.created_at).getTime();
      if (Number.isNaN(creada)) return false;
      return ahora.getTime() - creada < VENTANA_DOBLE_TOQUE_MS;
    }) ?? null
  );
}
