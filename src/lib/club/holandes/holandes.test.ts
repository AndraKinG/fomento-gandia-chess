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

describe("caso FIDE: el torneo de «Mastering the Dutch» (versión 2026)", () => {
  // Fuente: Mario Held (IA), "Mastering the Dutch — A tournament example
  // developed with C.04.3 FIDE (Dutch) Swiss Rules, version 2026", ver.
  // 2606191500, revisado por IA Roberto Ricca, publicado por la Comisión
  // Técnica de la FIDE (TEC):
  // https://tec.fide.com/wp-content/uploads/2026/07/Mastering_the_Dutch_2026.pdf
  //
  // 15 jugadores (aquí "p1".."p15" = su TPN), 9 rondas, color inicial
  // BLANCAS (sorteado en el documento). Las parejas y los resultados son los
  // de sus tablas "Board / Players / Result", blancas primero y en orden de
  // mesa. El torneo trae lo que nuestra app aún no produce, y el estado se
  // monta a mano con las reglas que el propio documento aplica:
  //  - HPB (descanso de medio punto pedido): no se empareja esa ronda, suma
  //    0,5, no es color y es flotación hacia abajo ("HPB↓" en su tabla, 1.4.3).
  //  - Incomparecencia ("0F-1F"): no es color ni rival (se puede repetir); el
  //    que gana suma 1, flota hacia abajo (1.4.3) y ya no puede recibir el
  //    descanso (C2); el que pierde no flota.
  //  - PAB: 1 punto, flotación hacia abajo y C2.
  type Partida = [blancas: number, negras: number, resultado: "1" | "0.5" | "0" | "1F" | "0F"];
  type RondaHeld = { partidas: Partida[]; pab: number | null; hpb: number[] };
  const RONDAS: RondaHeld[] = [
    // R1
    { partidas: [[1, 8, "1"], [9, 2, "0.5"], [3, 10, "1"], [11, 4, "0"], [5, 12, "0.5"], [13, 6, "1"], [7, 14, "0"]], pab: 15, hpb: [] },
    // R2
    { partidas: [[14, 1, "0"], [15, 3, "0"], [4, 13, "1"], [2, 5, "1"], [12, 9, "0.5"], [10, 7, "0"], [8, 11, "1"]], pab: null, hpb: [6] },
    // R3: el 13 no se presenta.
    { partidas: [[1, 4, "0.5"], [3, 2, "0.5"], [13, 8, "0F"], [9, 14, "1"], [12, 15, "1"], [6, 5, "0.5"], [11, 10, "1"]], pab: null, hpb: [7] },
    // R4: el 4 no se presenta.
    { partidas: [[4, 3, "0F"], [2, 1, "0"], [8, 9, "0"], [7, 12, "1"], [5, 13, "1"], [14, 6, "0"], [15, 11, "0"]], pab: 10, hpb: [] },
    // R5
    { partidas: [[1, 3, "0.5"], [9, 7, "0"], [4, 5, "1"], [12, 2, "0.5"], [6, 8, "0"], [13, 11, "1"], [10, 15, "1"]], pab: 14, hpb: [] },
    // R6: el 5 no se presenta.
    { partidas: [[7, 1, "0"], [3, 4, "1"], [8, 12, "1"], [11, 9, "0.5"], [2, 10, "1"], [5, 14, "0F"], [15, 6, "0"]], pab: 13, hpb: [] },
    // R7
    { partidas: [[3, 8, "1"], [1, 9, "0.5"], [4, 2, "1"], [6, 7, "0"], [13, 14, "1"], [12, 11, "1"], [5, 10, "0"]], pab: null, hpb: [15] },
    // R8
    { partidas: [[7, 3, "0.5"], [1, 13, "1"], [9, 4, "0"], [2, 8, "1"], [10, 12, "1"], [11, 6, "1"], [14, 15, "0"]], pab: 5, hpb: [] },
    // R9 (su resultado no hace falta: es la última).
    { partidas: [[10, 1, "0"], [9, 3, "0.5"], [4, 7, "1"], [13, 2, "0F"], [8, 15, "1"], [5, 11, "1"], [12, 14, "0"]], pab: 6, hpb: [] },
  ];
  const f = (tpn: number) => `p${tpn}`;

  /** Estado al empezar la ronda `ronda` (desde 1), sin los que tienen HPB en ella. */
  function estadoHeld(ronda: number): JugadorHolandes[] {
    const js = new Map(
      Array.from({ length: 15 }, (_, i) => [f(i + 1), jug(f(i + 1), i + 1, 0, { flotantes: Array(ronda - 1).fill(null) })])
    );
    for (let r = 0; r < ronda - 1; r++) {
      const { partidas, pab, hpb } = RONDAS[r];
      const antes = new Map([...js].map(([k, j]) => [k, j.puntos]));
      for (const [tb, tn, res] of partidas) {
        const b = js.get(f(tb))!;
        const n = js.get(f(tn))!;
        if (res === "1F" || res === "0F") {
          const gana = res === "1F" ? b : n;
          gana.puntos += 1;
          gana.haTenidoBye = true;
          gana.flotantes[r] = "abajo";
          continue;
        }
        const pb = res === "1" ? 1 : res === "0.5" ? 0.5 : 0;
        b.puntos += pb;
        n.puntos += 1 - pb;
        b.rivales.push(n.ficha);
        n.rivales.push(b.ficha);
        b.colores.push("blancas");
        n.colores.push("negras");
        const ab = antes.get(b.ficha)!;
        const an = antes.get(n.ficha)!;
        if (ab !== an) {
          b.flotantes[r] = ab > an ? "abajo" : "arriba";
          n.flotantes[r] = ab > an ? "arriba" : "abajo";
        }
      }
      if (pab !== null) {
        const j = js.get(f(pab))!;
        j.puntos += 1;
        j.haTenidoBye = true;
        j.flotantes[r] = "abajo";
      }
      for (const t of hpb) {
        const j = js.get(f(t))!;
        j.puntos += 0.5;
        j.flotantes[r] = "abajo";
      }
    }
    const fuera = new Set(RONDAS[ronda - 1].hpb.map(f));
    return [...js.values()].filter((j) => !fuera.has(j.ficha));
  }

  it("el estado montado cuadra con los puntos que publica el documento antes de la ronda 9", () => {
    // Su tabla de la ronda 9: 10 (4.0) - 1 (6.5), 9 (4.0) - 3 (6.5), 4 (5.5) - 7 (5.0),
    // 13 (4.0) - 2 (4.5), 8 (4.0) - 15 (2.5), 5 (3.0) - 11 (3.5), 12 (3.5) - 14 (3.0), 6 (3.0) - PAB.
    const puntos = Object.fromEntries(estadoHeld(9).map((j) => [j.ficha, j.puntos]));
    expect(puntos).toEqual({
      p1: 6.5, p2: 4.5, p3: 6.5, p4: 5.5, p5: 3, p6: 3, p7: 5, p8: 4,
      p9: 4, p10: 4, p11: 3.5, p12: 3.5, p13: 4, p14: 3, p15: 2.5,
    });
  });

  for (let ronda = 1; ronda <= RONDAS.length; ronda++) {
    it(`ronda ${ronda}: las mismas parejas, colores, mesas y PAB que el documento`, () => {
      const e: EntradaHolandes = {
        jugadores: estadoHeld(ronda),
        ronda,
        rondasTotales: 9,
        colorInicial: "blancas",
        puntosBye: 1,
      };
      const s = exito(emparejarHolandes(e));
      const { partidas, pab } = RONDAS[ronda - 1];
      expect(texto(s.pares)).toEqual(partidas.map(([b, n]) => `${f(b)}-${f(n)}`));
      expect(s.descansa).toBe(pab === null ? null : f(pab));
    });
  }
});

describe("discrepancias con @echecs/swiss, resueltas con el reglamento (diferencial.test.ts)", () => {
  it("C5 manda en todos los grupos: el descanso va al de menos puntos que pueda (Art. 2.3.1)", () => {
    // Caso mínimo del diferencial (N=5, semilla 5001, ronda 2). Tras la R1
    // (j1-j3 tablas, j4 gana a j2, j5 descansa con 1 punto): j4 y j5 con 1,
    // j1 y j3 con 0,5 (ya jugaron entre ellos) y j2 con 0. El de menos puntos
    // que puede descansar es j2, y el resto se puede emparejar (j1-j4/j3-j5 o
    // j1-j5/j3-j4). Antes el motor aplicaba C5 solo en el último grupo:
    // emparejaba j4-j5 arriba, j1 y j3 bajaban al final y descansaba j3 con
    // 0,5 (lo del reglamento anterior). Con C5 + C4 como lo aplica la FIDE
    // ("Mastering the Dutch" 2026, rondas 8 y 9, fijadas más arriba) el grupo
    // de 1 punto baja entero para que el descanso pueda ser de j2.
    const r1: RondaJugada = {
      numero: 1,
      descansa: "j5",
      emparejamientos: [
        { blancas: "j1", negras: "j3", resultado: "0.5" },
        { blancas: "j4", negras: "j2", resultado: "1" },
      ],
    };
    const e: EntradaHolandes = {
      jugadores: derivarEstado([r1], inscritosDe(5), 1),
      ronda: 2,
      rondasTotales: 3,
      colorInicial: "blancas",
      puntosBye: 1,
    };
    const s = exito(emparejarHolandes(e));
    expect(s.descansa).toBe("j2");
    // Mesas (C.04.2 3.6): j4 y j5 tienen 1 punto; j4, menor TPN, va primero.
    expect(texto(s.pares)).toEqual(["j3-j4", "j5-j1"]);
  });

  it("con C3 relajado, romper menos colores manda sobre el tope del descanso (decisión del propietario)", () => {
    // 7 jugadores, ronda 6 de 9 (sin topscorers). Todos con preferencia
    // absoluta salvo e:
    //  - f y g (3 puntos, piden blancas) ya jugaron contra todos menos entre
    //    ellos: f-g es obligatoria y rompe un color. Sin relajar C3 no hay ronda.
    //  - a y b (2 puntos, piden blancas): a ya jugó contra c y d; b no.
    //  - c (1, pide negras), d (1, pide blancas), e (0, pide negras, fuerte).
    // El tope del descanso (C5 con C4, `puntosDelDescanso`) sería 0: descansa
    // e solo si a-b juega, y a-b rompe OTRO color (2 rotos). Sin tope: a y b
    // bajan, b-c, a-e y descansa d (1 punto): 1 roto. Con C3 relajado manda
    // el mínimo de colores rotos, así que la pasada relajada no usa el tope.
    const W: Color = "blancas";
    const K: Color = "negras";
    const pideBlancas: Color[] = [W, K, W, K, K];
    const pideNegras: Color[] = [K, W, K, W, W];
    const js = [
      jug("f", 1, 3, { rivales: ["a", "b", "c", "d", "e"], colores: pideBlancas }),
      jug("g", 2, 3, { rivales: ["a", "b", "c", "d", "e"], colores: pideBlancas }),
      jug("a", 3, 2, { rivales: ["f", "g", "c", "d", "z1"], colores: pideBlancas }),
      jug("b", 4, 2, { rivales: ["f", "g", "z2", "z3", "z4"], colores: pideBlancas }),
      jug("c", 5, 1, { rivales: ["f", "g", "a", "z5", "z6"], colores: pideNegras }),
      jug("d", 6, 1, { rivales: ["f", "g", "a", "z7", "z8"], colores: pideBlancas }),
      jug("e", 7, 0, { rivales: ["f", "g", "z9", "z10", "z11"], colores: [W, K, W, K, W] }),
    ];
    const s = exito(emparejarHolandes(entrada(js, 6, 9)));
    expect(s.relajoC3).toBe(true);
    expect(s.descansa).toBe("d");
    expect(texto(s.pares)).toEqual(["f-g", "b-c", "a-e"]);
    expect(s.violacionesColor).toEqual([
      { ficha: "g", color: "negras", motivo: "tercera_seguida" },
    ]);
  });

  it("C14 cuenta solo a los RESIDENTES que vuelven a bajar, no a los MDP del Limbo (Art. 2.4.9)", () => {
    // Caso mínimo del diferencial (N=10, semilla 5708, ronda 5 de 5). Antes de
    // la R5: j1, j2 y j7 con 3 puntos (ya jugaron los tres entre sí), j8 con
    // 2,5, j10 con 2. j1 y j2 bajaron en la R4; j7 subió. Los tres bajan al
    // grupo de j8, que solo puede jugar contra j2 o j7, y los otros dos bajan
    // otra vez (Limbo).
    //  - 2026, Art. 2.4.9 [C14]: "Minimise the number of RESIDENT downfloaters
    //    who received a downfloat the previous round". j1, j2 y j7 son MDP: C14
    //    vale 0 en los dos candidatos. Decide C18 ("score differences of MDPs
    //    who received a downfloat the previous round"): con j7-j8, el MDP que
    //    juega hacia abajo no bajó en la R4 (0); con j2-j8, sí (0,5). Sale j7-j8.
    //  - @echecs/swiss saca j2-j8: cuenta también a los MDP que vuelven a bajar
    //    (con j7-j8 bajan j1 y j2, que ya bajaron; con j2-j8, solo j1), como el
    //    C.14 de 2017 ("players who receive the same downfloat"). Contándolos
    //    así, el diferencial pasa de 92 a 1 discrepancia en 300 torneos.
    // Por qué el texto de 2026 está bien leído así: 1.3.2 llama "resident
    // players" a los del propio grupo de puntuación, y 2.4.9 [C14] y 2.4.11
    // [C16] hablan de "resident downfloaters". Los MDP que vuelven a bajar no
    // se quedan sin criterio: los cubren C18 y C20, que miden las diferencias
    // de puntos de los MDP que ya bajaron. El reparto es deliberado. En la
    // ronda 7 de "Mastering the Dutch" (Held, 2026) se dice de pasada que el
    // candidato (3-8, 1↓) "violates [C14]", con #1 un MDP; no decide nada,
    // porque ese candidato era el único legal, y el resumen de C14 del mismo
    // documento dice "residents".
    const historia: RondaJugada[] = [
      ["j1-j6 1", "j7-j2 0", "j3-j8 0.5", "j9-j4 0", "j5-j10 0.5"],
      ["j2-j1 0", "j4-j3 0", "j8-j5 1", "j10-j7 0", "j6-j9 0"],
      ["j1-j8 1", "j3-j2 0", "j7-j4 1", "j9-j10 0.5", "j5-j6 1"],
      ["j7-j1 1", "j2-j5 1", "j8-j9 1", "j10-j3 1", "j4-j6 0"],
    ].map((partidas, i) => ({
      numero: i + 1,
      descansa: null,
      emparejamientos: partidas.map((t) => {
        const [par, resultado] = t.split(" ");
        const [blancas, negras] = par.split("-");
        return { blancas, negras, resultado: resultado as "1" | "0.5" | "0" };
      }),
    }));
    const e: EntradaHolandes = {
      jugadores: derivarEstado(historia, inscritosDe(10), 1),
      ronda: 5,
      rondasTotales: 5,
      colorInicial: "blancas",
      puntosBye: 1,
    };
    const s = exito(emparejarHolandes(e));
    // j7 (absoluta por negras) lleva negras; j1 cae a j10 y j2 a j9.
    expect(texto(s.pares)).toEqual(["j8-j7", "j1-j10", "j9-j2", "j6-j3", "j5-j4"]);
  });

  it("cada grupo se decide con SUS parejas: C20 no mira lo que pasará en el grupo siguiente (Art. 3, 2.4.3, 2.4.15)", () => {
    // Caso del diferencial (N=16, semilla 5093, ronda 7 de 8), el único que
    // no explica C14/C16. Estado al empezar la R7 (flotantes por ronda:
    // v = abajo, ^ = arriba, . = nada; colores W = blancas, B = negras).
    // Grupo de 3 puntos: MDP j4, j12 y j14 (3,5); residentes j5, j6 y j11.
    // Para completar la ronda tienen que bajar dos (j2 y j7 solo pueden jugar
    // con j3 entre los de abajo). j12 bajó en la R6 y en la R5; j14, solo en la R6.
    //  - Nosotros: j4-j11, j14-j5; bajan j12 y j6 (y luego j2-j12, j6-j7).
    //  - @echecs/swiss: j11-j4, j12-j5; bajan j14 y j6 (y luego j14-j2).
    // En el grupo de 3 puntos los dos candidatos empatan de C5 a C19 y C20
    // ("score differences of MDPs who received a downfloat two rounds
    // before") los separa: el nuestro no empareja aquí a ningún MDP que bajara
    // en la R5 ([]); el suyo empareja a j12 con 0,5 de diferencia ([0,5]). Lo
    // que pase después con j12 (j2-j12, a 1 punto) se cuenta en el grupo de
    // 2,5, que se empareja DESPUÉS (Art. 3: grupo a grupo, de arriba abajo), y
    // el único criterio que mira el grupo siguiente es C8 (2.4.3), que llega
    // solo hasta C7. Ellos (como bbpPairings) pesan la ronda entera de golpe y
    // ahorran ese punto de C20 más abajo.
    const W: Color = "blancas";
    const K: Color = "negras";
    const estado: [string, number, string, string, string][] = [
      ["j1", 4.5, "WBBWBW", "..^.v.", "j9,j12,j3,j8,j13,j4"],
      ["j13", 4, "BWWBWB", "...v^^", "j5,j10,j12,j4,j1,j14"],
      ["j16", 4, "WBWWBB", ".v...^", "j8,j2,j4,j10,j5,j12"],
      ["j4", 3.5, "BWBWBB", "...^..", "j12,j6,j16,j13,j14,j1"],
      ["j8", 3.5, "BWBBWW", ".^....", "j16,j14,j5,j1,j11,j3"],
      ["j12", 3.5, "WWBWBW", "....vv", "j4,j1,j13,j14,j3,j16"],
      ["j14", 3.5, "WBWBWW", ".v...v", "j6,j8,j11,j12,j4,j13"],
      ["j5", 3, "WBWBWB", "......", "j13,j9,j8,j2,j16,j7"],
      ["j6", 3, "BBWWBB", "...^^.", "j14,j4,j9,j3,j15,j11"],
      ["j11", 3, "BWBWBW", "......", "j3,j7,j14,j15,j8,j6"],
      ["j2", 2.5, "BWBWBW", ".^..v^", "j10,j16,j7,j5,j9,j15"],
      ["j3", 2.5, "WBWBWB", "..vv^.", "j11,j15,j1,j6,j12,j8"],
      ["j7", 2, "WBWBWW", "...vv.", "j15,j11,j2,j9,j10,j5"],
      ["j9", 2, "BWBWWB", "...^^^", "j1,j5,j6,j7,j2,j10"],
      ["j15", 2, "BWBBWB", "..^.vv", "j7,j3,j10,j11,j6,j2"],
      ["j10", 1.5, "WBWBBW", "..v.^v", "j2,j13,j15,j16,j7,j9"],
    ];
    const js = estado.map(([ficha, puntos, col, flot, riv]) =>
      jug(ficha, Number(ficha.slice(1)), puntos, {
        colores: [...col].map((c) => (c === "W" ? W : K)),
        flotantes: [...flot].map((f) => (f === "v" ? "abajo" : f === "^" ? "arriba" : null)),
        rivales: riv.split(","),
      })
    );
    const s = exito(emparejarHolandes(entrada(js, 7, 8)));
    const conjunto = s.pares.map((p) => [p.blancas, p.negras].sort().join("|")).sort();
    expect(conjunto).toContain("j11|j4");
    expect(conjunto).toContain("j14|j5");
    expect(conjunto).toContain("j12|j2");
    expect(conjunto).not.toContain("j12|j5");
  });

  it("5.2.3 compara los colores alineados por el final, sin las rondas no jugadas (C.04.2 3.4)", () => {
    // Caso mínimo del diferencial (N=7, semilla 5219, ronda 4). j4: negras,
    // blancas y descanso; j7: descanso, negras y blancas. Los dos piden negras
    // (suave) y j7 es el mejor clasificado. C.04.2 3.4 manda llevar las rondas
    // no jugadas al principio: las dos historias quedan N B, iguales, y 5.2.4
    // da su color al mejor clasificado: j7 negras. @echecs/swiss compara ronda
    // a ronda (R2: j4 blancas, j7 negras) y daría negras a j4. El ejemplo de la
    // FIDE hace lo mismo que aquí ("Mastering the Dutch" 2026, ronda 7, pareja
    // 3-8: "we skipped the unplayed rounds ... by moving them at the beginning").
    const W: Color = "blancas";
    const K: Color = "negras";
    const j4 = jug("j4", 4, 1.5, { rivales: ["x1", "x2"], colores: [K, W], haTenidoBye: true });
    const j7 = jug("j7", 7, 2, { rivales: ["x3", "x4"], colores: [K, W], haTenidoBye: true });
    const s = exito(emparejarHolandes(entrada([j4, j7], 4, 4)));
    expect(texto(s.pares)).toEqual(["j4-j7"]);
  });
});
