import { describe, it, expect, vi, afterEach } from "vitest";
import { rutaImagenPublica } from "./imagen";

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
