import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { headers } from "next/headers";
import { Escudo } from "@/components/ui/Escudo";
import { CaballoDeRonda } from "@/components/inicio/CaballoDeRonda";
import { CLUB, EQUIPOS } from "@/lib/club/publico";
import { SEDE } from "@/lib/club/sede";
import { URL_APP } from "@/lib/compartir/mensaje";
import { ultimasPublicadas } from "@/lib/noticias/publico";
import { TarjetaNoticia } from "@/components/noticias/TarjetaNoticia";

/**
 * La web pública del club (rediseño del 2026-11-30, a petición del propietario).
 *
 * PARA QUÉ ES: que quien llegue —ahora también desde Google— entienda en segundos qué es
 * el club y, si le apetece, se apunte. Todo lo demás está al servicio de eso: el botón de
 * unirse sale arriba y abajo, y la información va en frases que se leen de un vistazo.
 *
 * ESTILO APPLE, en lo que tiene de útil: una idea por pantalla, tipografía enorme con el
 * interletraje cerrado y mucho aire. Una sola animación, pequeña: el caballo de "Dónde
 * jugamos." (`CaballoDeRonda`); la del puente se quitó el mismo día de estrenarla (ver
 * `docs/decisiones.md`). Nada de
 * aparecer al hacer scroll en cada sección: repartir efectos por toda la página es justo
 * lo que hace que una web parezca de plantilla.
 *
 * LOS DATOS salen de `src/lib/club/publico.ts` y `sede.ts`. Lo que allí está pendiente de
 * confirmar no se inventa: se sustituye por "escríbenos y te contamos".
 *
 * Sustituye a la portada de agosto-noviembre (hero 3D con three.js, tablero de la partida
 * de Légal, scroll con inercia): pesaba demasiado para el móvil (auditoría del
 * 2026-11-10).
 */

const TITULO = "Club de Ajedrez Fomento de Gandia · Ajedrez en Gandia";
const DESCRIPCION = `Club de ajedrez en Gandia (València): ${CLUB.socios} socios, tres equipos en la liga de la Federación Valenciana y torneos durante todo el año. Ven a jugar.`;

export const metadata: Metadata = {
  title: TITULO,
  description: DESCRIPCION,
  // La web pública SÍ quiere salir en buscadores (decisión del 2026-11-30); /club no.
  robots: { index: true, follow: true },
  alternates: { canonical: "/" },
  // SIN `openGraph` aquí: si una página define el suyo pierde ENTERO el del layout raíz,
  // imagen incluida (ver `src/app/layout.tsx`).
};

/**
 * Lo que Google entiende sin leer el texto: que esto es un club deportivo de ajedrez en
 * Gandia. Solo datos públicos y confirmados; sin calle, porque no la hay (ver `sede.ts`).
 */
function datosParaBuscadores() {
  return {
    "@context": "https://schema.org",
    "@type": "SportsClub",
    name: CLUB.nombreCompleto,
    sport: "Chess",
    url: URL_APP,
    logo: `${URL_APP}/marca.png`,
    image: `${URL_APP}/logo-club.jpg`,
    description: DESCRIPCION,
    address: {
      "@type": "PostalAddress",
      addressLocality: "Gandia",
      addressRegion: "València",
      addressCountry: "ES",
    },
    ...(CLUB.contacto?.email ? { email: CLUB.contacto.email } : {}),
    ...(CLUB.contacto?.telefono ? { telephone: CLUB.contacto.telefono } : {}),
    ...(CLUB.fundacion ? { foundingDate: String(CLUB.fundacion) } : {}),
  };
}

const TITULO_SECCION =
  "text-[clamp(2.25rem,5vw,4rem)] font-bold leading-[1.05] tracking-[-0.03em] text-tinta";
const TEXTO = "text-lg leading-relaxed text-tinta-suave lg:text-xl";

/** El botón principal. Se repite arriba y abajo: es lo que la página quiere que pase. */
function BotonUnirse({ grande = false }: { grande?: boolean }) {
  return (
    <Link
      href="/unirse"
      className={`inline-flex items-center rounded-full bg-acento-fuerte font-semibold text-sobre-acento transition duration-100 hover:brightness-110 active:scale-[0.97] ${
        grande ? "px-8 py-4 text-lg" : "px-6 py-3"
      }`}
    >
      Quiero unirme
    </Link>
  );
}

/** "Escríbenos": lo que sale donde falta un dato. Lleva al formulario de unirse, que es
 *  por donde la junta recibe las preguntas de quien aún no es socio. */
function Escribenos({ children }: { children: React.ReactNode }) {
  return (
    <p className={`mt-3 ${TEXTO}`}>
      {children}{" "}
      <Link href="/unirse" className="font-semibold text-acento-texto hover:underline">
        Escríbenos ›
      </Link>
    </p>
  );
}


export default async function PaginaPublica() {
  // El nonce de la CSP: el JSON para buscadores va en una etiqueta <script>, y con la CSP
  // bloqueando, todo <script> de la página lleva el de esta visita.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const { escuela, horario, contacto } = CLUB;
  // Las 3 últimas; sin ninguna publicada, la sección no sale.
  const noticias = await ultimasPublicadas(3);

  return (
    <main className="flex-1 bg-fondo text-tinta">
      <script
        type="application/ld+json"
        nonce={nonce}
        // Los datos son constantes del código, no texto de nadie; aun así se escapa `<`
        // para que nada pueda cerrar la etiqueta antes de tiempo.
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(datosParaBuscadores()).replace(/</g, "\\u003c"),
        }}
      />

      <nav className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <Link href="/" className="flex items-center gap-2 font-semibold text-tinta">
          <Escudo version="marca" lado={32} priority />
          {/* Con "Noticias" en la barra, en un móvil de 375 px el nombre se partía en dos
              líneas: ahí basta el escudo, y el nombre vuelve desde `sm`.
              `sr-only` y no `hidden`: el escudo es decorativo (`alt=""`), así que con
              `hidden` el enlace se quedaba SIN NOMBRE en el móvil para un lector de
              pantalla (Lighthouse, auditoría del 2026-12-01). */}
          <span className="sr-only sm:not-sr-only">{CLUB.nombre}</span>
        </Link>
        <div className="flex items-center gap-5">
          {/* "NOTICIAS" SIEMPRE (decisión del propietario, 2026-12-01: "quiero que esté
              siempre"). Primero solo salía con alguna publicada, para no llevar a una
              página vacía; él prefiere que la puerta se vea desde el primer día. */}
          <Link href="/noticias" className="text-sm font-semibold text-tinta hover:underline">
            Noticias
          </Link>
          <Link
            href="/login"
            className="text-sm font-semibold text-acento-texto hover:underline"
          >
            Entrar (socios)
          </Link>
        </div>
      </nav>

      <header className="mx-auto max-w-5xl px-6 pb-16 pt-16 text-center lg:pt-28">
        <p className="text-lg font-semibold text-acento-texto">{CLUB.nombreCompleto}</p>
        <h1 className="mt-4 text-[clamp(3rem,9vw,7.5rem)] font-bold leading-[1.02] tracking-[-0.035em]">
          Ajedrez en Gandia.
        </h1>
        <p className={`mx-auto mt-6 max-w-2xl ${TEXTO}`}>
          Somos {CLUB.socios} socios, con tres equipos en la liga valenciana y partidas
          durante todo el año.
        </p>
        <div className="mt-10 flex flex-wrap items-center justify-center gap-x-6 gap-y-4">
          <BotonUnirse />
          <Link href="/login" className="font-semibold text-acento-texto hover:underline">
            Ya soy socio ›
          </Link>
          <Link href="/app" className="font-semibold text-acento-texto hover:underline">
            Descarga la app ›
          </Link>
        </div>
      </header>

      {/* EL LOGO, GRANDE Y PARA TODOS: es lo primero que se ve del club, en el móvil y en
          el escritorio. OJO: vive en /logo-club.jpg y NUNCA bajo /club/,
          que es la zona de socios (el proxy lo mandaría al login). `sizes` evita que el
          móvil se baje la versión de 3.840 px (auditoría del 2026-11-10). */}
      <section className="mx-auto max-w-5xl px-6">
        <Image
          src="/logo-club.jpg"
          alt="Logo del Club de Ajedrez Fomento Gandia: un puente atirantado cuya torre es un rey de ajedrez"
          width={1128}
          height={712}
          sizes="(min-width: 1024px) 1024px, 100vw"
          className="w-full rounded-[28px] shadow-sm"
          priority
        />
      </section>

      <section className="mt-24 bg-tarjeta px-6 py-24 lg:py-32">
        <div className="mx-auto max-w-6xl">
          <h2 className={TITULO_SECCION}>Lo que hacemos.</h2>
          <div className="mt-14 grid gap-12 lg:grid-cols-3 lg:gap-10">
            <div>
              <h3 className="text-2xl font-semibold tracking-[-0.015em]">Liga por equipos</h3>
              <p className={`mt-3 ${TEXTO}`}>
                Jugamos los Interclubs de la Federación de Ajedrez de la Comunitat
                Valenciana, {CLUB.liga}.
              </p>
              <ul className="mt-5 divide-y divide-borde border-y border-borde">
                {EQUIPOS.map((e) => (
                  <li key={e.nombre} className="flex justify-between gap-4 py-3">
                    <span className="font-semibold">{e.nombre}</span>
                    <span className="text-right text-tinta-suave">{e.categoria}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="text-2xl font-semibold tracking-[-0.015em]">Torneos</h3>
              <p className={`mt-3 ${TEXTO}`}>
                Organizamos torneos en el club y vamos juntos a los de la provincia: los
                socios se apuntan y se reparten los coches desde la app del club.
              </p>
            </div>
            <div>
              <h3 className="text-2xl font-semibold tracking-[-0.015em]">Para aprender</h3>
              {escuela ? (
                <p className={`mt-3 ${TEXTO}`}>
                  Escuela de ajedrez de {escuela.edades}
                  {escuela.horario ? `, ${escuela.horario}` : ""}
                  {escuela.precio ? `. ${escuela.precio}` : ""}.
                </p>
              ) : (
                <Escribenos>
                  Si quieres aprender, o buscas clases para tus hijos, te contamos qué hay
                  ahora mismo.
                </Escribenos>
              )}
            </div>
          </div>
        </div>
      </section>

      {noticias.length > 0 && (
        <section className="px-6 py-24 lg:py-32">
          <div className="mx-auto max-w-6xl">
            <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
              <h2 className={TITULO_SECCION}>Noticias.</h2>
              <Link href="/noticias" className="font-semibold text-acento-texto hover:underline">
                Ver todas ›
              </Link>
            </div>
            <ul className="mt-14 grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
              {noticias.map((nt) => (
                <li key={nt.id} className="flex">
                  <TarjetaNoticia noticia={nt} />
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      <section className="px-6 py-24 lg:py-32">
        <div className="mx-auto grid max-w-6xl gap-10 lg:grid-cols-2 lg:gap-16">
          <div>
            <h2 className={TITULO_SECCION}>Dónde jugamos.</h2>
            <CaballoDeRonda />
          </div>
          <div>
            <p className="text-2xl font-semibold tracking-[-0.015em]">{SEDE.nombre}</p>
            <p className={`mt-2 ${TEXTO}`}>{SEDE.referencia}</p>
            <p className={`mt-4 ${TEXTO}`}>{SEDE.detalle}</p>
            {horario ? (
              <p className={`mt-4 ${TEXTO}`}>
                <span className="font-semibold text-tinta">Cuándo: </span>
                {horario}.
              </p>
            ) : (
              <Escribenos>¿Qué día venir? Te lo decimos.</Escribenos>
            )}
            <a
              href={SEDE.mapa}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-8 inline-flex items-center rounded-full border border-borde-acento px-6 py-3 font-semibold text-acento-texto transition duration-100 hover:bg-tarjeta-suave active:scale-[0.97]"
            >
              Cómo llegar
            </a>
          </div>
        </div>
      </section>

      <section className="bg-tarjeta px-6 py-28 text-center lg:py-40">
        <h2 className="text-[clamp(3rem,8vw,6.5rem)] font-bold leading-[1.02] tracking-[-0.035em]">
          Ven a jugar.
        </h2>
        <p className={`mx-auto mt-6 max-w-xl ${TEXTO}`}>
          Déjanos tus datos y te contamos cómo va. No hace falta nivel.
        </p>
        <div className="mt-10">
          <BotonUnirse grande />
        </div>
        <p className="mt-8 text-tinta-suave">
          ¿Ya eres socio?{" "}
          <Link href="/registro" className="font-semibold text-acento-texto hover:underline">
            Crea tu cuenta con el código del club
          </Link>{" "}
          y{" "}
          <Link href="/app" className="font-semibold text-acento-texto hover:underline">
            descarga la app
          </Link>
          .
        </p>
      </section>

      <footer className="border-t border-borde px-6 py-10">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 text-sm text-tinta-suave sm:flex-row sm:items-center sm:justify-between">
          <p>{CLUB.nombreCompleto} · Gandia (València)</p>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {contacto?.email && (
              <a href={`mailto:${contacto.email}`} className="hover:underline">
                {contacto.email}
              </a>
            )}
            {contacto?.telefono && (
              <a href={`tel:${contacto.telefono.replace(/\s/g, "")}`} className="hover:underline">
                {contacto.telefono}
              </a>
            )}
            <Link href="/noticias" className="hover:underline">
              Noticias
            </Link>
            <Link href="/unirse" className="hover:underline">
              Quiero unirme
            </Link>
            <Link href="/app" className="hover:underline">
              Descargar la app
            </Link>
            <Link href="/login" className="hover:underline">
              Entrar (socios)
            </Link>
          </div>
        </div>
      </footer>
    </main>
  );
}
