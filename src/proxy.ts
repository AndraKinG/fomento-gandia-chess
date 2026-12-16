import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { nuevoNonce, politicaCompleta } from "@/lib/seguridad/csp";
import { usuarioDeSesion } from "@/lib/auth/usuario";
import { rutaDeVuelta } from "@/lib/auth/volver";

/**
 * Prefijo de la zona de socios. Todo lo que empiece por aquí exige sesión;
 * el resto (web pública, login, registro, confirmación de email) es abierto.
 *
 * Antes era al revés —protegido por defecto con una lista de excepciones— porque
 * la app ocupaba el dominio entero. Con web pública delante, la lista de
 * excepciones habría crecido con cada página nueva del sitio y un olvido
 * significaba dejar una página pública detrás del login.
 */
const ZONA_SOCIOS = "/club";

/**
 * Qué hace la CSP: `false` = SOLO INFORMAR (no bloquea nada, avisa en Admin → Errores);
 * `true` = BLOQUEAR. Se pasa a `true` cuando una semana de uso real no dé avisos de
 * nuestras pantallas (ver `src/lib/seguridad/csp.ts`).
 *
 * BLOQUEANDO DESDE EL 2026-10-16, decisión del propietario. La condición que se puso el
 * 2026-10-08 se cumplió: ocho días de uso real con socios dentro y CERO avisos de CSP en
 * Admin → Errores, con la tubería demostradamente viva (los cinco avisos del fallo del
 * nonce llegaron por ahí ese mismo día).
 *
 * SI ALGO SE ROMPE: un script sin nonce ya no avisa, se queda sin ejecutar y la pantalla
 * no da ningún error — un botón que no hace nada, el tablero que no se mueve. Se vuelve
 * atrás poniendo esto a `false` y desplegando; no hay nada más que deshacer.
 */
const CSP_BLOQUEA = true;
const CABECERA_CSP = CSP_BLOQUEA ? "content-security-policy" : "content-security-policy-report-only";

export async function proxy(request: NextRequest) {
  // CSP: un nonce nuevo por petición. Va en la cabecera de la PETICIÓN porque es de ahí
  // de donde lo lee Next para ponerlo en sus scripts, y en `x-nonce` para el script del
  // tema del layout. Se hace ANTES de crear la respuesta: el `NextResponse.next({ request })`
  // de abajo reenvía estas cabeceras a la página.
  //
  // UNA SOLA CABECERA DE CSP, Y NINGUNA OTRA (lección del 2026-10-08): las cabeceras de la
  // RESPUESTA acaban copiadas también en la petición que lee Next, y Next busca el nonce
  // PRIMERO en `content-security-policy`. Con una segunda CSP sin `script-src` (la base
  // de `next.config.ts` en Vercel, o puesta aquí) Next leía esa, no encontraba nonce y
  // sus scripts salían sin él. Por eso la base va DENTRO de esta (`politicaCompleta`).
  const nonce = nuevoNonce();
  const csp = politicaCompleta(nonce, process.env.NODE_ENV === "development");
  request.headers.set("x-nonce", nonce);
  request.headers.set(CABECERA_CSP, csp);

  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (all) => {
          all.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          all.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // Se llama en todas las rutas, no solo en /club: además de comprobar la
  // sesión, es lo que refresca las cookies de Supabase cuando el token está a
  // punto de caducar. Si solo corriera en la zona de socios, a un socio que se
  // quedara leyendo la web pública se le caducaría la sesión.
  //
  // CON `getClaims()` Y NO `getUser()` (2026-10-08): comprueba la firma del token
  // aquí mismo, sin el viaje a Supabase que hacía `getUser()` en CADA petición.
  // Renovar sigue igual: `getClaims()` pasa por `getSession()`, que es quien
  // refresca el token caducado y llama a `setAll` de arriba con las cookies
  // nuevas. Por qué basta para dejar pasar o no: `src/lib/auth/usuario.ts`.
  const user = await usuarioDeSesion(supabase);

  if (!user && request.nextUrl.pathname.startsWith(ZONA_SOCIOS)) {
    // UNA ACCIÓN (un botón que guarda algo) SIN SESIÓN no se redirige: el navegador
    // seguiría la redirección, recibiría la página de entrar en vez de la respuesta de la
    // acción y Next diría "An unexpected response was received from the server", que no
    // explica nada. Con 401 y texto plano, Next enseña este texto tal cual (2026-12-06).
    if (request.headers.has("next-action")) {
      return new NextResponse("Tu sesión ha caducado. Vuelve a entrar.", {
        status: 401,
        headers: { "content-type": "text/plain" },
      });
    }
    // CON `volver` (2026-12-06): al entrar se vuelve a la pantalla pedida (un torneo
    // compartido por WhatsApp, por ejemplo) y no al inicio. Lo valida `rutaDeVuelta`.
    const pedida = request.nextUrl.pathname + request.nextUrl.search;
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    if (pedida !== ZONA_SOCIOS && rutaDeVuelta(pedida)) url.searchParams.set("volver", pedida);
    return NextResponse.redirect(url);
  }

  response.headers.set(CABECERA_CSP, csp);
  return response;
}

/**
 * Se excluyen los ficheros estáticos y los crons.
 *
 * Los iconos van por extensión (`.png`, `.svg`, `.ico`) y no uno a uno: son seis
 * ficheros que además se regeneran con `scripts/generar-iconos.mjs`, y una lista
 * nominal se queda desactualizada en cuanto se añade uno. Cada petición que llega
 * aquí lee la sesión (`getClaims()`, y a veces renueva el token contra Supabase), así
 * que dejar pasar los iconos es gastar por nada.
 *
 * `api/errores` tampoco pasa: recibe los fallos del navegador sin sesión a propósito (puede
 * fallar el login), así que comprobarla ahí sería una llamada a Supabase por cada error.
 * `api/csp`, por lo mismo: recibe los avisos de la CSP de scripts.
 *
 * LAS EXTENSIONES DE IMAGEN, SOLO FUERA DE `/club` (`(?!club/)`, repaso del 2026-12-16).
 * Antes la excepción valía para cualquier ruta, y una de la zona de socios que acabara en
 * `.png` o `.svg` (`/club/socios/x.png`, `/club/jugar/torneos/x.svg`: el final es un
 * parámetro y se puede escribir cualquier cosa) se saltaba el proxy: sin su comprobación
 * de sesión y SIN CABECERA CSP. La sesión la paraba igual el layout de `/club`, pero la
 * página salía sin CSP. Ningún fichero de `public/` vive bajo `/club`, así que no se
 * pierde nada. Comprobado con `next start`: `/%63lub` y `/CLUB` dan 404, no hay forma de
 * escribir `/club` que el proxy no reconozca y Next sí.
 */
export const config = {
  matcher: [
    "/((?!_next/static|_next/image|manifest.json|sw.js|robots.txt|api/cron|api/push|api/errores|api/csp|(?!club/).*\\.(?:png|jpg|jpeg|svg|ico|webmanifest)$).*)",
  ],
};
