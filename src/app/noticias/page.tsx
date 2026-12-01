import type { Metadata } from "next";
import Link from "next/link";
import { Escudo } from "@/components/ui/Escudo";
import { TarjetaNoticia } from "@/components/noticias/TarjetaNoticia";
import { CLUB } from "@/lib/club/publico";
import { leerPublicadas } from "@/lib/noticias/publico";

const TITULO_SECCION =
  "text-[clamp(2.25rem,5vw,4rem)] font-bold leading-[1.05] tracking-[-0.03em] text-tinta";
const TEXTO = "text-lg leading-relaxed text-tinta-suave lg:text-xl";

// SIN `openGraph` de página: sustituiría entero al del layout raíz (imagen incluida).
export const metadata: Metadata = {
  title: "Noticias del club · Club de Ajedrez Fomento de Gandia",
  description:
    "Las noticias del Club de Ajedrez Fomento de Gandia: crónicas de la liga valenciana y resultados de nuestros torneos.",
  robots: { index: true, follow: true },
  alternates: { canonical: "/noticias" },
};

export default async function PaginaNoticias({
  searchParams,
}: {
  searchParams: Promise<{ pagina?: string }>;
}) {
  const { pagina: crudo } = await searchParams;
  const n = Number.parseInt(crudo ?? "1", 10);
  // Con tope: `?pagina=99999999999999999999` pedía a la base un desplazamiento imposible
  // y dejaba un error en los registros por cada visita así (auditoría del 2026-12-01).
  const pagina = Number.isInteger(n) && n > 0 ? Math.min(n, 1000) : 1;
  const { noticias, hayMas } = await leerPublicadas(pagina);

  return (
    <main className="flex-1 bg-fondo text-tinta">
      <nav className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <Link href="/" className="flex items-center gap-2 font-semibold text-tinta">
          <Escudo version="marca" lado={32} />
          <span>{CLUB.nombre}</span>
        </Link>
        <Link href="/login" className="text-sm font-semibold text-acento-texto hover:underline">
          Entrar (socios)
        </Link>
      </nav>

      <div className="mx-auto max-w-6xl px-6 pb-24 pt-8 lg:pt-14">
        {/* A la portada SIEMPRE, no "atrás": a una noticia se llega a menudo desde un
            enlace compartido, sin historial (petición del propietario, 2026-12-01). */}
        <Link href="/" className="font-semibold text-acento-texto hover:underline">
          ‹ Inicio
        </Link>
        <h1 className={`mt-8 ${TITULO_SECCION}`}>Noticias.</h1>
        <p className={`mt-4 max-w-2xl ${TEXTO}`}>Lo que pasa en el club.</p>

        {noticias.length === 0 ? (
          <p className={`mt-14 ${TEXTO}`}>
            {pagina > 1 ? "No hay más noticias." : "Muy pronto contaremos aquí lo que pasa en el club: resultados del Interclubs, torneos y novedades."}{" "}
            {pagina > 1 && (
              <Link href="/noticias" className="font-semibold text-acento-texto hover:underline">
                Ver las últimas ›
              </Link>
            )}
          </p>
        ) : (
          <ul className="mt-14 grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
            {noticias.map((nt) => (
              <li key={nt.id} className="flex">
                <TarjetaNoticia noticia={nt} />
              </li>
            ))}
          </ul>
        )}

        {(pagina > 1 || hayMas) && (
          <nav aria-label="Páginas de noticias" className="mt-12 flex items-center gap-8">
            {pagina > 1 && (
              <Link
                href={pagina === 2 ? "/noticias" : `/noticias?pagina=${pagina - 1}`}
                className="font-semibold text-acento-texto hover:underline"
              >
                ‹ Más recientes
              </Link>
            )}
            {hayMas && (
              <Link
                href={`/noticias?pagina=${pagina + 1}`}
                className="font-semibold text-acento-texto hover:underline"
              >
                Más antiguas ›
              </Link>
            )}
          </nav>
        )}
      </div>
    </main>
  );
}
