import { limitesDiaMadrid, fechaMadrid } from "@/lib/fecha-madrid";

/**
 * Textos de las noticias del club. Módulo puro (sin base de datos ni
 * `server-only`) para poder probarlo solo y usarlo desde servidor y cliente.
 */

export const LIMITES = { titulo: 90, entradilla: 220, cuerpo: 4000 } as const;

export type Redaccion = { titulo: string; entradilla: string; cuerpo: string };

// Partículas que van en minúscula dentro de un nombre ("Ana Maria de la Torre").
const PARTICULAS = new Set(["de", "del", "la", "las", "los", "y"]);

/**
 * Nombre con el que firma una noticia, que es PÚBLICA (la web del club la ve
 * cualquiera): "Nombre Apellidos" y bien escrito.
 *
 * Hay dos formatos de nombre en la base (ver `auth/nombre.ts`): el orden de
 * fuerza de la FACV llega como "APELLIDOS, NOMBRE" en mayúsculas y las fichas
 * tocadas a mano como "Nombre Apellidos". Con coma se da la vuelta y se
 * normalizan las mayúsculas; sin coma se deja tal cual, que ya está como lo
 * escribió una persona (y "Martínez" no debe pasar por nuestras manos).
 */
export function nombrePublico(nombre: string): string {
  const limpio = nombre.trim();
  if (!limpio.includes(",")) return limpio.replace(/\s+/g, " ");
  const [apellidos, ...resto] = limpio.split(",");
  const pila = resto.join(",");
  const palabras = `${pila} ${apellidos}`
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((p, i) => {
      const minus = p.toLowerCase();
      if (i > 0 && PARTICULAS.has(minus)) return minus;
      return minus.charAt(0).toUpperCase() + minus.slice(1);
    });
  return palabras.join(" ");
}

/**
 * Trozo de URL legible + los 8 primeros caracteres del id, que es lo que
 * garantiza que sea único aunque dos titulares sean iguales.
 */
export function generarSlug(titulo: string, id: string): string {
  const base = titulo
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  const corto = id.slice(0, 8);
  return base ? `${base}-${corto}` : corto;
}

/**
 * Cuerpo → párrafos (separados por líneas en blanco). No se toca el HTML: el
 * texto se pinta como texto en React, que lo escapa; limpiarlo aquí lo
 * estropearía sin añadir seguridad.
 */
export function parrafos(cuerpo: string): string[] {
  return cuerpo
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
}

/** Valida lo que llega del navegador (nunca se fía): recorta y descarta lo que sobra. */
export function validarRedaccion(x: unknown): Redaccion | null {
  if (typeof x !== "object" || x === null) return null;
  const o = x as Record<string, unknown>;
  const { titulo, entradilla, cuerpo } = o;
  if (typeof titulo !== "string" || typeof entradilla !== "string" || typeof cuerpo !== "string") {
    return null;
  }
  const r = { titulo: titulo.trim(), entradilla: entradilla.trim(), cuerpo: cuerpo.trim() };
  for (const campo of ["titulo", "entradilla", "cuerpo"] as const) {
    if (r[campo].length === 0 || r[campo].length > LIMITES[campo]) return null;
  }
  return r;
}

/**
 * Instante en el que empezó, en Madrid, el día de `ahora` (para topes de "1 al
 * día"). Reutiliza `fechaMadrid`/`limitesDiaMadrid`, que ya manejan el cambio
 * de hora de verano.
 */
export function inicioDelDiaMadrid(ahora: Date): Date {
  return new Date(limitesDiaMadrid(fechaMadrid(ahora.toISOString())).desde);
}
