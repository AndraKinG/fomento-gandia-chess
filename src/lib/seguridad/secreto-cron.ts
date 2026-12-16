import { createHash, timingSafeEqual } from "node:crypto";

/**
 * ¿La cabecera `Authorization` trae el `CRON_SECRET`? La usan las dos rutas de cron
 * (`/api/cron/director` y `/api/cron/rondas`).
 *
 * A TIEMPO CONSTANTE (repaso del 2026-12-16): antes era un `!==`, que para en el primer
 * carácter distinto y en teoría deja adivinar el secreto midiendo cuánto tarda la
 * respuesta. Por la red de Vercel es poco práctico, pero cuesta lo mismo hacerlo bien.
 * Se comparan los SHA-256 de los dos textos porque `timingSafeEqual` exige la misma
 * longitud, y así tampoco se delata cuánto mide el secreto.
 *
 * Sin secreto configurado no entra nadie: un `CRON_SECRET` vacío no puede abrir la puerta.
 */
export function cronAutorizado(cabecera: string | null, secreto: string | undefined): boolean {
  if (!secreto || !cabecera) return false;
  const recibido = createHash("sha256").update(cabecera).digest();
  const esperado = createHash("sha256").update(`Bearer ${secreto}`).digest();
  return timingSafeEqual(recibido, esperado);
}
