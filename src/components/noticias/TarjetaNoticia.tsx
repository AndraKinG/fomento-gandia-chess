import Link from "next/link";
import Image from "next/image";
import { formatearFechaMadrid } from "@/lib/fecha-madrid";
import type { NoticiaPublica } from "@/lib/noticias/publico";

/** "16 de enero de 2027", en hora de Madrid. */
export function fechaDeNoticia(iso: string): string {
  return formatearFechaMadrid(iso, { day: "numeric", month: "long", year: "numeric" });
}

/** Tarjeta de una noticia: foto 16:9, fecha, titular y entradilla. Toda ella es un enlace. */
export function TarjetaNoticia({ noticia }: { noticia: NoticiaPublica }) {
  return (
    <Link
      href={`/noticias/${noticia.slug}`}
      className="group flex w-full flex-col overflow-hidden rounded-[20px] border border-borde bg-fondo transition duration-100 hover:border-borde-acento"
    >
      <div className="relative aspect-video w-full bg-tarjeta-suave">
        <Image
          src={noticia.imagen}
          alt=""
          fill
          sizes="(min-width: 1024px) 384px, (min-width: 640px) 50vw, 100vw"
          className="object-cover"
        />
      </div>
      <div className="flex flex-1 flex-col p-5">
        <time dateTime={noticia.publicadaEn} className="text-sm text-tinta-suave">
          {fechaDeNoticia(noticia.publicadaEn)}
        </time>
        <h3 className="mt-2 break-words text-xl font-semibold leading-snug tracking-[-0.015em] text-tinta group-hover:underline">
          {noticia.titulo}
        </h3>
        <p className="mt-2 break-words text-tinta-suave">{noticia.entradilla}</p>
      </div>
    </Link>
  );
}
