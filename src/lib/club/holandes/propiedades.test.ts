import { describe, expect, it } from "vitest";
import { emparejarHolandes } from "./index";
import { simularTorneo } from "./simular";
import type { EntradaHolandes, SalidaHolandes } from "./tipos";

/**
 * Propiedades del holandés sobre 300 torneos simulados con semillas fijas, de 4
 * a 30 jugadores, con `rondas = ceil(N/2)` (el tope del spec) y resultados al
 * azar. `simularTorneo` comprueba en cada ronda: sin revancha (C1), nadie con
 * dos descansos (C2), todos emparejados salvo como mucho uno (1.9.1), nunca
 * `ok: false` (Dirac: con R ≤ ceil(N/2) siempre hay ronda sin repetir) y
 * colores rotos solo con C3 relajado o con un topscorer en la pareja (1.8).
 *
 * `aproximado` (el presupuesto de trabajo de grupo.ts agotado) no es un fallo:
 * la ronda cumple C1–C4. Se cuenta y se enseña en la salida de la prueba.
 */

const TORNEOS = 300;
/**
 * El tope de 10 s del plan, por prueba. Aquí tardan ~3 y ~1,5 s (dentro de
 * `npm test`, con los demás ficheros a la vez, algo más). Si un día se pasan,
 * se baja el coste de la prueba; los presupuestos del motor no se tocan.
 */
const LIMITE_MS = 10_000;
/** Los grandes (17..30) cuestan 10–60 veces más que los pequeños: 3 de cada. */
const GRANDES = 14 * 3;

/**
 * Torneo i, con semilla fija. Para caber en < 10 s dentro de `npm test`
 * (repartidos por igual, los 300 tardaban 9–15 s), los tamaños no salen por
 * igual: 3 torneos de cada N entre 17 y 30 y los otros 258 repartidos entre 4
 * y 16 (unos 20 de cada). Todos los tamaños de 4 a 30 salen. El diferencial
 * (fuera de `npm test`) repasa estas mismas propiedades en 1000 torneos más,
 * con los tamaños repartidos por igual.
 */
function torneo(i: number) {
  const jugadores = i < GRANDES ? 17 + (i % 14) : 4 + ((i - GRANDES) % 13);
  return {
    jugadores,
    rondas: Math.ceil(jugadores / 2),
    semilla: 1000 + i,
    // La mitad con el descanso a medio punto (regla del club) y la otra a uno.
    puntosBye: i % 2 === 0 ? 0.5 : 1,
  };
}

describe("holandés: propiedades sobre 300 torneos simulados", () => {
  it("C1, C2, 1.9.1, nunca ok:false y C3 solo relajado o con topscorer", () => {
    const inicio = performance.now();
    const fallos: string[] = [];
    let rondas = 0;
    let aproximadas = 0;
    let relajadas = 0;
    let coloresRotos = 0;
    const torneosAproximados = new Set<number>();
    for (let i = 0; i < TORNEOS; i++) {
      const opciones = torneo(i);
      const contar = (e: EntradaHolandes): SalidaHolandes => {
        const s = emparejarHolandes(e);
        rondas++;
        if (s.ok && s.aproximado) {
          aproximadas++;
          torneosAproximados.add(i);
        }
        if (s.ok && s.relajoC3) relajadas++;
        if (s.ok) coloresRotos += s.violacionesColor.length;
        return s;
      };
      const r = simularTorneo(opciones, contar);
      fallos.push(...r.fallos);
      if (r.rondas.length !== opciones.rondas && r.fallos.length === 0) {
        fallos.push(`N=${opciones.jugadores} semilla=${opciones.semilla}: se paró sin decir por qué`);
      }
    }
    const segundos = ((performance.now() - inicio) / 1000).toFixed(1);
    console.info(
      `[holandés] ${TORNEOS} torneos, ${rondas} rondas en ${segundos} s; ` +
        `aproximado: ${aproximadas} rondas en ${torneosAproximados.size} torneos; C3 relajado: ${relajadas} rondas; ` +
        `colores rotos (C3 relajado o topscorers): ${coloresRotos}`
    );
    expect(fallos).toEqual([]);
  }, LIMITE_MS);

  it("es determinista: la misma entrada, emparejada otra vez, sale igual", () => {
    // Cada ronda se empareja tres veces: con la entrada, con una copia (otros
    // objetos, sin la caché de grupo.ts) y otra vez con la misma entrada.
    // Uno de cada diez torneos, para no triplicar el tiempo: i = 0, 10, 20, 30 y 40
    // son grandes (N = 17, 27, 23, 19 y 29) y el resto, pequeños de 4 a 16.
    const distintas: string[] = [];
    for (let i = 0; i < TORNEOS; i += 10) {
      const opciones = torneo(i);
      simularTorneo(opciones, (e) => {
        const a = emparejarHolandes(e);
        const b = emparejarHolandes(structuredClone(e));
        const c = emparejarHolandes(e);
        if (JSON.stringify(b) !== JSON.stringify(a) || JSON.stringify(c) !== JSON.stringify(a)) {
          distintas.push(`N=${opciones.jugadores} semilla=${opciones.semilla} ronda ${e.ronda}`);
        }
        return a;
      });
    }
    expect(distintas).toEqual([]);
  }, LIMITE_MS);
});

describe("simularTorneo: los fallos se ven", () => {
  // Que las propiedades de arriba no pasen por no mirar: motores rotos a
  // propósito y lo que tiene que apuntar el simulador.
  const ok = (pares: { blancas: string; negras: string }[], descansa: string | null): SalidaHolandes => ({
    ok: true,
    pares,
    descansa,
    violacionesColor: [],
    relajoC3: false,
    aproximado: false,
  });

  it("revancha, segundo descanso y colores rotos sin motivo", () => {
    // Siempre j1-j2 y j3-j4 con las mismas blancas, y descansa j5.
    const siempreIgual = () => ok([{ blancas: "j1", negras: "j2" }, { blancas: "j3", negras: "j4" }], "j5");
    const { fallos } = simularTorneo({ jugadores: 5, rondas: 3, semilla: 1, puntosBye: 1 }, siempreIgual);
    expect(fallos.some((f) => f.includes("ronda 2: revancha j1-j2"))).toBe(true);
    expect(fallos.some((f) => f.includes("ronda 2: segundo descanso para j5"))).toBe(true);
    expect(fallos.some((f) => f.includes("ronda 3: j1 con blancas: tercera_seguida"))).toBe(true);
    expect(fallos.some((f) => f.includes("violacionesColor no cuadra"))).toBe(true);
  });

  it("alguien sin pareja ni descanso, ok:false y excepciones", () => {
    const corto = simularTorneo({ jugadores: 4, rondas: 1, semilla: 1, puntosBye: 1 }, () =>
      ok([{ blancas: "j1", negras: "j2" }], null)
    );
    expect(corto.fallos).toEqual(["N=4 semilla=1 ronda 1: sin pareja ni descanso: j3, j4"]);

    const imposible = simularTorneo({ jugadores: 4, rondas: 2, semilla: 1, puntosBye: 1 }, () => ({
      ok: false,
      motivo: "sin_emparejamiento",
    }));
    expect(imposible).toEqual({ rondas: [], fallos: ["N=4 semilla=1 ronda 1: ok:false (sin_emparejamiento)"] });

    const lanza = simularTorneo({ jugadores: 4, rondas: 2, semilla: 1, puntosBye: 1 }, () => {
      throw new Error("invariante roto");
    });
    expect(lanza.fallos).toEqual(["N=4 semilla=1 ronda 1: lanza invariante roto"]);
  });
});
