import type { MetadataRoute } from "next";
import { URL_APP } from "@/lib/compartir/mensaje";

/**
 * Las páginas que queremos que Google encuentre: las dos públicas. Lo demás es zona de
 * socios y `robots.ts` les pide que no lo miren.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: URL_APP, changeFrequency: "monthly", priority: 1 },
    { url: `${URL_APP}/unirse`, changeFrequency: "yearly", priority: 0.8 },
  ];
}
