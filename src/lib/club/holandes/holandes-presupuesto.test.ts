import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ContextoGrupo, ResultadoGrupo } from "./grupo";
import type { EntradaHolandes, JugadorHolandes } from "./tipos";

// Lo que hace la ronda cuando un grupo agota el presupuesto o sale
// aproximado. Provocarlo de verdad exige grupos enormes y retorcidos, así que
// aquí se sustituye `emparejarGrupo` y se mira solo la decisión de la ronda.
const emparejarGrupo = vi.fn<(ctx: ContextoGrupo) => ResultadoGrupo | null>();
vi.mock("./grupo", async (original) => ({
  ...(await original<typeof import("./grupo")>()),
  emparejarGrupo: (ctx: ContextoGrupo) => emparejarGrupo(ctx),
}));

const { emparejarHolandes } = await import("./index");
const { PresupuestoAgotado } = await import("./grupo");

function jug(ficha: string, tpn: number): JugadorHolandes {
  return { ficha, tpn, puntos: 0, rivales: [], colores: [], haTenidoBye: false, flotantes: [] };
}

const a = jug("a", 1);
const b = jug("b", 2);
const e: EntradaHolandes = { jugadores: [a, b], ronda: 1, rondasTotales: 1, colorInicial: "blancas", puntosBye: 0.5 };

// Con llaves: si beforeEach devuelve una función, vitest la llama al acabar
// la prueba como limpieza (y mockReset devuelve el propio mock).
beforeEach(() => {
  emparejarGrupo.mockReset();
});

describe("emparejarHolandes con el presupuesto de grupo.ts", () => {
  it("si se agota en modo estricto, motivo presupuesto y NO se reintenta relajando C3", () => {
    emparejarGrupo.mockImplementation(() => {
      throw new PresupuestoAgotado();
    });
    expect(emparejarHolandes(e)).toEqual({ ok: false, motivo: "presupuesto" });
    expect(emparejarGrupo).toHaveBeenCalledTimes(1);
    expect(emparejarGrupo.mock.calls[0][0].relajarC3).toBe(false);
  });

  it("si el estricto no tiene candidato y el relajado agota el presupuesto, motivo presupuesto", () => {
    emparejarGrupo.mockImplementation((ctx) => {
      if (!ctx.relajarC3) return null;
      throw new PresupuestoAgotado();
    });
    expect(emparejarHolandes(e)).toEqual({ ok: false, motivo: "presupuesto" });
    expect(emparejarGrupo).toHaveBeenCalledTimes(2);
  });

  it("el reintento relajado recibe una entrada nueva (la caché de grupo.ts va por entrada)", () => {
    emparejarGrupo.mockImplementation((ctx) => (ctx.relajarC3 ? { pares: [[a, b]], bajan: [] } : null));
    const s = emparejarHolandes(e);
    expect(s).toMatchObject({ ok: true, relajoC3: true });
    const [estricta, relajada] = emparejarGrupo.mock.calls.map((c) => c[0].entrada);
    expect(estricta).toBe(e);
    expect(relajada).not.toBe(e);
    expect(relajada).toEqual(e);
  });

  it("un grupo aproximado marca la ronda entera como aproximada", () => {
    emparejarGrupo.mockReturnValue({ pares: [[a, b]], bajan: [], aproximado: true });
    expect(emparejarHolandes(e)).toMatchObject({ ok: true, aproximado: true, relajoC3: false });
  });

  it("otros errores no se tapan", () => {
    emparejarGrupo.mockImplementation(() => {
      throw new TypeError("fallo de programación");
    });
    expect(() => emparejarHolandes(e)).toThrow(TypeError);
  });
});
