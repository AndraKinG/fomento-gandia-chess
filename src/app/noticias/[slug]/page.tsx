import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Escudo } from "@/components/ui/Escudo";
import { fechaDeNoticia } from "@/components/noticias/TarjetaNoticia";
import { CLUB } from "@/lib/club/publico";
import { URL_APP } from "@/lib/compartir/mensaje";
import { leerPublicada } from "@/lib/noticias/publico";
import { parrafos } from "@/lib/noticias/texto";

type Props = { params: Promise<{ slug: string }> };

/**
 * Imagen para las tarjetas de WhatsApp/Facebook y el JSON-LD. Sin foto la noticia
 * trae su portada SVG (ruta relativa), y esos robots NO pintan SVG: se usa la
 * tarjeta del layout (`/og.jpg`, 1200×630), con dirección completa.
 */
function imagenParaRobots(imagen: string): { url: string; width?: number; height?: number } {
  if (imagen.startsWith("/")) return { url: `${URL_APP}/og.jpg`, width: 1200, height: 630 };
  return { url: imagen };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const noticia = await leerPublicada(slug);
  if (!noticia) return { title: "Noticia no encontrada", robots: { index: false } };
  const ruta = `/noticias/${noticia.slug}`;
  return {
    title: `${noticia.titulo} · ${CLUB.nombre}`,
    description: noticia.entradilla,
    robots: { index: true, follow: true },
    alternates: { canonical: ruta },
    // COMPLETO a propósito: un `openGraph` de página sustituye entero al del layout raíz.
    openGraph: {
      type: "article",
      locale: "es_ES",
      siteName: "Club de Ajedrez Fomento de Gandia",
      title: noticia.titulo,
      description: noticia.entradilla,
      url: ruta,
      publishedTime: noticia.publicadaEn,
      images: [{ ...imagenParaRobots(noticia.imagen), alt: noticia.titulo }],
    },
  };
}

export default async function PaginaNoticia({ params }: Props) {
  const { slug } = await params;
  const noticia = await leerPublicada(slug);
  if (!noticia) notFound();

  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const datos = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: noticia.titulo,
    description: noticia.entradilla,
    image: [imagenParaRobots(noticia.imagen).url],
    datePublished: noticia.publicadaEn,
    mainEntityOfPage: `${URL_APP}/noticias/${noticia.slug}`,
    author: { "@type": "Organization", name: CLUB.nombreCompleto },
    publisher: {
      "@type": "Organization",
      name: CLUB.nombreCompleto,
      logo: { "@type": "ImageObject", url: `${URL_APP}/marca.png` },
    },
  };

  return (
    <main className="flex-1 bg-fondo text-tinta">
      <script
        type="application/ld+json"
        nonce={nonce}
        // El texto lo escribe la junta (o la IA): se escapa `<` para que nada cierre la etiqueta.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(datos).replace(/</g, "\\u003c") }}
      />

      <nav className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <Link href="/" className="flex items-center gap-2 font-semibold text-tinta">
          <Escudo version="marca" lado={32} />
          <span>{CLUB.nombre}</span>
        </Link>
        <Link href="/login" className="text-sm font-semibold text-acento-texto hover:underline">
          Entrar (socios)
        </Link>
      </nav>

      <article className="mx-auto max-w-3xl px-6 pb-24 pt-8 lg:pt-14">
        <Link href="/noticias" className="font-semibold text-acento-texto hover:underline">
          ‹ Todas las noticias
        </Link>
        <time dateTime={noticia.publicadaEn} className="mt-8 block text-tinta-suave">
          {fechaDeNoticia(noticia.publicadaEn)}
        </time>
        <h1 className="mt-3 break-words text-[clamp(2rem,5vw,3.5rem)] font-bold leading-[1.08] tracking-[-0.03em] text-balance">
          {noticia.titulo}
        </h1>
        <p className="mt-5 break-words text-xl leading-relaxed text-tinta-suave">
          {noticia.entradilla}
        </p>

        <div className="relative mt-10 aspect-video w-full overflow-hidden rounded-[20px] bg-tarjeta-suave">
          <Image
            src={noticia.imagen}
            alt=""
            fill
            sizes="(min-width: 768px) 768px, 100vw"
            className="object-cover"
            preload
          />
        </div>

        <div className="mt-10 space-y-5">
          {parrafos(noticia.cuerpo).map((p, i) => (
            <p key={i} className="whitespace-pre-line break-words text-lg leading-relaxed">
              {p}
            </p>
          ))}
        </div>

        <p className="mt-12 border-t border-borde pt-6 text-tinta-suave">{CLUB.nombreCompleto}</p>
      </article>
    </main>
  );
}
