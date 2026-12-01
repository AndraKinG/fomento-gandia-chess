import "server-only";
import { MODELO, SUPLENTE } from "@/lib/asistente/gemini";

/**
 * La llamada real a Gemini para redactar noticias. Vive aparte de `redactar.ts`
 * para que éste se pueda probar sin `server-only` (que lanza fuera de Next).
 * La clave no sale del servidor ni se escribe en ningún mensaje de error.
 */

const URL = (modelo: string) =>
  `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`;

export async function pedirGemini(instrucciones: string, datosJson: string): Promise<string> {
  const clave = process.env.GEMINI_API_KEY;
  if (!clave) throw new Error("Falta GEMINI_API_KEY");

  const pedir = (modelo: string) =>
    fetch(URL(modelo), {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": clave },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: instrucciones }] },
        contents: [{ role: "user", parts: [{ text: datosJson }] }],
        generationConfig: {
          temperature: 0.4,
          maxOutputTokens: 2500,
          responseMimeType: "application/json",
        },
      }),
      signal: AbortSignal.timeout(20_000),
    });

  let modelo = MODELO;
  let respuesta = await pedir(modelo);
  if (!respuesta.ok && (respuesta.status === 429 || respuesta.status === 503) && modelo !== SUPLENTE) {
    modelo = SUPLENTE;
    respuesta = await pedir(modelo);
  }
  if (!respuesta.ok) {
    throw new Error(`Gemini ${respuesta.status} (${modelo})`);
  }

  const json = (await respuesta.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const texto = (json.candidates?.[0]?.content?.parts ?? [])
    .map((p) => p.text ?? "")
    .join("")
    .trim();
  if (!texto) throw new Error("Gemini devolvió una respuesta vacía");
  return texto;
}
