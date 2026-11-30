import type { MetadataRoute } from "next";
import { URL_APP } from "@/lib/compartir/mensaje";

/**
 * Qué robots entran y dónde.
 *
 * LOS BUSCADORES, A LA WEB PÚBLICA (decisión del propietario, 2026-11-30, con el
 * rediseño de la portada). Hasta entonces `robots.txt` prohibía todo —la regla de cuando
 * la web entera era privada— y contradecía el `index, follow` de la portada: el club no
 * salía en Google y solo llegaba quien tenía el enlace. Ahora entran a la portada y a
 * `/unirse`, que son las dos páginas hechas para quien todavía no conoce el club.
 *
 * LO DEMÁS SE LES PIDE QUE NO LO MIREN: la zona de socios, las pantallas de cuenta y la
 * API. No hay nada que indexar ahí —sin sesión, todo acaba en el login— y una lista de
 * resultados llena de "Entrar" no ayuda a nadie a encontrar el club.
 *
 * LOS DE VISTA PREVIA, A TODO, Y SIN ESO NO HAY TARJETA EN WHATSAPP. Estos robots no
 * indexan nada: piden la página UNA vez para leer el título y la imagen y pintar la
 * tarjeta del enlace. Los socios comparten enlaces de `/club/...` (un torneo, una
 * jornada), y con la regla general ni llegarían a pedirlos.
 *
 * NO ABRE NADA PRIVADO, y conviene tenerlo claro: `robots.txt` nunca ha sido seguridad,
 * es una petición de cortesía. Lo que protege la zona de socios es la sesión y la RLS.
 */
const VISTA_PREVIA = [
  "WhatsApp",
  "facebookexternalhit",
  "Facebot",
  "TelegramBot",
  "Twitterbot",
  "Slackbot-LinkExpanding",
  "Discordbot",
];

const PRIVADO = [
  "/club",
  "/api",
  "/auth",
  "/login",
  "/registro",
  "/recuperar",
  "/nueva-contrasena",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: VISTA_PREVIA, allow: "/" },
      { userAgent: "*", allow: "/", disallow: PRIVADO },
    ],
    sitemap: `${URL_APP}/sitemap.xml`,
  };
}
