import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => null }));
vi.mock("@/lib/vivo/difundir", () => ({
  difundirChat: async () => {},
  difundirPartida: async () => {},
  difundirTorneo: async () => {},
}));

import { guardarYAvisar } from "./guardar";

/**
 * Una base de mentira que apunta las condiciones del UPDATE y contesta como la de verdad:
 * si alguna condición no la cumple la fila, no se cambia nada (null).
 */
function baseFalsa(fila: Record<string, unknown>) {
  const condiciones: [string, string, unknown][] = [];
  const consulta = {
    update: () => consulta,
    eq: (c: string, v: unknown) => (condiciones.push(["eq", c, v]), consulta),
    is: (c: string, v: unknown) => (condiciones.push(["is", c, v]), consulta),
    select: () => consulta,
    maybeSingle: async () => {
      const cumple = condiciones.every(([, c, v]) => (fila[c] ?? null) === v);
      return { data: cumple ? fila : null, error: null };
    },
  };
  return { db: { from: () => consulta } as never, condiciones };
}

/**
 * Auditoría del 2026-12-07: las acciones del jugador escribían la fila entera sin
 * condición. Si B abandonaba mientras la jugada de A iba de camino, `abandonar` cerraba
 * la partida (y el emparejamiento del torneo) y luego `mover` la reescribía con
 * `resultado: null`: la partida "resucitaba" con el torneo ya apuntado.
 */
describe("guardarYAvisar con soloSinResultado", () => {
  it("una partida aún sin resultado se guarda", async () => {
    const { db, condiciones } = baseFalsa({ id: "p1", resultado: null });
    expect(await guardarYAvisar(db, "p1", { turno: "b" }, { soloSinResultado: true })).not.toBeNull();
    expect(condiciones).toContainEqual(["is", "resultado", null]);
  });

  it("una partida que ya terminó no se reescribe: devuelve null", async () => {
    const { db } = baseFalsa({ id: "p1", resultado: "0-1" });
    expect(await guardarYAvisar(db, "p1", { resultado: null }, { soloSinResultado: true })).toBeNull();
  });

  it("sin la opción, como antes (guardar el enlace al repositorio en una terminada)", async () => {
    const { db, condiciones } = baseFalsa({ id: "p1", resultado: "0-1", game_id: null });
    expect(await guardarYAvisar(db, "p1", { game_id: "g1" }, { soloSinPartida: true })).not.toBeNull();
    expect(condiciones.some(([, c]) => c === "resultado")).toBe(false);
  });
});
