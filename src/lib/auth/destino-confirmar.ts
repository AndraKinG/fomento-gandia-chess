import { rutaDeVuelta } from "@/lib/auth/volver";

/**
 * A dónde manda `/auth/confirm` después de canjear el token del correo, con `?next=`.
 *
 * HACE FALTA DESDE QUE HAY RECUPERACIÓN DE CONTRASEÑA (2026-09-23): confirmar un email
 * y recuperar la contraseña llegan los dos por `/auth/confirm`, pero acaban en sitios
 * distintos: uno en la app, el otro en la pantalla de escribir la nueva.
 *
 * LISTA CERRADA, NO "EMPIEZA POR /" (repaso del 2026-12-16). Antes se aceptaba cualquier
 * `next` que empezara por `/` y no por `//`, y eso dejaba pasar `/\otra-web.com`
 * (`%2F%5C` en la dirección) o `/<tabulador>/otra-web.com`: el navegador lee la `\` como
 * `/` y se salta el tabulador, así que acababa en `//otra-web.com`, OTRA WEB. Era un
 * redirect abierto: un enlace con nuestro dominio, y además con un token de verdad de
 * nuestro correo, que llevaba a una copia del login para robar la contraseña. Ahora solo
 * valen `/nueva-contrasena` (la recuperación) y las rutas de la app de socios, con la
 * misma regla que el `?volver=` del login (`rutaDeVuelta`).
 *
 * `type` es el que trae el enlace (`recovery`, `email`, `signup`...).
 */
export function destinoTrasConfirmar(next: string | null, type: string | null): string {
  if (next === "/nueva-contrasena") return next;
  const deLaApp = rutaDeVuelta(next);
  if (deLaApp) return deLaApp;
  // UNA RECUPERACIÓN ACABA SIEMPRE EN LA PANTALLA DE PONER LA CONTRASEÑA, aunque el
  // enlace no traiga `next`. Pasa con el botón "Send password recovery" del panel de
  // Supabase, que es el que usará la junta para desatascar a un socio: ese correo lo
  // compone Supabase y no lleva nuestro parámetro. Sin esto, el socio entraba en la app
  // con sesión y sin haber cambiado nada, creyendo que ya estaba resuelto, y al
  // siguiente inicio de sesión volvía a quedarse fuera.
  if (type === "recovery") return "/nueva-contrasena";
  // A /club por defecto: quien acaba de confirmar su email es un socio entrando, no una
  // visita que llega a la web pública.
  return "/club";
}
