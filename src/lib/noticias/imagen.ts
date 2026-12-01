import type { Origen } from "./estados";

/**
 * Dónde está la imagen de una noticia: la foto del bucket público `noticias`
 * o, si no tiene, la portada por defecto de su origen (`public/noticias/`).
 * Módulo puro: sirve en servidor y en cliente. `NEXT_PUBLIC_SUPABASE_URL` se
 * lee al llamar (no al cargar el módulo) para poder probarlo.
 */
export function rutaImagenPublica(ruta: string | null, origen: Origen): string {
  if (!ruta) return `/noticias/${origen}.svg`;
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/noticias/${ruta}`;
}

/**
 * ¿Los primeros bytes son de verdad un JPG, PNG o WebP?
 *
 * POR QUÉ (auditoría del 2026-12-01): el servidor solo miraba el `type` que dice el
 * navegador, y eso lo escribe quien llama. Llamando a la acción a mano se podía subir
 * cualquier cosa etiquetada `image/jpeg` al bucket PÚBLICO. No era un XSS (el bucket
 * solo sirve tipos de imagen), pero sí un sitio público donde dejar ficheros ajenos.
 * Basta con la "firma" del formato: los 12 primeros bytes.
 */
export function esImagenReal(cabecera: Uint8Array): boolean {
  const b = cabecera;
  const jpg = b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  const png =
    b.length >= 8 &&
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v);
  const ascii = (desde: number, hasta: number) => String.fromCharCode(...b.slice(desde, hasta));
  const webp = b.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP";
  return jpg || png || webp;
}
