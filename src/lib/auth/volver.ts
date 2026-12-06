/**
 * VOLVER A DONDE SE IBA DESPUÉS DE ENTRAR (2026-12-06, petición del propietario).
 *
 * El enlace de un torneo compartido por WhatsApp lleva a `/club/jugar/torneos/<id>`. Sin
 * sesión, el proxy manda a `/login?volver=<esa ruta>` y, al entrar, se vuelve allí y no
 * al inicio: quien pulsa el enlace quiere apuntarse a ESE torneo, no buscarlo.
 *
 * SOLO RUTAS DE LA APP DE SOCIOS. `volver` llega en la dirección, así que cualquiera puede
 * escribir lo que quiera: si se aceptara `//otro-sitio.com` o `https://...`, el login del
 * club serviría para mandar a la gente a una web falsa justo después de poner su
 * contraseña. Por eso: empieza por `/club`, nada de `//` ni `\`, ni caracteres de control,
 * y con un tope de largo.
 */
export function rutaDeVuelta(valor: unknown): string | null {
  if (typeof valor !== "string") return null;
  if (valor.length > 300) return null;
  if (valor !== "/club" && !valor.startsWith("/club/") && !valor.startsWith("/club?")) return null;
  if (valor.includes("//") || valor.includes("\\")) return null;
  if (/[\u0000-\u001f\u007f]/.test(valor)) return null;
  return valor;
}
