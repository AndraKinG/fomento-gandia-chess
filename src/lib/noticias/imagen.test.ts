import { describe, it, expect, vi, afterEach } from "vitest";
import { esImagenReal, rutaImagenPublica } from "./imagen";

describe("rutaImagenPublica", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("sin imagen, la portada por defecto del origen", () => {
    expect(rutaImagenPublica(null, "interclubs")).toBe("/noticias/interclubs.svg");
    expect(rutaImagenPublica(null, "propuesta")).toBe("/noticias/propuesta.svg");
  });
  it("con imagen, la URL pública del bucket", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
    expect(rutaImagenPublica("abc.jpg", "torneo_club")).toBe(
      "https://x.supabase.co/storage/v1/object/public/noticias/abc.jpg"
    );
  });
});

describe("esImagenReal", () => {
  const bytes = (...v: number[]) => new Uint8Array(v);
  const texto = (s: string) => new TextEncoder().encode(s);

  it("reconoce JPG, PNG y WebP por su firma", () => {
    expect(esImagenReal(bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0))).toBe(true);
    expect(esImagenReal(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0))).toBe(true);
    expect(esImagenReal(texto("RIFF\u0000\u0000\u0000\u0000WEBP"))).toBe(true);
  });

  it("rechaza lo que solo DICE ser una imagen", () => {
    expect(esImagenReal(texto("<svg xmlns="))).toBe(false);
    expect(esImagenReal(texto("<html><body>"))).toBe(false);
    expect(esImagenReal(texto("RIFF\u0000\u0000\u0000\u0000WAVE"))).toBe(false);
    expect(esImagenReal(bytes())).toBe(false);
  });
});
