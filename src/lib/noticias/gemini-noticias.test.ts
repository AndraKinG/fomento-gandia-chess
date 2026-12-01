import { afterEach, describe, expect, it, vi } from "vitest";

// `server-only` lanza fuera de Next; aquí solo se prueba la lógica.
vi.mock("server-only", () => ({}));

import { pedirGemini } from "./gemini-noticias";
import { SUPLENTE } from "@/lib/asistente/gemini";

const cuerpoOk = (t: string) =>
  new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: t }] } }] }), {
    status: 200,
  });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("pedirGemini", () => {
  it("lanza sin GEMINI_API_KEY", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    await expect(pedirGemini("i", "{}")).rejects.toThrow(/GEMINI_API_KEY/);
  });

  it("reintenta con el suplente ante un 429", async () => {
    vi.stubEnv("GEMINI_API_KEY", "clave-de-prueba");
    const f = vi
      .fn()
      .mockResolvedValueOnce(new Response("x", { status: 429 }))
      .mockResolvedValueOnce(cuerpoOk("hola"));
    vi.stubGlobal("fetch", f);
    await expect(pedirGemini("i", "{}")).resolves.toBe("hola");
    expect(f).toHaveBeenCalledTimes(2);
    expect(String(f.mock.calls[1][0])).toContain(SUPLENTE);
  });

  it("lanza ante otro error", async () => {
    vi.stubEnv("GEMINI_API_KEY", "clave-de-prueba");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("x", { status: 500 })));
    await expect(pedirGemini("i", "{}")).rejects.toThrow(/500/);
  });
});
