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
