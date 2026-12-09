/**
 * El menú lateral de escritorio se puede plegar a solo iconos (petición del
 * propietario, 2026-12-09: ganar ancho en pantalla).
 *
 * SE RECUERDA EN UNA COOKIE, y no en `localStorage` ni en la base:
 * - En `localStorage` solo lo sabe el navegador, así que el servidor pintaría el menú
 *   abierto y al cargar se plegaría de golpe: un salto en cada página.
 * - Con la cookie, el layout la lee en el servidor y el menú sale ya plegado.
 * - No va a la base porque es cosa de ESTE ordenador: plegado en el portátil no
 *   tiene por qué estarlo en el monitor grande de casa.
 *
 * Va en un fichero aparte y no en `Navegacion.tsx` porque aquel es `"use client"`, y
 * una constante importada de ahí desde el layout (servidor) no llega como valor.
 */
export const COOKIE_MENU_PLEGADO = "menu_plegado";

/** Un año: es una preferencia, no una sesión. */
const UN_ANO_EN_SEGUNDOS = 60 * 60 * 24 * 365;

/** Lo que vale la cookie para "plegado". Cualquier otra cosa (o ninguna) = abierto. */
export function estaPlegado(valor: string | undefined): boolean {
  return valor === "1";
}

/** La cookie tal como la escribe el navegador al pulsar el botón. */
export function cookieMenuPlegado(plegado: boolean): string {
  return `${COOKIE_MENU_PLEGADO}=${plegado ? "1" : "0"}; path=/; max-age=${UN_ANO_EN_SEGUNDOS}; samesite=lax`;
}
