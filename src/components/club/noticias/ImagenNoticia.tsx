"use client";

import { useRef, useState, useTransition } from "react";
import type { Origen } from "@/lib/noticias/estados";
import { rutaImagenPublica } from "@/lib/noticias/imagen";
import { quitarImagenNoticia, subirImagenNoticia } from "@/app/club/(vinculado)/noticias/actions";

/**
 * Encoge la foto en el navegador antes de subirla: una foto de móvil son 5 MB
 * y el bucket admite 1 MB. A diferencia de la foto de perfil NO se recorta al
 * cuadrado: se conserva la proporción y solo se limita el ancho a 1600 px.
 * El servidor vuelve a comprobar tipo y tamaño de todos modos.
 */
const ANCHO_MAX = 1600;

export async function encogerImagen(fichero: File): Promise<File> {
  const imagen = await createImageBitmap(fichero);
  try {
    const escala = Math.min(1, ANCHO_MAX / imagen.width);
    const lienzo = document.createElement("canvas");
    lienzo.width = Math.round(imagen.width * escala);
    lienzo.height = Math.round(imagen.height * escala);
    const ctx = lienzo.getContext("2d");
    if (!ctx) throw new Error("sin canvas");
    ctx.drawImage(imagen, 0, 0, lienzo.width, lienzo.height);
    const blob = await new Promise<Blob>((resolver, rechazar) => {
      lienzo.toBlob(
        (b) => (b ? resolver(b) : rechazar(new Error("no se pudo encoger"))),
        "image/jpeg",
        0.85
      );
    });
    return new File([blob], "foto.jpg", { type: "image/jpeg" });
  } finally {
    imagen.close();
  }
}

/** La foto de una noticia pendiente (o la portada por defecto): verla, cambiarla, quitarla. */
export function ImagenNoticia({
  noticiaId,
  imagenRuta,
  origen,
}: {
  noticiaId: string;
  imagenRuta: string | null;
  origen: Origen;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pendiente, empezar] = useTransition();
  const input = useRef<HTMLInputElement | null>(null);

  function elegir(fichero: File | undefined) {
    if (!fichero) return;
    setError(null);
    empezar(async () => {
      try {
        const foto = await encogerImagen(fichero);
        const datos = new FormData();
        datos.set("foto", foto);
        const r = await subirImagenNoticia(noticiaId, datos);
        if (r.error) setError(r.error);
      } catch {
        setError("No se ha podido leer esa imagen. Prueba con otra.");
      }
    });
  }

  return (
    <div className="space-y-2">
      {/* Un <img> normal: la foto viene del bucket público y la portada es un SVG. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={rutaImagenPublica(imagenRuta, origen)}
        alt={imagenRuta ? "Foto de la noticia" : "Portada por defecto de la noticia"}
        className="aspect-video w-full max-w-md rounded-xl border border-borde object-cover"
      />
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        aria-label="Elegir foto de la noticia"
        onChange={(e) => {
          elegir(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={pendiente}
          onClick={() => input.current?.click()}
          className="rounded-xl border border-borde bg-tarjeta px-3 py-1.5 text-sm text-tinta transition hover:bg-tarjeta-suave disabled:opacity-50"
        >
          {pendiente ? "Subiendo…" : imagenRuta ? "Cambiar foto" : "Poner foto"}
        </button>
        {imagenRuta && (
          <button
            type="button"
            disabled={pendiente}
            onClick={() => {
              setError(null);
              empezar(async () => {
                const r = await quitarImagenNoticia(noticiaId);
                if (r.error) setError(r.error);
              });
            }}
            className="rounded-xl px-3 py-1.5 text-sm text-tinta-suave underline disabled:opacity-50"
          >
            Quitar foto
          </button>
        )}
      </div>
      {!imagenRuta && (
        <p className="text-xs text-tinta-suave">
          Sin foto se usa esta portada. Se encoge a 1600 px de ancho al subirla.
        </p>
      )}
      {error && (
        <p role="alert" className="text-xs text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
