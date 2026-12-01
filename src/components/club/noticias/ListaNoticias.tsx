"use client";

import { useState } from "react";
import Link from "next/link";

export type ItemLista = {
  id: string;
  titulo: string;
  /** Línea pequeña bajo el título: origen, fecha, quién la redactó… */
  detalle: string;
  /** Enlace a la web, solo en las publicadas. */
  slug?: string | null;
  /** El editor ya montado por el servidor (así `datos_origen` solo viaja para la junta). */
  editor: React.ReactNode;
};

/**
 * Lista de noticias en filas cortas; pulsar una abre SU editor debajo.
 *
 * Por qué estado de cliente y no `?abierta=<id>`: abrir y cerrar no debe ir al
 * servidor (cada vuelta recargaría la pantalla y, con ella, las consultas), y el
 * editor ya llega montado desde el servidor como `editor`. Solo hay UN id abierto
 * a la vez. Si al publicar o descartar la noticia sale de la lista (el servidor
 * revalida), su fila desaparece y el id guardado queda sin fila: no pinta nada ni
 * rompe, y el editor se desmonta con la fila.
 */
export function ListaNoticias({
  items,
  verbo,
}: {
  items: ItemLista[];
  /** Texto del control: "Revisar" (borradores) o "Editar" (publicadas). */
  verbo: string;
}) {
  const [abierta, setAbierta] = useState<string | null>(null);

  return (
    <ul className="space-y-2">
      {items.map((n) => {
        const abierto = abierta === n.id;
        return (
          <li key={n.id} className="rounded-2xl border border-borde bg-tarjeta shadow-sm">
            <div className="flex items-center gap-3 p-3">
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 font-semibold text-tinta">{n.titulo}</p>
                <p className="text-sm text-tinta-suave">
                  {n.detalle}
                  {n.slug && (
                    <>
                      {" · "}
                      <Link href={`/noticias/${n.slug}`} className="text-acento-texto underline">
                        Ver en la web
                      </Link>
                    </>
                  )}
                </p>
              </div>
              <button
                type="button"
                aria-expanded={abierto}
                aria-controls={`editor-${n.id}`}
                onClick={() => setAbierta(abierto ? null : n.id)}
                className="shrink-0 rounded-xl border border-borde px-3 py-2 text-sm font-semibold text-tinta-suave hover:bg-tarjeta-suave focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                {abierto ? "Cerrar" : `${verbo} ›`}
              </button>
            </div>
            {abierto && (
              <div id={`editor-${n.id}`} className="border-t border-borde p-3">
                {n.editor}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
