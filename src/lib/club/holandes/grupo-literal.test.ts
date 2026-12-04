/**
 * Prueba diferencial: el motor de grupo.ts (que poda) contra la lectura
 * LITERAL del Art. 3 — generar todos los candidatos en el orden de 3.6/3.7,
 * descartar los que no cumplen C1–C4, y quedarse con el de menor vector de
 * calidad y, a igualdad, con el primero generado (3.4 y 3.8). Si la poda
 * cambiara algún resultado, aquí saldría.
 */
import { describe, expect, it } from "vitest";
import { conjuntosMdp, intercambios, transposiciones } from "./candidatos";
import { emparejarGrupo, evaluadorDeCalidad, sePuedeCompletar, type ContextoGrupo, type ResultadoGrupo } from "./grupo";
import { puedeDescansar, puedenJugar } from "./legalidad";
import type { Color, Flotante, JugadorHolandes } from "./tipos";

type J = JugadorHolandes;

function azar(semilla: number) {
  let s = semilla >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function lex(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

const porClasificacion = (a: J, b: J) => b.puntos - a.puntos || a.tpn - b.tpn;

/** La lectura literal del Art. 3, sin ninguna poda. */
function referencia(ctx: ContextoGrupo): ResultadoGrupo | null {
  const e = ctx.entrada;
  const evaluar = evaluadorDeCalidad(ctx);
  const mdps = [...ctx.mdps].sort(porClasificacion);
  const res = [...ctx.residentes].sort(porClasificacion);
  let mejor: { r: ResultadoGrupo; v: number[] } | null = null;

  const legal = (pares: [J, J][], bajan: J[]) => {
    if (!pares.every(([a, b]) => puedenJugar(a, b, e, ctx.relajarC3))) return false;
    if (ctx.esUltimo) return bajan.length <= 1 && bajan.every(puedeDescansar);
    return sePuedeCompletar(bajan, ctx.resto, e, ctx.relajarC3);
  };
  const considerar = (pares: [J, J][], bajan: J[]) => {
    if (!legal(pares, bajan)) return;
    const r = { pares, bajan: [...bajan].sort(porClasificacion) };
    const v = evaluar(r);
    if (mejor === null || lex(v, mejor.v) < 0) mejor = { r, v };
  };

  for (let m1 = Math.min(mdps.length, res.length); m1 >= 0; m1--) {
    // 4.4.2, todos los conjuntos: C7 en el vector elige el Limbo más bajo
    // posible (lectura de 4.4.1 documentada en grupo.ts).
    for (const c of conjuntosMdp(
      mdps.map((_, i) => i + 1),
      m1
    )) {
      const s1 = c.map((b) => mdps[b - 1]);
      const limbo = mdps.filter((_, i) => !c.includes(i + 1));
      for (const t of transposiciones(
        res.map((_, i) => i + 1),
        m1
      )) {
        const paresMdp = s1.map((m, i) => [m, res[t[i] - 1]] as [J, J]);
        const usados = new Set(t.slice(0, m1));
        const rm = res.filter((_, i) => !usados.has(i + 1));
        for (let n1 = Math.floor(rm.length / 2); n1 >= 0; n1--) {
          const b1 = Array.from({ length: n1 }, (_, i) => i + 1);
          const b2 = Array.from({ length: rm.length - n1 }, (_, i) => n1 + i + 1);
          for (const x of [{ s1: b1, s2: b2 }, ...intercambios(b1, b2)]) {
            for (const tt of transposiciones(x.s2, n1)) {
              const pares = x.s1.map((b, i) => [rm[b - 1], rm[tt[i] - 1]] as [J, J]);
              const bajan = [...limbo, ...tt.slice(n1).map((b) => rm[b - 1])];
              considerar([...paresMdp, ...pares], bajan);
            }
          }
        }
      }
    }
  }
  return mejor === null ? null : (mejor as { r: ResultadoGrupo }).r;
}

/** Un grupo al azar, pequeño para que la enumeración literal quepa. */
function grupoAlAzar(r: () => number): ContextoGrupo {
  const ronda = 2 + Math.floor(r() * 4);
  const rondasTotales = r() < 0.35 ? ronda : ronda + 1 + Math.floor(r() * 3);
  const nRes = 1 + Math.floor(r() * 6);
  const nMdp = r() < 0.5 ? 0 : 1 + Math.floor(r() * 2);
  const nResto = r() < 0.4 ? 0 : 1 + Math.floor(r() * 3);
  const total = nRes + nMdp + nResto;
  const tpns = Array.from({ length: total }, (_, i) => i + 1).sort(() => r() - 0.5);
  const base = 1 + 0.5 * Math.floor(r() * 3);
  let k = 0;
  const nuevo = (puntos: number): J => {
    const jugadas = ronda - 1 - (r() < 0.2 ? 1 : 0);
    return {
      ficha: `p${k}`,
      tpn: tpns[k++],
      puntos,
      rivales: [],
      colores: Array.from({ length: jugadas }, () => (r() < 0.5 ? "blancas" : "negras") as Color),
      haTenidoBye: r() < 0.25,
      flotantes: Array.from({ length: ronda - 1 }, () => (["abajo", "arriba", null, null] as Flotante[])[Math.floor(r() * 4)]),
    };
  };
  const mdps = Array.from({ length: nMdp }, () => nuevo(base + 0.5 * (1 + Math.floor(r() * 3))));
  const residentes = Array.from({ length: nRes }, () => nuevo(base));
  const resto = Array.from({ length: nResto }, () => nuevo(base - 0.5 * (1 + Math.floor(r() * 2))));
  const todos = [...mdps, ...residentes, ...resto];
  for (let i = 0; i < todos.length; i++)
    for (let j = i + 1; j < todos.length; j++)
      if (r() < 0.25) {
        todos[i].rivales.push(todos[j].ficha);
        todos[j].rivales.push(todos[i].ficha);
      }
  return {
    entrada: { jugadores: todos, ronda, rondasTotales, colorInicial: r() < 0.5 ? "blancas" : "negras", puntosBye: 1 },
    residentes,
    mdps,
    resto,
    esUltimo: nResto === 0,
    relajarC3: r() < 0.3,
  };
}

const fichas = (x: ResultadoGrupo | null) =>
  x && { pares: x.pares.map(([a, b]) => [a.ficha, b.ficha]), bajan: x.bajan.map((j) => j.ficha) };

describe("emparejarGrupo contra la enumeración literal del Art. 3", () => {
  it("da el mismo candidato en 400 grupos al azar", () => {
    const r = azar(20261204);
    let conSolucion = 0;
    for (let caso = 0; caso < 400; caso++) {
      const ctx = grupoAlAzar(r);
      const esperado = fichas(referencia(ctx));
      expect({ caso, r: fichas(emparejarGrupo(ctx)) }).toEqual({ caso, r: esperado });
      if (esperado) conSolucion++;
    }
    // Que la prueba no sea trivial: la mayoría de grupos tienen solución.
    expect(conSolucion).toBeGreaterThan(200);
  });
});
