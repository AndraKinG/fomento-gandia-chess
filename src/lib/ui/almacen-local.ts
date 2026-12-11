/**
 * El ÚNICO sitio de la app que toca `localStorage` (2026-12-11).
 *
 * POR QUÉ: un socio con Chrome en Android y los datos de sitios bloqueados abrió
 * Perfil y la pantalla reventó con "Failed to read the 'localStorage' property from
 * 'Window': Access is denied for this document" (Admin → Errores). En esos navegadores
 * no es que `getItem` falle: es que solo con NOMBRAR `window.localStorage` ya lanza.
 * El selector de tema lo leía a pelo dentro de un `useSyncExternalStore` y se llevaba
 * la pantalla entera por delante. Otros dos sitios ya se defendían con su `try`; uno
 * no, y bastaba uno.
 *
 * Así que aquí van los `try` una sola vez, y una regla de ESLint (`eslint.config.mjs`)
 * prohíbe usar `localStorage`/`sessionStorage` en cualquier otro fichero: la próxima
 * vez que alguien lo necesite, el lint le manda aquí.
 *
 * Lo guardado aquí es siempre COMODIDAD de quien mira (tema, un aviso ya visto…): si
 * no se puede leer o guardar, la app funciona igual y solo se olvida de eso.
 */

type AlmacenMinimo = {
  getItem(clave: string): string | null;
  setItem(clave: string, valor: string): void;
};

/** El almacén, o null si no hay (servidor) o el navegador lo prohíbe. */
function almacen(): AlmacenMinimo | null {
  try {
    if (typeof window === "undefined") return null;
    // Este fichero está fuera de la regla del lint que prohíbe `localStorage` (eslint.config.mjs).
    return window.localStorage as AlmacenMinimo;
  } catch {
    return null;
  }
}

/** Lee una clave; null si no existe o no se puede leer. Nunca lanza. */
export function leerLocal(clave: string): string | null {
  try {
    return almacen()?.getItem(clave) ?? null;
  } catch {
    return null;
  }
}

/** Guarda una clave; devuelve si lo consiguió. Nunca lanza. */
export function guardarLocal(clave: string, valor: string): boolean {
  try {
    const a = almacen();
    if (!a) return false;
    a.setItem(clave, valor);
    return true;
  } catch {
    return false;
  }
}
