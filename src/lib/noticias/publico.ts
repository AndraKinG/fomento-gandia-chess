import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { rutaImagenPublica } from "./imagen";
import type { Origen } from "./estados";

/**
 * Lectura de noticias para la web PÚBLICA. Firman siempre el club: aquí no sale
 * quién la propuso.
 *
 * Se lee con clave de servicio y, además de `.eq("estado","publicada")`, cada
 * resultado pasa por `soloPublicadas`: así no depende de quién mire (la RLS deja a la
 * junta ver borradores) ni de que alguien quite el filtro de la consulta sin darse cuenta.
 */

export type NoticiaPublica = {
  id: string;
  slug: string;
  titulo: string;
  entradilla: string;
  cuerpo: string;
  imagen: string;
  origen: Origen;
  publicadaEn: string;
};

const COLUMNAS = "id, slug, titulo, entradilla, cuerpo, imagen_ruta, origen, publicada_en, estado";

type Fila = {
  id: string;
  slug: string | null;
  titulo: string;
  entradilla: string;
  cuerpo: string;
  imagen_ruta: string | null;
  origen: Origen;
  publicada_en: string | null;
  estado: string;
};

/** Red de seguridad: de un puñado de filas, solo las publicadas. */
export function soloPublicadas<T extends { estado: string }>(filas: T[]): T[] {
  return filas.filter((f) => f.estado === "publicada");
}

function aPublica(f: Fila): NoticiaPublica | null {
  // Una publicada sin slug o sin fecha no debería existir; si existe, no se enseña.
  if (!f.slug || !f.publicada_en) return null;
  return {
    id: f.id,
    slug: f.slug,
    titulo: f.titulo,
    entradilla: f.entradilla,
    cuerpo: f.cuerpo,
    imagen: rutaImagenPublica(f.imagen_ruta, f.origen),
    origen: f.origen,
    publicadaEn: f.publicada_en,
  };
}

function convertir(filas: Fila[] | null): NoticiaPublica[] {
  return soloPublicadas(filas ?? [])
    .map(aPublica)
    .filter((n): n is NoticiaPublica => n !== null);
}

export async function leerPublicadas(
  pagina: number,
  porPagina = 12
): Promise<{ noticias: NoticiaPublica[]; hayMas: boolean }> {
  const p = Number.isInteger(pagina) && pagina > 0 ? pagina : 1;
  const desde = (p - 1) * porPagina;
  // Se pide una de más para saber si hay página siguiente sin contar todo.
  const { data, error } = await createAdminClient()
    .from("noticias")
    .select(COLUMNAS)
    .eq("estado", "publicada")
    .order("publicada_en", { ascending: false })
    .range(desde, desde + porPagina)
    .returns<Fila[]>();
  // El listado tolera el fallo (página vacía) pero deja rastro.
  if (error) console.error("[noticias] leerPublicadas", error);
  const todas = convertir(data);
  return { noticias: todas.slice(0, porPagina), hayMas: todas.length > porPagina };
}

export async function leerPublicada(slug: string): Promise<NoticiaPublica | null> {
  const { data, error } = await createAdminClient()
    .from("noticias")
    .select(COLUMNAS)
    .eq("estado", "publicada")
    .eq("slug", slug)
    .maybeSingle<Fila>();
  // Lanza: un fallo de la base no debe verse como un 404 (y así queda en los errores monitorizados).
  if (error) throw new Error(`No se pudo leer la noticia: ${error.message}`);
  return convertir(data ? [data] : [])[0] ?? null;
}

export async function ultimasPublicadas(n: number): Promise<NoticiaPublica[]> {
  const { data, error } = await createAdminClient()
    .from("noticias")
    .select(COLUMNAS)
    .eq("estado", "publicada")
    .order("publicada_en", { ascending: false })
    .limit(n)
    .returns<Fila[]>();
  if (error) console.error("[noticias] ultimasPublicadas", error);
  return convertir(data);
}
