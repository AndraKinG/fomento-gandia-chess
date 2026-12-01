/**
 * Reglas puras de "Borrar mi cuenta" (Perfil).
 *
 * VIVEN AQUÍ Y NO EN `perfil/actions.ts` a propósito: todo lo que se exporta de un
 * fichero `"use server"` es una acción que el navegador puede llamar, y estas dos
 * funciones son solo reglas — las usan la acción (que decide) y la caja del perfil
 * (que habilita el botón).
 */

/** La palabra que hay que escribir para confirmar. */
export const PALABRA_CONFIRMACION = "BORRAR";

/**
 * ¿Ha escrito la palabra de confirmación?
 *
 * Da igual mayúsculas o minúsculas y los espacios de alrededor: en el móvil el teclado
 * pone la primera en mayúscula o un espacio al final sin que nadie lo pida, y la gracia
 * de escribirla es que no se borre por un toque despistado, no hacer tropezar a quien sí
 * quiere irse. Cualquier otra cosa ("BORRA", "borrar cuenta") no vale.
 */
export function confirmacionValida(texto: string): boolean {
  return texto.trim().toUpperCase() === PALABRA_CONFIRMACION;
}

/**
 * ¿Es `yo` el único administrador del club?
 *
 * `admins` junta dos fuentes (la columna vieja `profiles.is_admin` y el rol `admin` de
 * `member_roles`), así que el mismo id puede venir repetido: eso sigue siendo UNA
 * persona. Si `yo` no es admin, no hay nada que proteger.
 */
export function esUltimoAdmin(yo: string, admins: readonly string[]): boolean {
  return admins.includes(yo) && admins.every((id) => id === yo);
}
