import {
  plantillaInterclubs,
  plantillaTorneo,
  type DatosInterclubs,
  type DatosTorneo,
} from "./cronica";
import { INSTRUCCIONES } from "./instrucciones";
import { validarRedaccion, type Redaccion } from "./texto";

/**
 * Redacta una noticia: primero la IA y, si falla en lo que sea (sin clave,
 * cuota, timeout, respuesta rara), la plantilla pura. Nunca lanza: una noticia
 * sobria es mejor que ninguna.
 *
 * SIN `server-only` AQUÍ A PROPÓSITO: la llamada real vive en
 * `gemini-noticias.ts` (server-only) y se carga con `import()` dinámico solo si
 * nadie inyecta `pedirIA`. Así este módulo se prueba en vitest sin tocar red.
 */

export type PeticionRedaccion =
  | { tipo: "interclubs"; datos: DatosInterclubs }
  | { tipo: "torneo_club"; datos: DatosTorneo };

/** Devuelve el texto crudo del modelo. */
export type PedirIA = (instrucciones: string, datosJson: string) => Promise<string>;

/** Recorta del primer `{` al último `}` (vallas, saludos) y valida. */
export function leerRespuestaIA(texto: string): Redaccion | null {
  const ini = texto.indexOf("{");
  const fin = texto.lastIndexOf("}");
  if (ini === -1 || fin <= ini) return null;
  try {
    return validarRedaccion(JSON.parse(texto.slice(ini, fin + 1)));
  } catch {
    return null;
  }
}

function plantilla(p: PeticionRedaccion): Redaccion {
  return p.tipo === "interclubs" ? plantillaInterclubs(p.datos) : plantillaTorneo(p.datos);
}

export async function redactar(
  p: PeticionRedaccion,
  pedirIA?: PedirIA
): Promise<{ redaccion: Redaccion; redactadoPor: "ia" | "plantilla" }> {
  try {
    const pedir = pedirIA ?? (await import("./gemini-noticias")).pedirGemini;
    const texto = await pedir(INSTRUCCIONES, JSON.stringify(p.datos));
    const redaccion = leerRespuestaIA(texto);
    if (redaccion) return { redaccion, redactadoPor: "ia" };
  } catch (e) {
    // Cae a la plantilla, pero se deja rastro: sin él un fallo de la IA es invisible.
    console.error("[noticias] redacción IA", e);
  }
  return { redaccion: plantilla(p), redactadoPor: "plantilla" };
}
