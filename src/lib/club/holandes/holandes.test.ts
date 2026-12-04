import { describe, expect, it } from "vitest";
import type { RondaJugada } from "../clasificacion";
import { derivarEstado } from "./estado";
import { emparejarHolandes, ordenDeMesas } from "./index";
import type { Color, EntradaHolandes, JugadorHolandes, Par, SalidaHolandes } from "./tipos";

function jug(ficha: string, tpn: number, puntos = 0, extra: Partial<JugadorHolandes> = {}): JugadorHolandes {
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

function entrada(
  jugadores: JugadorHolandes[],
  ronda: number,
  rondasTotales: number,
  colorInicial: Color = "blancas"
): EntradaHolandes {
  return { jugadores, ronda, rondasTotales, colorInicial, puntosBye: 0.5 };
}

function exito(s: SalidaHolandes) {
  if (!s.ok) throw new Error(`se esperaba ok:true y salió ${s.motivo}`);
  return s;
}

const texto = (pares: Par[]) => pares.map((p) => `${p.blancas}-${p.negras}`);

/** Generador pseudoaleatorio con semilla (mulberry32): repetible. */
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

const inscritosDe = (n: number) => Array.from({ length: n }, (_, i) => ({ ficha: `j${i + 1}`, tpn: i + 1 }));

/**
 * Juega un torneo entero con resultados al azar (con semilla) y devuelve las
 * rondas jugadas y la salida del motor en cada una. Para en cuanto una no sale.
 */
function simular(n: number, rondasTotales: number, semilla: number) {
  const r = azar(semilla);
  const inscritos = inscritosDe(n);
  const colorInicial: Color = r() < 0.5 ? "blancas" : "negras";
  const jugadas: RondaJugada[] = [];
  const salidas: SalidaHolandes[] = [];
  for (let ronda = 1; ronda <= rondasTotales; ronda++) {
    const jugadores = derivarEstado(jugadas, inscritos, 0.5);
    const s = emparejarHolandes(entrada(jugadores, ronda, rondasTotales, colorInicial));
    salidas.push(s);
    if (!s.ok) break;
    jugadas.push({
      numero: ronda,
      descansa: s.descansa,
      emparejamientos: s.pares.map((p) => {
        const x = r();
        return { ...p, resultado: x < 0.4 ? "1" : x < 0.7 ? "0" : "0.5" };
      }),
    });
  }
  return { jugadas, salidas };
}

describe("emparejarHolandes: torneos mínimos (Review Focus 1)", () => {
  it("2 jugadores, ronda 1: una sola partida y nadie descansa", () => {
    const s = exito(emparejarHolandes(entrada([jug("a", 1), jug("b", 2)], 1, 1)));
    // 5.2.5: el mejor clasificado (TPN 1, impar) lleva el color inicial.
    expect(s.pares).toEqual([{ blancas: "a", negras: "b" }]);
    expect(s.descansa).toBeNull();
    expect(s.violacionesColor).toEqual([]);
    expect(s.relajoC3).toBe(false);
    expect(s.aproximado).toBe(false);
  });

  it("3 jugadores, 2 rondas: en la ronda 2 descansa uno que no descansó", () => {
    const inscritos = [
      { ficha: "a", tpn: 1 },
      { ficha: "b", tpn: 2 },
      { ficha: "c", tpn: 3 },
    ];
    const r1 = exito(emparejarHolandes(entrada(derivarEstado([], inscritos, 0.5), 1, 2)));
    // 1.9.1: el bye es de quien baja del último grupo; en la ronda 1 es el
    // último del orden (C5 a C7 empatan y decide el orden de S2).
    expect(r1.descansa).toBe("c");
    expect(texto(r1.pares)).toEqual(["a-b"]);

    const jugadas: RondaJugada[] = [{ numero: 1, descansa: "c", emparejamientos: [{ ...r1.pares[0], resultado: "1" }] }];
    const r2 = exito(emparejarHolandes(entrada(derivarEstado(jugadas, inscritos, 0.5), 2, 2)));
    expect(r2.descansa).not.toBeNull();
    expect(r2.descansa).not.toBe("c");
    expect(r2.pares).toHaveLength(1);
    const enLaMesa = [r2.pares[0].blancas, r2.pares[0].negras];
    expect(enLaMesa).toContain("c");
  });

  it("sin jugadores sale una ronda vacía, y con uno solo, ese descansa", () => {
    const vacia = exito(emparejarHolandes(entrada([], 1, 1)));
    expect(vacia.pares).toEqual([]);
    expect(vacia.descansa).toBeNull();
    const uno = exito(emparejarHolandes(entrada([jug("a", 1)], 1, 1)));
    expect(uno.pares).toEqual([]);
    expect(uno.descansa).toBe("a");
  });
});

describe("emparejarHolandes: ronda 1", () => {
  it("ronda 1 de 8: 1-5, 6-2, 3-7, 8-4 con colorInicial blancas", () => {
    // Art. 3.2: S1 = 1..4, S2 = 5..8, y 1-5, 2-6, 3-7, 4-8. Colores de 5.2.5:
    // el mejor clasificado lleva el color inicial con TPN impar y el contrario
    // con TPN par. Mesas por C.04.2 3.6: a igualdad de puntos, el TPN del
    // mejor clasificado de cada pareja.
    const js = Array.from({ length: 8 }, (_, i) => jug(String(i + 1), i + 1));
    const s = exito(emparejarHolandes(entrada(js, 1, 4)));
    expect(texto(s.pares)).toEqual(["1-5", "6-2", "3-7", "8-4"]);
    expect(s.descansa).toBeNull();
  });

  it("con colorInicial negras se dan la vuelta los colores, no las mesas", () => {
    const js = Array.from({ length: 8 }, (_, i) => jug(String(i + 1), i + 1));
    const s = exito(emparejarHolandes(entrada(js, 1, 4, "negras")));
    expect(texto(s.pares)).toEqual(["5-1", "2-6", "7-3", "4-8"]);
  });

  it("no depende del orden en que lleguen los jugadores (Art. 1.2 ordena)", () => {
    const js = Array.from({ length: 7 }, (_, i) => jug(String(i + 1), i + 1));
    const a = emparejarHolandes(entrada(js, 1, 4));
    const b = emparejarHolandes(entrada([...js].reverse(), 1, 4));
    expect(b).toEqual(a);
    expect(exito(a).descansa).toBe("7");
  });
});

describe("ordenDeMesas (C.04.2 3.6)", () => {
  const js = [jug("a", 1, 2), jug("b", 2, 1), jug("c", 3, 2), jug("d", 4, 2), jug("e", 5, 1), jug("f", 6, 0)];

  it("primero los puntos del mejor clasificado, luego la suma, luego su TPN", () => {
    const pares: Par[] = [
      { blancas: "e", negras: "f" }, // mejor e: 1 punto, suma 1
      { blancas: "b", negras: "c" }, // mejor c: 2 puntos, suma 3
      { blancas: "d", negras: "a" }, // mejor a: 2 puntos, suma 4
    ];
    expect(texto(ordenDeMesas(pares, js))).toEqual(["d-a", "b-c", "e-f"]);
  });

  it("a igualdad de puntos y de suma, el menor TPN del mejor clasificado", () => {
    const pares: Par[] = [
      { blancas: "d", negras: "e" }, // mejor d: TPN 4
      { blancas: "b", negras: "c" }, // mejor c: TPN 3
    ];
    expect(texto(ordenDeMesas(pares, js))).toEqual(["b-c", "d-e"]);
  });

  it("el mejor clasificado es el de más puntos aunque tenga peor TPN", () => {
    // b (TPN 2, 1 punto) frente a d (TPN 4, 2 puntos): el mejor es d (Art. 1.2),
    // así que para la mesa cuenta el TPN 4, no el 2.
    const pares: Par[] = [
      { blancas: "b", negras: "d" }, // mejor d: 2 puntos, suma 3, TPN 4
      { blancas: "c", negras: "e" }, // mejor c: 2 puntos, suma 3, TPN 3
    ];
    expect(texto(ordenDeMesas(pares, js))).toEqual(["c-e", "b-d"]);
  });

  it("no cambia la lista que recibe", () => {
    const pares: Par[] = [
      { blancas: "e", negras: "f" },
      { blancas: "d", negras: "a" },
    ];
    const copia = structuredClone(pares);
    ordenDeMesas(pares, js);
    expect(pares).toEqual(copia);
  });
});

describe("emparejarHolandes: propiedades sobre torneos al azar", () => {
  it("nunca empareja dos que ya jugaron", () => {
    for (let n = 4; n <= 12; n++) {
      for (let semilla = 1; semilla <= 6; semilla++) {
        const rondas = Math.ceil(n / 2);
        const { jugadas, salidas } = simular(n, rondas, n * 100 + semilla);
        // Con el tope ceil(N/2) los rivales y el bye nunca atascan.
        expect(salidas.every((s) => s.ok)).toBe(true);
        expect(jugadas).toHaveLength(rondas);

        const vistos = new Set<string>();
        const descansaron = new Set<string>();
        for (const r of jugadas) {
          const enRonda = new Set<string>();
          for (const p of r.emparejamientos) {
            const clave = [p.blancas, p.negras].sort().join("|");
            expect(vistos.has(clave)).toBe(false);
            vistos.add(clave);
            enRonda.add(p.blancas).add(p.negras);
          }
          // 1.9.1: todos emparejados salvo como mucho uno, y nadie dos veces.
          expect(enRonda.size).toBe(r.emparejamientos.length * 2);
          expect(enRonda.size + (r.descansa ? 1 : 0)).toBe(n);
          expect(r.descansa === null).toBe(n % 2 === 0);
          // C2: nadie descansa dos veces.
          if (r.descansa) {
            expect(descansaron.has(r.descansa)).toBe(false);
            descansaron.add(r.descansa);
          }
        }
      }
    }
  });

  it("es determinista: dos llamadas con la misma entrada, mismo resultado", () => {
    for (const [n, semilla] of [
      [9, 7],
      [12, 3],
      [15, 11],
    ]) {
      const a = simular(n, Math.ceil(n / 2), semilla);
      const b = simular(n, Math.ceil(n / 2), semilla);
      expect(b.salidas).toEqual(a.salidas);
    }
    // Y la misma entrada exacta, dos veces seguidas: la caché de grupo.ts no
    // puede cambiar nada.
    const { jugadas } = simular(10, 4, 5);
    const e = entrada(derivarEstado(jugadas.slice(0, 3), inscritosDe(10), 0.5), 4, 5);
    expect(emparejarHolandes(e)).toEqual(emparejarHolandes(e));
  });

  it("no toca la entrada", () => {
    const { jugadas } = simular(9, 4, 2);
    const e = entrada(derivarEstado(jugadas.slice(0, 3), inscritosDe(9), 0.5), 4, 5);
    const copia = structuredClone(e);
    emparejarHolandes(e);
    expect(e).toEqual(copia);
  });

  it("las mesas salen en el orden de C.04.2 3.6", () => {
    const { jugadas, salidas } = simular(11, 5, 9);
    for (let i = 0; i < salidas.length; i++) {
      const s = exito(salidas[i]);
      const js = derivarEstado(jugadas.slice(0, i), inscritosDe(11), 0.5);
      expect(s.pares).toEqual(ordenDeMesas(s.pares, js));
    }
  });
});

describe("emparejarHolandes: sin emparejamiento legal", () => {
  it("devuelve ok:false en el caso imposible de ChessPairings (5 jugadores, ronda 4)", () => {
    // 2026-08-26: a y b (sin bye) ya jugaron contra c, d y e, que ya
    // descansaron. Descansar solo pueden a o b, y el otro se queda sin rival
    // (C1); ni relajando C3 hay ronda (1.9.3: decide el árbitro).
    const js = [
      jug("a", 1, 2, { rivales: ["c", "d", "e"], colores: ["blancas", "negras", "blancas"] }),
      jug("b", 2, 1.5, { rivales: ["c", "d", "e"], colores: ["negras", "blancas", "negras"] }),
      jug("c", 3, 1.5, { rivales: ["a", "b"], colores: ["negras", "blancas"], haTenidoBye: true }),
      jug("d", 4, 1.5, { rivales: ["a", "b"], colores: ["blancas", "negras"], haTenidoBye: true }),
      jug("e", 5, 1, { rivales: ["a", "b"], colores: ["negras", "blancas"], haTenidoBye: true }),
    ];
    expect(emparejarHolandes(entrada(js, 4, 4))).toEqual({ ok: false, motivo: "sin_emparejamiento" });
  });
});

describe("emparejarHolandes: C3 relajado", () => {
  // Seis jugadores después de cuatro rondas (parejas por ronda):
  //   R1: a-c, b-d, e-f   R2: a-d, b-e, c-f   R3: a-e, b-f, c-d   R4: a-f, b-c, d-e
  // a y b ya jugaron contra c, d, e y f: solo pueden jugar entre ellos, y a los
  // otros cuatro solo les quedan c-e y d-f. Pero a y b llevan
  // negras-negras-blancas-blancas: los dos tienen preferencia ABSOLUTA por
  // negras (dos iguales seguidos, Art. 1.7) y, sin topscorers (no es la última
  // ronda), C3 prohíbe cruzarlos. La única ronda posible rompe un color.
  const N: Color = "negras";
  const B: Color = "blancas";
  const js = () => [
    jug("a", 1, 2, { rivales: ["c", "d", "e", "f"], colores: [N, N, B, B] }),
    jug("b", 2, 2, { rivales: ["d", "e", "f", "c"], colores: [N, N, B, B] }),
    jug("c", 3, 2, { rivales: ["a", "f", "d", "b"], colores: [B, N, B, N] }),
    jug("d", 4, 2, { rivales: ["b", "a", "c", "e"], colores: [B, B, N, B] }),
    jug("e", 5, 2, { rivales: ["f", "b", "a", "d"], colores: [B, B, N, N] }),
    jug("f", 6, 2, { rivales: ["e", "c", "b", "a"], colores: [N, B, N, N] }),
  ];

  it("caso C3 construido a mano: solo cabe romper un color → ok:true con una violación con el nombre de la ficha", () => {
    const s = exito(emparejarHolandes(entrada(js(), 5, 7)));
    expect(s.relajoC3).toBe(true);
    // 5.2.2–5.2.4: las dos absolutas empatan en diferencia e historial, así
    // que a (mejor clasificado) se queda sus negras y b lleva la tercera blanca.
    expect(s.pares).toContainEqual({ blancas: "b", negras: "a" });
    expect(s.violacionesColor).toEqual([{ ficha: "b", color: "blancas", motivo: "tercera_seguida" }]);
    expect(s.pares).toHaveLength(3);
    const otras = s.pares.filter((p) => p.blancas !== "b").map((p) => [p.blancas, p.negras].sort().join("-"));
    expect(otras.sort()).toEqual(["c-e", "d-f"]);
  });

  it("sin choque de colores no relaja ni avisa", () => {
    const sinChoque = js().map((j) => (j.ficha === "b" ? { ...j, colores: [B, B, N, N] } : j));
    const s = exito(emparejarHolandes(entrada(sinChoque, 5, 7)));
    expect(s.relajoC3).toBe(false);
    expect(s.violacionesColor).toEqual([]);
    expect(s.pares).toContainEqual({ blancas: "b", negras: "a" });
  });

  it("siendo topscorers en la última ronda el cruce es legal sin relajar, pero el aviso sale", () => {
    // Art. 1.8 y C3: en la última ronda, con más de la mitad de los puntos
    // posibles, dos absolutas iguales sí pueden cruzarse.
    const topscorers = js().map((j) => (j.ficha === "a" || j.ficha === "b" ? { ...j, puntos: 3 } : j));
    const s = exito(emparejarHolandes(entrada(topscorers, 5, 5)));
    expect(s.relajoC3).toBe(false);
    expect(s.violacionesColor).toEqual([{ ficha: "b", color: "blancas", motivo: "tercera_seguida" }]);
  });

  it("marca también la diferencia mayor que dos", () => {
    // a y b con +2 (absoluta por negras) que solo pueden cruzarse: quien lleva
    // blancas acaba en +3 y con tres blancas seguidas.
    const masDos = js().map((j) => (j.ficha === "a" || j.ficha === "b" ? { ...j, colores: [N, B, B, B] } : j));
    const s = exito(emparejarHolandes(entrada(masDos, 5, 7)));
    expect(s.relajoC3).toBe(true);
    expect(s.violacionesColor).toEqual([
      { ficha: "b", color: "blancas", motivo: "tercera_seguida" },
      { ficha: "b", color: "blancas", motivo: "diferencia_mayor_que_dos" },
    ]);
  });

  it("el mínimo de colores rotos se busca grupo a grupo, no en la ronda entera", () => {
    // Decisión fijada en el spec ("Rondas", precisión del 2026-12-04): con C3
    // relajado, cada grupo minimiza SUS colores rotos antes que nada, de
    // arriba abajo, como el resto del holandés (los grupos de más puntos
    // mandan). Un mínimo de la ronda entera pediría un emparejamiento de coste
    // mínimo global que el procedimiento FIDE no contempla.
    //
    // Este caso (del revisor de la Task 6) enseña la diferencia. Grupo de 3
    // puntos: t1 y t2 sin choque; t3 y t4 con absoluta por blancas y ya
    // jugaron contra t1, t2, l3 y l4. Grupo de 2 puntos: l1 y l2 con absoluta
    // por blancas; l3 y l4 con absoluta por negras.
    //  - Grupo a grupo (lo que sale): arriba, t3-t4 rompería un color, así que
    //    t3 y t4 bajan; abajo solo pueden jugar contra l1 y l2 (blancas contra
    //    blancas) y l3-l4 (negras contra negras): 3 rotos.
    //  - Mínimo de la ronda entera: t1-t2, t3-t4, l1-l3, l2-l4, con 1 roto.
    //
    // Historial coherente (ronda: pareja, blancas primero). Las fichas z* e y*
    // son jugadores ya retirados del torneo: no están en la entrada.
    //   R1: t3-t1, t4-t2   R2: t3-l3, t4-l4   R3: t1-t4, l4-t3   R4: t2-t3, l3-t4
    // y el resto de partidas, contra retirados.
    const W: Color = "blancas";
    const K: Color = "negras";
    const js = [
      jug("t1", 1, 3, { rivales: ["t3", "z1", "t4", "z2"], colores: [K, W, W, K] }),
      jug("t2", 2, 3, { rivales: ["t4", "z3", "z4", "t3"], colores: [K, W, K, W] }),
      jug("t3", 3, 3, { rivales: ["t1", "l3", "l4", "t2"], colores: [W, W, K, K] }),
      jug("t4", 4, 3, { rivales: ["t2", "l4", "t1", "l3"], colores: [W, W, K, K] }),
      jug("l1", 5, 2, { rivales: ["z5", "z6", "z7", "z8"], colores: [W, W, K, K] }),
      jug("l2", 6, 2, { rivales: ["z9", "y1", "y2", "y3"], colores: [W, W, K, K] }),
      jug("l3", 7, 2, { rivales: ["y4", "t3", "y5", "t4"], colores: [K, K, W, W] }),
      jug("l4", 8, 2, { rivales: ["y6", "t4", "t3", "y7"], colores: [K, K, W, W] }),
    ];
    // La ronda de 1 roto existe y es legal (C1): nadie repite rival.
    const rivales = new Map(js.map((j) => [j.ficha, j.rivales]));
    for (const [x, y] of [
      ["t1", "t2"],
      ["t3", "t4"],
      ["l1", "l3"],
      ["l2", "l4"],
    ]) {
      expect(rivales.get(x)).not.toContain(y);
    }

    const s = exito(emparejarHolandes(entrada(js, 5, 7)));
    expect(s.relajoC3).toBe(true);
    expect(texto(s.pares)).toEqual(["t1-t2", "t3-l1", "t4-l2", "l4-l3"]);
    expect(s.descansa).toBeNull();
    expect(s.violacionesColor).toEqual([
      { ficha: "l1", color: "negras", motivo: "tercera_seguida" },
      { ficha: "l2", color: "negras", motivo: "tercera_seguida" },
      { ficha: "l4", color: "blancas", motivo: "tercera_seguida" },
    ]);
  });
});
