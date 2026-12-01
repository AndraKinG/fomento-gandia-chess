import type { MetadataRoute } from "next";
import { URL_APP } from "@/lib/compartir/mensaje";
import { leerPublicadas } from "@/lib/noticias/publico";

/**
 * Las páginas que queremos que Google encuentre: las públicas y cada noticia publicada.
 * Lo demás es zona de socios y `robots.ts` les pide que no lo miren.
 */
// Se regenera cada hora: sin esto se congelaría en el build y las noticias nuevas no entrarían.
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Una lectura grande basta: el club publica pocas noticias al año.
  const { noticias } = await leerPublicadas(1, 500);
  return [
    { url: URL_APP, changeFrequency: "monthly", priority: 1 },
    { url: `${URL_APP}/unirse`, changeFrequency: "yearly", priority: 0.8 },
    { url: `${URL_APP}/noticias`, changeFrequency: "weekly", priority: 0.7 },
    { url: `${URL_APP}/app`, changeFrequency: "yearly", priority: 0.6 },
    ...noticias.map((n) => ({
      url: `${URL_APP}/noticias/${n.slug}`,
      lastModified: n.publicadaEn,
    })),
  ];
}
