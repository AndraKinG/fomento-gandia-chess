import type { NextConfig } from "next";

/**
 * Cabeceras de seguridad para todas las respuestas.
 *
 * POR QUÉ (auditoría del 2026-10-08): producción solo llevaba HSTS, que lo pone Vercel por
 * su cuenta. Sin `frame-ancestors` ni `X-Frame-Options`, la pantalla de login —y la de
 * aprobar vinculaciones, y la de dar de baja— se podía cargar DENTRO de otra web, invisible,
 * y hacer que alguien pulsara en ella creyendo pulsar otra cosa (clickjacking). Comprobado
 * con `curl` antes de este cambio.
 *
 * LO QUE SE PONE ES LO QUE NO PUEDE ROMPER NADA, y cada pieza se comprobó contra el código:
 *
 * - `X-Frame-Options: DENY`: nadie nos mete en un iframe. La app no se carga dentro de
 *   ningún sitio a propósito. Su pareja moderna, la CSP `frame-ancestors 'none'` (con
 *   `form-action`, `object-src` y `base-uri`), YA NO VA AQUÍ: ver abajo.
 * - `nosniff`: el navegador no adivina el tipo de un fichero, así que un texto subido no se
 *   puede ejecutar como script.
 * - `Referrer-Policy`: al pinchar un enlace de fuera (la FACV, ChessPairings) no se manda la
 *   ruta completa de la que se viene — que puede llevar ids de partidas o de fichas.
 * - `Permissions-Policy`: se cierran cámara, micrófono y geolocalización, que la app NO usa.
 *   **No** se tocan compartir, portapapeles ni notificaciones, que SÍ usa (`BotonCompartir`,
 *   copiar enlaces, avisos push): cerrarlas los rompería sin un solo error visible.
 *
 * NINGUNA CSP VA AQUÍ (desde el 2026-10-08): la pone el proxy (`src/proxy.ts`), una sola
 * cabecera con todo, política en `src/lib/seguridad/csp.ts`. La base (`frame-ancestors`...)
 * estaba aquí, pero en VERCEL acababa llegando a la página como cabecera
 * `content-security-policy` de la PETICIÓN; Next busca el nonce PRIMERO ahí, encontraba
 * esta (sin `script-src`) y sus scripts salían sin nonce. En local no pasaba.
 */
const CABECERAS_SEGURIDAD = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

// Las fotos de las noticias viven en el bucket público `noticias` de Supabase: `next/image`
// solo optimiza hosts declarados. Las portadas por defecto son `.svg` locales y Next las
// sirve sin optimizar por su cuenta (no hace falta `dangerouslyAllowSVG`).
const urlSupabase = process.env.NEXT_PUBLIC_SUPABASE_URL;
const hostSupabase = urlSupabase ? new URL(urlSupabase) : null;

const nextConfig: NextConfig = {
  // Sin la cabecera `X-Powered-By: Next.js`: le decía a cualquiera con qué está hecha la
  // web sin servir para nada (auditorías del 2026-11-10 y 2026-12-01).
  poweredByHeader: false,
  images: {
    remotePatterns: hostSupabase
      ? [
          {
            protocol: hostSupabase.protocol === "http:" ? "http" : "https",
            hostname: hostSupabase.hostname,
            port: hostSupabase.port,
            pathname: "/storage/v1/object/public/noticias/**",
          },
        ]
      : [],
  },
  async headers() {
    return [{ source: "/:path*", headers: CABECERAS_SEGURIDAD }];
  },
};

export default nextConfig;
