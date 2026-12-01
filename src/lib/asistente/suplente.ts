/**
 * Una llamada a Gemini con LÍMITE DE ESPERA y paso al suplente.
 *
 * POR QUÉ (medido el 2026-12-01, el propietario dijo que el asistente "va muy lento"):
 * casi todas las respuestas tardan 1–2 s, pero el modelo principal a veces se satura:
 * 1 de cada 6 llamadas devolvió 503 tras 7 s, y una llegó a tardar 75 s. La llamada NO
 * tenía límite, así que el socio se quedaba mirando el "escribiendo…" lo que tardara
 * Google. El suplente (`-latest`) respondió las 6 veces en ~1 s.
 *
 * AHORA: cada intento tiene un tope (`espera`). Si se pasa, o Google contesta 503/429,
 * se prueba UNA vez con el suplente. Si el suplente también se pasa, se lanza con un
 * mensaje claro (quien llama ya sabe qué hacer: el asistente da su aviso de error, las
 * noticias caen a la plantilla).
 *
 * Puro salvo por el `fetch` que recibe: así se prueba sin red.
 */

export type PedirModelo = (modelo: string, signal: AbortSignal) => Promise<Response>;

/** ¿Merece la pena probar con el suplente? Solo por saturación o por tardar demasiado:
 *  un 400 o un 403 fallarían igual con el otro modelo. */
export function pasarAlSuplente(fallo: number | "tiempo"): boolean {
  return fallo === "tiempo" || fallo === 503 || fallo === 429;
}

async function intentar(
  pedir: PedirModelo,
  modelo: string,
  espera: number
): Promise<Response | "tiempo"> {
  try {
    return await pedir(modelo, AbortSignal.timeout(espera));
  } catch (e) {
    if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) return "tiempo";
    throw e;
  }
}

export async function pedirConSuplente(
  pedir: PedirModelo,
  modelo: string,
  suplente: string,
  espera: number
): Promise<{ respuesta: Response; modelo: string }> {
  const primero = await intentar(pedir, modelo, espera);
  const fallo = primero === "tiempo" ? "tiempo" : primero.ok ? null : primero.status;
  if (primero !== "tiempo" && fallo === null) return { respuesta: primero, modelo };
  if (fallo === null || !pasarAlSuplente(fallo) || modelo === suplente) {
    if (primero === "tiempo") throw new Error(`Gemini sin respuesta en ${espera / 1000} s (${modelo})`);
    return { respuesta: primero, modelo };
  }
  const segundo = await intentar(pedir, suplente, espera);
  if (segundo === "tiempo") throw new Error(`Gemini sin respuesta en ${espera / 1000} s (${suplente})`);
  return { respuesta: segundo, modelo: suplente };
}
