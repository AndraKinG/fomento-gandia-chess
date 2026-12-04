import { normalizaNombre } from "@/lib/import/facv-calendario";

/**
 * Cruce de nombres de personas entre fuentes que no los escriben igual.
 *
 * EL PROBLEMA, medido sobre los datos reales del club: `players.nombre` tiene DOS
 * FORMATOS mezclados —"Aalbersberg Kroon, Pedro" en las fichas que vinieron del orden
 * de fuerza de la FACV y "Borja Gregori Olivares" en las que se metieron a mano— y las
 * actas de chess-results usan siempre el primero. Comparando las cadenas normalizadas
 * cruzaban CERO de 248 tableros, y el fallo no daba ningún error: simplemente ninguna
 * fila quedaba enlazada a su socio.
 *
 * LA SOLUCIÓN es comparar el CONJUNTO de palabras, que no depende del orden:
 * "Gregori Olivares, Borja" y "Borja Gregori Olivares" dan los dos
 * {borja, gregori, olivares}.
 *
 * Y ADEMÁS UNA SEGUNDA PASADA TOLERANTE, porque chess-results MUTILA nombres de
 * cuatro maneras distintas — las cuatro vistas en las actas reales de 2026:
 *
 *   1. Guiones: "Mafe-Coll, Lorenzo" (la ficha dice "Lorenzo Mafé Coll").
 *   2. Nombres truncados: "Lloren" por "Llorenç" (se comió la ç y lo que seguía).
 *   3. Nombres de pila que faltan: "Hernandez Gonzalez, Jairo" cuando la ficha es
 *      "Jairo Manuel Hernández González" — el "Manuel" no viaja.
 *   4. El año de nacimiento pegado: "..., Manuel 1969", para distinguir tocayos.
 *
 * La segunda pasada acepta una ficha si CADA palabra del acta casa con una palabra
 * DISTINTA de la ficha (igual, o la de la ficha empieza por la del acta con 4+
 * letras), y solo si UNA ÚNICA ficha cumple. En cuanto dos fichas valdrían, no se
 * enlaza ninguna: es preferible dejar el tablero sin ficha —se enseña igual, con el
 * nombre del acta— que colgárselo al socio equivocado.
 *
 * Los APODOS: hay socios cuya ficha va con el nombre de uso ("Ximo") y el acta con
 * el de pila ("Joaquim"). Eso no lo arregla ninguna cadena: la ficha puede llevar
 * un `alias` (migración 0035) cuyas palabras cuentan como propias al cruzar.
 */

/** Palabras del nombre, normalizadas, sin duplicados y sin años de nacimiento. */
export function palabrasNombre(nombre: string): string[] {
  return [
    ...new Set(
      normalizaNombre(nombre)
        // El guion y el apóstrofo parten palabra: "mafe-coll" son dos apellidos.
        .replace(/[.,\-']/g, " ")
        .split(/\s+/)
        .filter((p) => p.length > 0 && !/^(?:19|20)\d{2}$/.test(p))
    ),
  ].sort();
}

/** Clave exacta de un nombre: sus palabras ordenadas. */
export function claveNombre(nombre: string): string {
  return palabrasNombre(nombre).join(" ");
}

export type FichaConNombre = {
  id: string;
  nombre: string;
  /** Nombres alternativos (apodo, nombre de pila oficial…), si los hay. */
  alias?: string | null;
};

export type IndiceFichas = {
  /** Clave exacta → id, sin las ambiguas. */
  exacto: Map<string, string>;
  /** Todas las fichas con sus palabras (nombre + alias), para la pasada tolerante. */
  fichas: { id: string; palabras: string[] }[];
};

/**
 * Índice de fichas para cruzar nombres.
 *
 * Las claves exactas que apuntarían a más de una ficha se eliminan del índice, no
 * se quedan con la primera.
 */
export function indicePorNombre(fichas: readonly FichaConNombre[]): IndiceFichas {
  const cuantas = new Map<string, number>();
  const exacto = new Map<string, string>();
  const conPalabras: IndiceFichas["fichas"] = [];

  for (const f of fichas) {
    const propias = palabrasNombre(f.alias ? `${f.nombre} ${f.alias}` : f.nombre);
    if (propias.length === 0) continue;
    conPalabras.push({ id: f.id, palabras: propias });

    // La clave exacta va SIN el alias: el alias suma tolerancia, no cambia la
    // identidad exacta del nombre tal como está escrito.
    const clave = claveNombre(f.nombre);
    cuantas.set(clave, (cuantas.get(clave) ?? 0) + 1);
    exacto.set(clave, f.id);
  }
  for (const [clave, n] of cuantas) {
    if (n > 1) exacto.delete(clave);
  }
  return { exacto, fichas: conPalabras };
}

/** ¿Casa cada palabra del acta con una palabra DISTINTA de la ficha? */
function casan(delActa: string[], deLaFicha: string[]): boolean {
  const libres = [...deLaFicha];
  for (const palabra of delActa) {
    const i = libres.findIndex(
      (candidata) =>
        candidata === palabra || (palabra.length >= 4 && candidata.startsWith(palabra))
    );
    if (i === -1) return false;
    libres.splice(i, 1);
  }
  return true;
}

/** Id de la ficha que corresponde a `nombre`, o null si no hay una sola clara. */
export function buscarFicha(nombre: string, indice: IndiceFichas): string | null {
  const exacta = indice.exacto.get(claveNombre(nombre));
  if (exacta) return exacta;

  // Pasada tolerante. Con MENOS de dos palabras no se intenta: un solo apellido
  // casaría con media plantilla.
  const palabras = palabrasNombre(nombre);
  if (palabras.length < 2) return null;

  const candidatas = indice.fichas.filter((f) => casan(palabras, f.palabras));
  return candidatas.length === 1 ? candidatas[0].id : null;
}

/**
 * ¿Puede ser la misma persona una ficha con `fideFicha` y una línea con `fideLinea`?
 * Solo NO cuando las dos traen un FIDE y son distintos: eso prueba que son dos personas,
 * por mucho que se llamen igual.
 */
export function fideCompatible(fideLinea: string | null, fideFicha: string | null): boolean {
  return !fideLinea || !fideFicha || fideLinea === fideFicha;
}

/** Ficha encontrada para una línea del orden de fuerza, y si fue por nombre aproximado. */
export type CruceDelOrden = { id: string; aproximada: boolean };

/**
 * Ficha para una línea del ORDEN DE FUERZA que no se encontró por id (sincronización con
 * la FACV e importación manual de respaldo).
 *
 * MÁS ESTRICTO QUE `buscarFicha` cuando la línea trae ID FIDE (revisiones de la tarea 4a
 * de Interclubs 2027): quien llama le estampa luego ese FIDE a la ficha, así que un cruce
 * equivocado no solo enlazaba la fila a otra persona, sino que dejaba a esa persona con
 * un FIDE ajeno para siempre. Por eso, con FIDE en la línea:
 *   - la clave EXACTA del nombre vale si la ficha no tiene OTRO FIDE;
 *   - la pasada tolerante (nombres de pila que faltan, truncados, palabras del `alias`)
 *     vale solo si UNA ÚNICA ficha de todas casa y esa ficha no tiene OTRO FIDE. Se
 *     devuelve con `aproximada: true` para que quien llama lo AVISE
 *     (`avisoCruceAproximado`): es justo el caso de la ficha hecha a mano antes de
 *     federarse, que hay que fundir, pero el admin tiene que poder comprobarlo;
 *   - nunca una ficha que ya tenga OTRO FIDE: eso prueba que son dos personas.
 * Si no cuadra, se devuelve null y quien llama crea una ficha nueva: un duplicado se
 * funde a mano, un socio con la ficha de otro no se ve.
 *
 * Sin FIDE en la línea, lo de siempre: `buscarFicha` con su pasada tolerante, sin marcar.
 */
export function buscarFichaDelOrden(
  nombre: string,
  fideId: string | null,
  indice: IndiceFichas,
  fidePorFicha: ReadonlyMap<string, string | null>
): CruceDelOrden | null {
  if (!fideId) {
    const id = buscarFicha(nombre, indice);
    return id ? { id, aproximada: false } : null;
  }
  const compatible = (id: string) => fideCompatible(fideId, fidePorFicha.get(id) ?? null);

  const exacta = indice.exacto.get(claveNombre(nombre));
  if (exacta) return compatible(exacta) ? { id: exacta, aproximada: false } : null;

  // Sin clave exacta, `buscarFicha` va directa a la pasada tolerante y solo devuelve una
  // ficha si es la ÚNICA que casa entre todas.
  const aproximada = buscarFicha(nombre, indice);
  return aproximada && compatible(aproximada) ? { id: aproximada, aproximada: true } : null;
}

/** El aviso de un cruce aproximado, para que el admin lo compruebe ficha a ficha. */
export function avisoCruceAproximado(lineaFacv: string, nombreFicha: string): string {
  return `${lineaFacv} se ha unido por nombre aproximado a la ficha ${nombreFicha}: compruébalo.`;
}
