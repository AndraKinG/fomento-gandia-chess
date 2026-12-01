import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { Escudo } from "@/components/ui/Escudo";
import { DescargarApp } from "@/components/instalar/DescargarApp";
import { TodosLosNavegadores } from "@/components/instalar/Pasos";
import { CLUB } from "@/lib/club/publico";
import { detectarDispositivo, navegadorAndroid } from "@/lib/instalar/dispositivo";

/**
 * `/app`: la página PÚBLICA para descargar la app del club (spec del 2026-12-01).
 *
 * PARA QUÉ ES: la promoción del club enlaza aquí (enlace corto y un QR impreso). Quien
 * llega no tiene por qué saber qué es una PWA ni tener cuenta todavía: ve, con dibujos y
 * solo para SU móvil, qué tocar. Es pública como `/unirse` (fuera de `/club`, así que el
 * proxy no la manda al login) y está en el sitemap.
 *
 * El marco es del servidor (título, barra, la lista de todos los navegadores y la nota
 * de la cuenta); lo que depende del móvil va en `DescargarApp`, de cliente.
 *
 * EL QR (`public/qr-app.svg`) se generó una vez. Si cambia el dominio, se regenera con:
 *   npx -y qrcode@1.5.4 -t svg -o public/qr-app.svg "https://<dominio>/app"
 * (sin dependencia nueva en package.json; el SVG sale con fondo blanco y margen, que es
 * lo que lo hace legible también con el tema oscuro).
 */

const TITULO_SECCION =
  "text-[clamp(2.25rem,5vw,4rem)] font-bold leading-[1.05] tracking-[-0.03em] text-tinta";
const TEXTO = "text-lg leading-relaxed text-tinta-suave lg:text-xl";

// SIN `openGraph` de página: sustituiría entero al del layout raíz (imagen incluida).
export const metadata: Metadata = {
  title: "Descarga la app · Club de Ajedrez Fomento de Gandia",
  description:
    "Descarga la app del Club de Ajedrez Fomento de Gandia en tu móvil: convocatorias, torneos, partidas y los avisos del club, a un toque.",
  robots: { index: true, follow: true },
  alternates: { canonical: "/app" },
};

export default async function PaginaApp() {
  // EL MÓVIL SE DEDUCE YA EN EL SERVIDOR, por el User-Agent, para que la primera pintada
  // traiga su bloque y no salte la página al hidratar (CLS 0,248 sin esto). Lo que aquí
  // no se ve (iPad que se declara Mac, app ya instalada) lo corrige el navegador al
  // hidratar. Leer cabeceras no cuesta nada: la página ya es dinámica por el nonce de la CSP.
  const ua = (await headers()).get("user-agent") ?? "";
  const dispositivoInicial = detectarDispositivo({
    ua,
    plataforma: "",
    puntosTactiles: 0,
    standalone: false,
  });
  const navegadorInicial = dispositivoInicial === "android" ? navegadorAndroid(ua) : null;

  return (
    <main className="flex-1 bg-fondo text-tinta">
      <nav className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <Link href="/" className="flex items-center gap-2 font-semibold text-tinta">
          <Escudo version="marca" lado={32} />
          {/* `sr-only` y no `hidden`: el escudo es decorativo, y sin el nombre el enlace
              se quedaría sin nombre en el móvil para un lector de pantalla. */}
          <span className="sr-only sm:not-sr-only">{CLUB.nombre}</span>
        </Link>
        <Link href="/login" className="text-sm font-semibold text-acento-texto hover:underline">
          Entrar (socios)
        </Link>
      </nav>

      <div className="mx-auto max-w-3xl px-6 pb-24 pt-8 lg:pt-14">
        {/* A la portada SIEMPRE, no "atrás": quien llega por el QR o desde WhatsApp no
            tiene historial al que volver (petición del propietario, 2026-12-01). */}
        <Link href="/" className="font-semibold text-acento-texto hover:underline">
          ‹ Inicio
        </Link>
        <h1 className="mt-8 text-[clamp(3rem,9vw,6rem)] font-bold leading-[1.02] tracking-[-0.035em]">
          El club, en tu móvil.
        </h1>
        <p className={`mt-6 max-w-2xl ${TEXTO}`}>
          Convocatorias, torneos, partidas y los avisos del club, en tu móvil y a un toque.
          Es gratis y no ocupa casi nada.
        </p>

        <div className="mt-14">
          <DescargarApp
            dispositivoInicial={dispositivoInicial}
            navegadorInicial={navegadorInicial}
          />
        </div>

        <section className="mt-24 space-y-4 border-t border-borde pt-10">
          <h2 className="sr-only">En otros móviles</h2>
          <TodosLosNavegadores />
        </section>

        <section className="mt-16">
          <h2 className={TITULO_SECCION}>Y tu cuenta.</h2>
          <p className={`mt-4 ${TEXTO}`}>
            Para entrar necesitas tu cuenta del club. Si aún no la tienes,{" "}
            <Link href="/registro" className="font-semibold text-acento-texto hover:underline">
              créala con el código del club
            </Link>
            ; si ya la tienes,{" "}
            <Link href="/login" className="font-semibold text-acento-texto hover:underline">
              entra
            </Link>
            .
          </p>
          <p className={`mt-4 ${TEXTO}`}>
            ¿Todavía no eres socio?{" "}
            <Link href="/unirse" className="font-semibold text-acento-texto hover:underline">
              Quiero unirme ›
            </Link>
          </p>
        </section>
      </div>
    </main>
  );
}
