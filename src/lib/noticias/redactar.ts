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

/**
 * `motivo` va SOLO cuando cae a la plantilla, para que quien llama lo apunte en
 * Admin → Errores. Antes iba únicamente a `console.error`, que en Vercel (plan gratuito)
 * se borra a la hora; y si la IA contestaba algo que no validaba, ni eso. El 2026-12-01
 * la crónica del Social Fomento 2026 salió con plantilla y no hubo forma de saber por qué.
 */
export async function redactar(
  p: PeticionRedaccion,
  pedirIA?: PedirIA
): Promise<{ redaccion: Redaccion; redactadoPor: "ia" | "plantilla"; motivo?: string }> {
  let motivo: string;
  try {
    const pedir = pedirIA ?? (await import("./gemini-noticias")).pedirGemini;
    const texto = await pedir(INSTRUCCIONES, JSON.stringify(p.datos));
    const redaccion = leerRespuestaIA(texto);
    if (redaccion) return { redaccion, redactadoPor: "ia" };
    motivo = "respuesta no válida";
  } catch (e) {
    motivo = e instanceof Error ? e.message : String(e);
  }
  console.error("[noticias] redacción IA", motivo);
  return { redaccion: plantilla(p), redactadoPor: "plantilla", motivo };
}
