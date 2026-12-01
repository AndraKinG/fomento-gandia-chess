import { describe, it, expect, vi } from "vitest";

// `server-only` lanza fuera de Next; aquí solo se prueba la lógica pura.
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));

import { soloPublicadas } from "./publico";

describe("soloPublicadas", () => {
  it("deja pasar solo las publicadas", () => {
    const filas = [
      { estado: "publicada", id: 1 },
      { estado: "borrador", id: 2 },
      { estado: "descartada", id: 3 },
    ];
    expect(soloPublicadas(filas)).toEqual([{ estado: "publicada", id: 1 }]);
  });
});
