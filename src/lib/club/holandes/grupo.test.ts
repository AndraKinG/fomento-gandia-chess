import { describe, expect, it } from "vitest";
import { transposiciones } from "./candidatos";
import {
  emparejarGrupo,
  PRESUPUESTO_TRABAJO,
  PresupuestoAgotado,
  recorrerTransposiciones,
  sePuedeCompletar,
  vectorCalidad,
  type ContextoGrupo,
} from "./grupo";
import { hayEmparejamientoCompleto } from "./legalidad";
import type { Color, EntradaHolandes, Flotante, JugadorHolandes } from "./tipos";

function jug(ficha: string, tpn: number, puntos: number, extra: Partial<JugadorHolandes> = {}): JugadorHolandes {
  return {
    ficha,
    tpn,
    puntos,
    rivales: [],
    colores: [],
    haTenidoBye: false,
    flotantes: [],
    ...extra,
  };
}

function entrada(jugadores: JugadorHolandes[], ronda: number, rondasTotales = 9): EntradaHolandes {
  return { jugadores, ronda, rondasTotales, colorInicial: "blancas", puntosBye: 1 };
}

function ctx(
  residentes: JugadorHolandes[],
  opciones: {
    mdps?: JugadorHolandes[];
    resto?: JugadorHolandes[];
    esUltimo?: boolean;
    relajarC3?: boolean;
    ronda?: number;
    rondasTotales?: number;
  } = {}
): ContextoGrupo {
  const mdps = opciones.mdps ?? [];
  const resto = opciones.resto ?? [];
  return {
    entrada: entrada([...mdps, ...residentes, ...resto], opciones.ronda ?? 2, opciones.rondasTotales),
    residentes,
    mdps,
    resto,
    esUltimo: opciones.esUltimo ?? resto.length === 0,
    relajarC3: opciones.relajarC3 ?? false,
  };
}

/** Pares y descendentes por ficha, para comparar sin depender de objetos. */
function fichas(r: ReturnType<typeof emparejarGrupo>) {
  if (!r) return null;
  return { pares: r.pares.map(([a, b]) => [a.ficha, b.ficha]), bajan: r.bajan.map((j) => j.ficha) };
}

/** Compara vectores en orden lexicográfico. */
function lex(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

const historia = (n: number): Flotante[] => Array<Flotante>(n).fill(null);

/** Generador pseudoaleatorio con semilla (mulberry32), para que sea repetible. */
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

/**
 * Grupo patológico de la revisión de la T5: `n` residentes y `m` MDP, con un
 * 60 % de preferencia absoluta por negras (tres blancas seguidas), y 24 de
 * abajo. Sin presupuesto tardaba de 4 s (15+2) a más de 90 s (21+2).
 */
function grupoPatologico(n: number, m: number): Omit<ContextoGrupo, "relajarC3"> {
  const r = azar(n * 31 + m);
  let k = 0;
  const mk = (puntos: number, f: number): JugadorHolandes =>
    jug(`p${k}`, ++k, puntos, {
      colores: (r() < f
        ? ["negras", "blancas", "blancas", "blancas"]
        : r() < 0.5
          ? ["blancas", "negras", "blancas", "negras"]
          : ["negras", "blancas", "negras", "blancas"]) as Color[],
      flotantes: [null, r() < 0.3 ? "abajo" : null, r() < 0.3 ? "arriba" : null, r() < 0.3 ? "abajo" : null],
    });
  const mdps = Array.from({ length: m }, () => mk(4, 0.6));
  const residentes = Array.from({ length: n }, () => mk(3, 0.6));
  const resto = [...Array.from({ length: 14 }, () => mk(2.5, 0.2)), ...Array.from({ length: 10 }, () => mk(2, 0.2))];
  const todos = [...mdps, ...residentes, ...resto];
  for (let i = 0; i < todos.length; i++)
    for (let j = i + 1; j < todos.length; j++)
      if (r() < 0.1) {
        todos[i].rivales.push(todos[j].ficha);
        todos[j].rivales.push(todos[i].ficha);
      }
  return { entrada: entrada(todos, 5), residentes, mdps, resto, esUltimo: false };
}

describe("recorrerTransposiciones", () => {
  it("sin poda sale el mismo orden que transposiciones() (Art. 4.2)", () => {
    for (const [m, n1] of [
      [3, 2],
      [4, 2],
      [5, 3],
      [6, 3],
    ]) {
      const s2 = Array.from({ length: m }, (_, i) => i + 10);
      const esperado = [...transposiciones(s2, n1)].map((t) => t.slice(0, n1).join(","));
      const visto: string[] = [];
      recorrerTransposiciones(s2.length, n1, () => true, (prefijo) => {
        visto.push(prefijo.map((i) => s2[i]).join(","));
      });
      expect(visto).toEqual(esperado);
    }
  });
});

describe("emparejarGrupo", () => {
  it("homogéneo de 4 sin historia: 1-3 y 2-4 (Art. 3.3)", () => {
    const js = [jug("a", 1, 0), jug("b", 2, 0), jug("c", 3, 0), jug("d", 4, 0)];
    expect(fichas(emparejarGrupo(ctx(js, { ronda: 1 })))).toEqual({
      pares: [
        ["a", "c"],
        ["b", "d"],
      ],
      bajan: [],
    });
  });

  it("el BSN sale de la clasificación (Art. 1.2 y 4.1), no del orden de llegada", () => {
    const js = [jug("d", 4, 0), jug("b", 2, 0), jug("c", 3, 0), jug("a", 1, 0)];
    expect(fichas(emparejarGrupo(ctx(js, { ronda: 1 })))?.pares).toEqual([
      ["a", "c"],
      ["b", "d"],
    ]);
  });

  it("homogéneo de 4 donde 1 ya jugó contra 3: transposición a 1-4, 2-3 (C1 + Art. 4.2)", () => {
    const h = { flotantes: historia(1) };
    const js = [
      jug("a", 1, 1, { ...h, rivales: ["c"] }),
      jug("b", 2, 1, h),
      jug("c", 3, 1, { ...h, rivales: ["a"] }),
      jug("d", 4, 1, h),
    ];
    expect(fichas(emparejarGrupo(ctx(js)))).toEqual({
      pares: [
        ["a", "d"],
        ["b", "c"],
      ],
      bajan: [],
    });
  });

  it("prefiere el candidato que respeta colores (C12) aunque sea una transposición posterior", () => {
    // Preferencias SUAVES (diferencia 0, Art. 1.7.3), para que decida C12 y
    // no C13: a y c quieren negras; b y d, blancas.
    const h = { flotantes: historia(2) };
    const js = [
      jug("a", 1, 1, { ...h, rivales: ["b"], colores: ["negras", "blancas"] }),
      jug("b", 2, 1, { ...h, rivales: ["a"], colores: ["blancas", "negras"] }),
      jug("c", 3, 1, { ...h, rivales: ["d"], colores: ["negras", "blancas"] }),
      jug("d", 4, 1, { ...h, rivales: ["c"], colores: ["blancas", "negras"] }),
    ];
    const c = ctx(js);
    const r = emparejarGrupo(c);
    expect(fichas(r)?.pares).toEqual([
      ["a", "d"],
      ["b", "c"],
    ]);
    // El natural (1-3, 2-4) es legal pero peor: dos jugadores sin su color.
    const natural = { pares: [[js[0], js[2]], [js[1], js[3]]] as [JugadorHolandes, JugadorHolandes][], bajan: [] };
    expect(lex(vectorCalidad(r!, c), vectorCalidad(natural, c))).toBeLessThan(0);
  });

  it("C13: con el mismo C12, prefiere que pierda su color un suave y no un fuerte", () => {
    // a y c, preferencia fuerte por blancas (diferencia −1); b, suave por
    // blancas; d, suave por negras. 1-3, 2-4 deja a un fuerte sin color;
    // 1-4, 2-3 deja sin color al suave b (el fuerte gana, Art. 5.2.2).
    const h = { flotantes: historia(3) };
    const fuerteBlancas: Color[] = ["negras", "blancas", "negras"];
    const js = [
      jug("a", 1, 1.5, { ...h, colores: fuerteBlancas }),
      jug("b", 2, 1.5, { ...h, colores: ["blancas", "negras"] }),
      jug("c", 3, 1.5, { ...h, colores: fuerteBlancas }),
      jug("d", 4, 1.5, { ...h, colores: ["negras", "blancas"] }),
    ];
    expect(fichas(emparejarGrupo(ctx(js, { ronda: 4 })))?.pares).toEqual([
      ["a", "d"],
      ["b", "c"],
    ]);
  });

  it("heterogéneo: el MDP juega contra el primer residente de S2 compatible (Art. 3.7)", () => {
    const h = { flotantes: historia(1) };
    const mdp = jug("x", 1, 1, { ...h, rivales: ["a"] });
    const js = [
      jug("a", 2, 0.5, { ...h, rivales: ["x"] }),
      jug("b", 3, 0.5, h),
      jug("c", 4, 0.5, h),
    ];
    expect(fichas(emparejarGrupo(ctx(js, { mdps: [mdp] })))).toEqual({
      pares: [
        ["x", "b"],
        ["a", "c"],
      ],
      bajan: [],
    });
  });

  it("impar en el último grupo: baja el de menos puntos y mayor BSN que no ha descansado (C5 + C2)", () => {
    const h = { flotantes: historia(2) };
    const mdp = jug("m", 1, 2, h);
    const js = [
      jug("r2", 2, 1, h),
      jug("r3", 3, 1, h),
      jug("r4", 4, 1, h),
      jug("r5", 5, 1, { ...h, haTenidoBye: true }),
    ];
    const c = ctx(js, { mdps: [mdp], ronda: 3, esUltimo: true });
    expect(fichas(emparejarGrupo(c))).toEqual({
      pares: [
        ["m", "r2"],
        ["r3", "r5"],
      ],
      bajan: ["r4"],
    });
    // C5 es lo primero del vector: los puntos de quien descansa.
    expect(vectorCalidad(emparejarGrupo(c)!, c)[0]).toBe(1);
  });

  it("C4: no elige un candidato que deja a los de abajo sin emparejamiento posible", () => {
    // Los dos del grupo inferior ya jugaron entre sí: el natural 1-3, 2-4 los
    // dejaría solos. Hay que bajar a dos (C6 lo más bajo posible: 2).
    const h = { flotantes: historia(2) };
    const js = [jug("a", 1, 1, h), jug("b", 2, 1, h), jug("c", 3, 1, h), jug("d", 4, 1, h)];
    const resto = [jug("e", 5, 0, { ...h, rivales: ["f"] }), jug("f", 6, 0, { ...h, rivales: ["e"] })];
    expect(fichas(emparejarGrupo(ctx(js, { resto, ronda: 3 })))).toEqual({
      pares: [["a", "b"]],
      bajan: ["c", "d"],
    });
  });

  it("C4: el que baja tiene que poder jugar con alguien de abajo", () => {
    const h = { flotantes: historia(2) };
    const js = [jug("a", 1, 1, h), jug("b", 2, 1, h), jug("c", 3, 1, { ...h, rivales: ["d"] })];
    const resto = [jug("d", 4, 0, { ...h, rivales: ["c"] })];
    expect(fichas(emparejarGrupo(ctx(js, { resto, ronda: 3 })))).toEqual({
      pares: [["a", "c"]],
      bajan: ["b"],
    });
  });

  it("C8: elige al que baja para que el grupo siguiente se empareje mejor", () => {
    // Bajar a "c" lo dejaría sin rival en el grupo de 1 punto (ya jugó con
    // d, e y f) y ese grupo acabaría con dos descendentes; bajar a "b", no.
    const h = { flotantes: historia(3) };
    const js = [jug("a", 1, 2, h), jug("b", 2, 2, h), jug("c", 3, 2, { ...h, rivales: ["d", "e", "f"] })];
    const resto = [
      jug("d", 4, 1, { ...h, rivales: ["c"] }),
      jug("e", 5, 1, { ...h, rivales: ["c"] }),
      jug("f", 6, 1, { ...h, rivales: ["c"] }),
      jug("g", 7, 0, h),
    ];
    expect(fichas(emparejarGrupo(ctx(js, { resto, ronda: 4 })))).toEqual({
      pares: [["a", "c"]],
      bajan: ["b"],
    });
  });

  it("C6: con un rival imposible, hace todas las parejas que se puedan", () => {
    // "a" ya jugó con todo su grupo: no hay forma de hacer dos parejas, así
    // que el máximo es una y "a" tiene que bajar con otro.
    const h = { flotantes: historia(3) };
    const js = [
      jug("a", 1, 2, { ...h, rivales: ["b", "c", "d"] }),
      jug("b", 2, 2, { ...h, rivales: ["a"] }),
      jug("c", 3, 2, { ...h, rivales: ["a"] }),
      jug("d", 4, 2, { ...h, rivales: ["a"] }),
    ];
    const resto = [jug("e", 5, 1, h), jug("f", 6, 1, h)];
    const r = fichas(emparejarGrupo(ctx(js, { resto, ronda: 4 })));
    expect(r?.pares).toHaveLength(1);
    expect(r?.bajan).toContain("a");
    expect(r?.bajan).toHaveLength(2);
  });

  it("C14: no baja a quien ya bajó la ronda anterior si hay otro", () => {
    const h = historia(2);
    const js = [
      jug("a", 1, 1, { flotantes: h }),
      jug("b", 2, 1, { flotantes: h }),
      jug("c", 3, 1, { flotantes: [null, "abajo"] }),
    ];
    const resto = [jug("d", 4, 0, { flotantes: h })];
    expect(fichas(emparejarGrupo(ctx(js, { resto, ronda: 3 })))).toEqual({
      pares: [["a", "c"]],
      bajan: ["b"],
    });
  });

  it("C15: el MDP no juega contra quien ya subió la ronda anterior si hay otro", () => {
    const h = historia(2);
    const mdp = jug("x", 1, 2, { flotantes: h });
    const js = [
      jug("a", 2, 1, { flotantes: [null, "arriba"] }),
      jug("b", 3, 1, { flotantes: h }),
      jug("c", 4, 1, { flotantes: h }),
    ];
    expect(fichas(emparejarGrupo(ctx(js, { mdps: [mdp], ronda: 3, esUltimo: true })))).toEqual({
      pares: [
        ["x", "b"],
        ["a", "c"],
      ],
      bajan: [],
    });
  });

  it("C18: entre dos MDP iguales, juega hacia abajo el que no bajó la ronda anterior", () => {
    // Un solo residente: un MDP juega y el otro se queda en el Limbo (y, por
    // ser el último grupo, descansa). El que ya bajó no vuelve a jugar con
    // diferencia de puntos si se puede evitar: lectura literal de C18, que
    // mira las diferencias de las parejas de ESTE grupo.
    const mdps = [jug("x", 1, 2, { flotantes: [null, "abajo"] }), jug("y", 2, 2, { flotantes: historia(2) })];
    const js = [jug("a", 3, 1, { flotantes: historia(2) })];
    expect(fichas(emparejarGrupo(ctx(js, { mdps, ronda: 3, esUltimo: true })))).toEqual({
      pares: [["y", "a"]],
      bajan: ["x"],
    });
  });

  it("C4: dos que bajan juntos no cuentan como pareja (serán MDP, Art. 3.3)", () => {
    // x e y solo pueden jugar entre ellos; z puede descansar. El grafo
    // general diría que sí (x-y, z descansa), pero ningún grupo los
    // emparejaría: x e y serán MDP a la vez en todos los grupos siguientes.
    const h = { flotantes: historia(2) };
    const x = jug("x", 1, 2, { ...h, rivales: ["z"] });
    const y = jug("y", 2, 2, { ...h, rivales: ["z"] });
    const z = jug("z", 3, 1, { ...h, rivales: ["x", "y"] });
    const e = entrada([x, y, z], 3);
    expect(hayEmparejamientoCompleto([x, y, z], e, false)).toBe(true);
    expect(sePuedeCompletar([x, y], [z], e, false)).toBe(false);
    expect(sePuedeCompletar([x], [y, z], e, false)).toBe(true);
  });

  it("Limbo (4.4.1): si el de menos puntos no deja emparejar, se prueba otro", () => {
    // Un solo residente para dos MDP: el Limbo "de C7" sería y (menos
    // puntos), pero x ya jugó con a. Mejor dejar a x en el Limbo que no
    // emparejar la ronda.
    const h = { flotantes: historia(2) };
    const mdps = [jug("x", 1, 3, { ...h, rivales: ["a"] }), jug("y", 2, 2, h)];
    const js = [jug("a", 3, 1, { ...h, rivales: ["x"] })];
    expect(fichas(emparejarGrupo(ctx(js, { mdps, ronda: 3, esUltimo: true })))).toEqual({
      pares: [["y", "a"]],
      bajan: ["x"],
    });
  });

  describe("presupuesto de trabajo", () => {
    it("un grupo patológico acaba rápido: aproximado (legal) o PresupuestoAgotado, nunca colgado", () => {
      for (const [n, m, relajarC3] of [
        [17, 2, false],
        [21, 2, false],
        [17, 3, true],
      ] as [number, number, boolean][]) {
        const c = { ...grupoPatologico(n, m), relajarC3 };
        const t0 = Date.now();
        let r: ReturnType<typeof emparejarGrupo> = null;
        try {
          r = emparejarGrupo(c);
          expect(r?.aproximado).toBe(true);
          for (const [a, b] of r!.pares) expect(a.rivales).not.toContain(b.ficha);
        } catch (x) {
          expect(x).toBeInstanceOf(PresupuestoAgotado);
        }
        // ~1,2 s en el equipo de desarrollo; margen para máquinas lentas.
        expect(Date.now() - t0).toBeLessThan(6000);
      }
    }, 30000);

    it("sin presupuesto ninguno: PresupuestoAgotado, distinto de null", () => {
      const js = [jug("a", 1, 0), jug("b", 2, 0), jug("c", 3, 0), jug("d", 4, 0)];
      expect(() => emparejarGrupo(ctx(js, { ronda: 1 }), 0)).toThrow(PresupuestoAgotado);
    });

    it("presupuesto corto: devuelve un candidato legal marcado como aproximado", () => {
      const h = { flotantes: historia(1) };
      const js = Array.from({ length: 16 }, (_, i) =>
        jug(`p${i + 1}`, i + 1, 1, { ...h, colores: [i < 10 ? "negras" : "blancas"] })
      );
      const r = emparejarGrupo(ctx(js, { esUltimo: true }), 20_000);
      expect(r?.aproximado).toBe(true);
      expect(r?.pares).toHaveLength(8);
      // Con el presupuesto normal, el mismo grupo sale exacto.
      expect(emparejarGrupo(ctx(js, { esUltimo: true }), PRESUPUESTO_TRABAJO)?.aproximado).toBe(false);
    });
  });

  it("devuelve null si ningún candidato cumple C1–C4", () => {
    const h = { flotantes: historia(1) };
    const js = [jug("a", 1, 1, { ...h, rivales: ["b"] }), jug("b", 2, 1, { ...h, rivales: ["a"] })];
    expect(emparejarGrupo(ctx(js, { esUltimo: true }))).toBeNull();
  });

  it("C3: sin relajar no cruza a dos no topscorers con la misma preferencia absoluta", () => {
    const dosBlancas: Color[] = ["blancas", "blancas"];
    const h = { flotantes: historia(2) };
    const js = [jug("a", 1, 1, { ...h, colores: dosBlancas }), jug("b", 2, 1, { ...h, colores: dosBlancas })];
    expect(emparejarGrupo(ctx(js, { ronda: 3, esUltimo: true }))).toBeNull();
    const r = emparejarGrupo(ctx(js, { ronda: 3, esUltimo: true, relajarC3: true }));
    expect(fichas(r)?.pares).toEqual([["a", "b"]]);
  });

  it("relajarC3: el vector pone primero el número de violaciones de C3", () => {
    const dosBlancas: Color[] = ["blancas", "blancas"];
    const h = { flotantes: historia(2) };
    const js = [
      jug("a", 1, 1, { ...h, colores: dosBlancas }),
      jug("b", 2, 1, { ...h, colores: dosBlancas }),
      jug("c", 3, 0.5, { ...h, colores: ["negras", "blancas"] }),
    ];
    const relajado = ctx(js, { ronda: 3, esUltimo: true, relajarC3: true });
    const estricto = ctx(js, { ronda: 3, esUltimo: true });
    type Pares = [JugadorHolandes, JugadorHolandes][];
    const choque = { pares: [[js[0], js[1]]] as Pares, bajan: [js[2]] };
    const limpio = { pares: [[js[0], js[2]]] as Pares, bajan: [js[1]] };
    // Con C3 relajado: [violaciones de C3, C5 (puntos de quien descansa), …].
    expect(vectorCalidad(choque, relajado).slice(0, 2)).toEqual([1, 0.5]);
    expect(vectorCalidad(limpio, relajado).slice(0, 2)).toEqual([0, 1]);
    // Aunque C5 es peor, gana el de menos violaciones de C3.
    expect(lex(vectorCalidad(limpio, relajado), vectorCalidad(choque, relajado))).toBeLessThan(0);
    // Sin relajar, el vector empieza directamente por C5.
    expect(vectorCalidad(limpio, estricto)[0]).toBe(1);
  });

  it("C3 relajado: entre dos candidatos prefiere el de menos violaciones antes que C5", () => {
    // Último grupo de 3: a y b con preferencia absoluta por negras, c no. Con
    // C3 relajado, a-b es legal pero cuesta una violación; mejor a-c o b-c.
    const dosBlancas: Color[] = ["blancas", "blancas"];
    const h = { flotantes: historia(2) };
    const js = [
      jug("a", 1, 1, { ...h, colores: dosBlancas }),
      jug("b", 2, 1, { ...h, colores: dosBlancas }),
      jug("c", 3, 1, { ...h, colores: ["negras", "blancas"] }),
    ];
    const r = fichas(emparejarGrupo(ctx(js, { ronda: 3, esUltimo: true, relajarC3: true })));
    expect(r).toEqual({ pares: [["a", "c"]], bajan: ["b"] });
  });

  it("es determinista: el orden de entrada no cambia nada", () => {
    // Con historia de verdad (rivales, colores y flotantes variados) y la
    // entrada barajada de varias formas: el resultado sale de la
    // clasificación (Art. 1.2), no del orden en que llegan.
    const r = azar(99);
    const js = Array.from({ length: 10 }, (_, i) =>
      jug(`p${i + 1}`, i + 1, 2, {
        colores: [r() < 0.5 ? "blancas" : "negras", r() < 0.5 ? "blancas" : "negras", r() < 0.5 ? "blancas" : "negras"],
        flotantes: [null, r() < 0.3 ? "abajo" : null, r() < 0.3 ? "arriba" : null],
      })
    );
    for (let i = 0; i < js.length; i++)
      for (let k = i + 1; k < js.length; k++)
        if (r() < 0.2) {
          js[i].rivales.push(js[k].ficha);
          js[k].rivales.push(js[i].ficha);
        }
    const resto = [jug("x", 11, 1, { flotantes: historia(3) }), jug("y", 12, 1, { flotantes: historia(3) })];
    const base = fichas(emparejarGrupo(ctx(js, { resto, ronda: 4 })));
    expect(base).not.toBeNull();
    for (let vez = 0; vez < 5; vez++) {
      const barajados = [...js].sort(() => r() - 0.5);
      expect(fichas(emparejarGrupo(ctx(barajados, { resto: [...resto].reverse(), ronda: 4 })))).toEqual(base);
    }
  });

  it("un grupo grande sin solución perfecta se resuelve en poco tiempo (poda)", () => {
    // 16 jugadores; 10 quieren blancas y 6 negras: C12 no puede ser 0 y la
    // enumeración literal pasaría de cien millones de candidatos.
    const h = { flotantes: historia(1) };
    const js = Array.from({ length: 16 }, (_, i) =>
      jug(`p${i + 1}`, i + 1, 1, { ...h, colores: [i < 10 ? "negras" : "blancas"] })
    );
    const t0 = Date.now();
    const r = emparejarGrupo(ctx(js, { esUltimo: true }));
    expect(r?.pares).toHaveLength(8);
    expect(Date.now() - t0).toBeLessThan(2000);
  });
});
