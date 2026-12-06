import { describe, expect, it } from "vitest";
import type { RondaJugada } from "./clasificacion";
import {
  avisoDeSuizo,
  balanceColor,
  calendarioLiguilla,
  colorearEnfrentamiento,
  repiteEnfrentamiento,
  rondaLiguillaPorCalendario,
  rondasMaximasSuizo,
  siguienteRondaLiguilla,
  type EstadoJugador,
  type Ronda,
} from "./emparejar";

const jugador = (
  ficha: string,
  extra: Partial<EstadoJugador> = {}
): EstadoJugador => ({
  ficha,
  elo: 1800,
  colores: [],
  ...extra,
});

describe("calendarioLiguilla", () => {
  it("con 4 jugadores salen 3 rondas de 2 partidas", () => {
    const rondas = calendarioLiguilla(["a", "b", "c", "d"]);
    expect(rondas).toHaveLength(3);
    for (const r of rondas) {
      expect(r.emparejamientos).toHaveLength(2);
      expect(r.descansa).toBeNull();
    }
  });

  it("todos juegan contra todos exactamente una vez", () => {
    const fichas = ["a", "b", "c", "d", "e", "f"];
    const rondas = calendarioLiguilla(fichas);
    const cruces = new Set<string>();
    for (const r of rondas) {
      for (const e of r.emparejamientos) {
        cruces.add([e.blancas, e.negras].sort().join("-"));
      }
    }
    // Combinaciones de 6 tomadas de 2 = 15.
    expect(cruces.size).toBe(15);
    expect(rondas).toHaveLength(5);
  });

  it("nadie se enfrenta a sí mismo", () => {
    for (const r of calendarioLiguilla(["a", "b", "c", "d", "e"])) {
      for (const e of r.emparejamientos) expect(e.blancas).not.toBe(e.negras);
    }
  });

  it("con impares, cada ronda descansa uno distinto y nadie juega dos veces", () => {
    const rondas = calendarioLiguilla(["a", "b", "c", "d", "e"]);
    expect(rondas).toHaveLength(5);
    const descansos = rondas.map((r) => r.descansa);
    expect(new Set(descansos).size).toBe(5); // los 5, uno por ronda
    for (const r of rondas) {
      const enJuego = r.emparejamientos.flatMap((e) => [e.blancas, e.negras]);
      expect(new Set(enJuego).size).toBe(enJuego.length);
      expect(enJuego).not.toContain(r.descansa);
    }
  });

  it("reparte los colores: nadie lleva blancas en todas las rondas", () => {
    const rondas = calendarioLiguilla(["a", "b", "c", "d"]);
    for (const ficha of ["a", "b", "c", "d"]) {
      const blancas = rondas.filter((r) =>
        r.emparejamientos.some((e) => e.blancas === ficha)
      ).length;
      expect(blancas).toBeGreaterThan(0);
      expect(blancas).toBeLessThan(rondas.length);
    }
  });

  it("con menos de dos jugadores no hay torneo", () => {
    expect(calendarioLiguilla([])).toEqual([]);
    expect(calendarioLiguilla(["a"])).toEqual([]);
  });

  // Blindaje del bug que tuvo la primera versión: alternando los colores por
  // paridad de ronda, el método del círculo deja a un jugador SIEMPRE en el mismo
  // lado y en una liguilla de 4 alguien no llevaba blancas ni una vez.
  it.each([4, 5, 6, 7, 8, 10, 12])(
    "con %i jugadores, el reparto de colores es justo para todos",
    (cuantos) => {
      const fichas = Array.from({ length: cuantos }, (_, i) => `j${i}`);
      const rondas = calendarioLiguilla(fichas);

      const blancas = new Map(fichas.map((f) => [f, 0]));
      const total = new Map(fichas.map((f) => [f, 0]));
      for (const r of rondas) {
        for (const e of r.emparejamientos) {
          blancas.set(e.blancas, blancas.get(e.blancas)! + 1);
          total.set(e.blancas, total.get(e.blancas)! + 1);
          total.set(e.negras, total.get(e.negras)! + 1);
        }
      }

      for (const f of fichas) {
        const conBlancas = blancas.get(f)!;
        const partidas = total.get(f)!;
        expect(partidas).toBe(cuantos - 1); // juega contra todos
        expect(conBlancas).toBeGreaterThan(0); // nadie se queda sin blancas

        // Se exige el reparto ÓPTIMO, no solo uno aceptable:
        //  - jugadores impares → cada uno juega un número par de partidas, así
        //    que el reparto puede ser exacto y el desequilibrio debe ser 0.
        //  - jugadores pares → número impar de partidas, el ±1 es inevitable.
        const maximo = cuantos % 2 === 1 ? 0 : 1;
        expect(Math.abs(conBlancas - (partidas - conBlancas))).toBe(maximo);
      }
    }
  );
});

describe("balanceColor", () => {
  it.each([
    [[], 0],
    [["blancas"], 1],
    [["blancas", "negras"], 0],
    [["blancas", "blancas", "negras"], 1],
    [["negras", "negras"], -2],
  ] as const)("balance de %j es %i", (colores, esperado) => {
    expect(balanceColor([...colores])).toBe(esperado);
  });
});

describe("colorearEnfrentamiento", () => {
  it("lleva blancas quien menos ha llevado", () => {
    const a = jugador("a", { colores: ["blancas", "blancas"] });
    const b = jugador("b", { colores: ["negras", "negras"] });
    expect(colorearEnfrentamiento(a, b)).toEqual({ blancas: "b", negras: "a" });
  });

  it("con el mismo balance, blancas para quien no las llevó la última vez", () => {
    const a = jugador("a", { colores: ["blancas", "negras"] }); // última: negras
    const b = jugador("b", { colores: ["negras", "blancas"] }); // última: blancas
    expect(colorearEnfrentamiento(a, b)).toEqual({ blancas: "a", negras: "b" });
  });

  it("en la primera ronda decide el ELO, y es determinista", () => {
    const fuerte = jugador("fuerte", { elo: 2000 });
    const flojo = jugador("flojo", { elo: 1600 });
    expect(colorearEnfrentamiento(fuerte, flojo)).toEqual({
      blancas: "fuerte",
      negras: "flojo",
    });
    // El orden de los argumentos no cambia el resultado.
    expect(colorearEnfrentamiento(flojo, fuerte)).toEqual({
      blancas: "fuerte",
      negras: "flojo",
    });
  });
});

// ---------------------------------------------------------------------------
// Utilidades de las pruebas de la liguilla
// ---------------------------------------------------------------------------

const clave = (a: string, b: string) => (a < b ? `${a}-${b}` : `${b}-${a}`);

/** Una ronda del calendario, como si ya estuviera jugada. */
const jugada = (r: Ronda): RondaJugada => ({
  numero: r.numero,
  descansa: r.descansa,
  emparejamientos: r.emparejamientos.map((e) => ({ ...e, resultado: "1" as const })),
});

/** Generador pseudoaleatorio con semilla (mulberry32): las pruebas son deterministas. */
function semilla(seed: number) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let x = Math.imul(t ^ (t >>> 15), 1 | t);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

function barajar<T>(lista: T[], azar: () => number): T[] {
  const r = [...lista];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(azar() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}

const fichasDe = (n: number) => Array.from({ length: n }, (_, i) => `j${i + 1}`);

/** Cuántas rondas tiene una liguilla de n. */
const largo = (n: number) => (n % 2 === 0 ? n - 1 : n);

/**
 * Prueba independiente (no usa el código de producción): ¿se pueden completar las
 * rondas que faltan sin repetir pareja y, con impares, con un descanso por cabeza?
 */
function existeFinal(
  fichas: string[],
  rondas: RondaJugada[],
  porJugar = largo(fichas.length) - rondas.length
): boolean {
  const jugados = new Set<string>();
  const descansaron = new Set<string>();
  for (const r of rondas) {
    if (r.descansa) descansaron.add(r.descansa);
    for (const e of r.emparejamientos) jugados.add(clave(e.blancas, e.negras));
  }
  const impar = fichas.length % 2 === 1;

  function ronda(quedan: number): boolean {
    if (quedan === 0) return true;
    const descansan = impar ? fichas.filter((f) => !descansaron.has(f)) : [null];
    for (const d of descansan) {
      if (d) descansaron.add(d);
      const ok = emparejar(
        fichas.filter((f) => f !== d),
        quedan
      );
      if (d) descansaron.delete(d);
      if (ok) return true;
    }
    return false;
  }
  function emparejar(libres: string[], quedan: number): boolean {
    if (libres.length === 0) return ronda(quedan - 1);
    const [a, ...resto] = libres;
    for (let i = 0; i < resto.length; i++) {
      const k = clave(a, resto[i]);
      if (jugados.has(k)) continue;
      jugados.add(k);
      const ok = emparejar(
        resto.filter((_, j) => j !== i),
        quedan
      );
      jugados.delete(k);
      if (ok) return true;
    }
    return false;
  }
  return ronda(porJugar);
}

/**
 * Recorre la liguilla ronda a ronda con `siguienteRondaLiguilla` hasta el final y
 * comprueba que nunca repite, que no hay segundo descanso y que acaba completa.
 */
function recorrerHastaElFinal(fichas: string[], inicio: RondaJugada[]) {
  const rondas = [...inicio];
  const total = largo(fichas.length);
  const jugados = new Set<string>();
  const descansos: string[] = [];
  const registrar = (r: RondaJugada) => {
    if (r.descansa) descansos.push(r.descansa);
    for (const e of r.emparejamientos) {
      const k = clave(e.blancas, e.negras);
      expect(jugados.has(k), `repite ${k}`).toBe(false);
      jugados.add(k);
    }
  };
  rondas.forEach(registrar);

  while (rondas.length < total) {
    const r = siguienteRondaLiguilla(fichas, rondas);
    expect(r, `null en la ronda ${rondas.length + 1}`).not.toBeNull();
    // Cada jugador sale una sola vez: o juega, o descansa.
    const enRonda = r!.emparejamientos.flatMap((e) => [e.blancas, e.negras]);
    if (r!.descansa) enRonda.push(r!.descansa);
    expect([...enRonda].sort()).toEqual([...fichas].sort());
    const j = jugada(r!);
    registrar(j);
    rondas.push(j);
  }
  expect(siguienteRondaLiguilla(fichas, rondas)).toBeNull();

  expect(jugados.size).toBe((fichas.length * (fichas.length - 1)) / 2);
  if (fichas.length % 2 === 1) {
    expect(new Set(descansos).size).toBe(fichas.length);
    expect(descansos).toHaveLength(fichas.length);
  }
}

// ---------------------------------------------------------------------------
// Pruebas
// ---------------------------------------------------------------------------

describe("rondasMaximasSuizo", () => {
  it.each([
    [0, 0],
    [1, 0],
    [2, 1],
    [3, 2],
    [5, 3],
    [6, 3],
    [8, 4],
    [16, 8],
  ])("con %i jugadores caben %i rondas", (n, esperado) => {
    expect(rondasMaximasSuizo(n)).toBe(esperado);
  });
});

describe("avisoDeSuizo", () => {
  it("da el texto exacto cuando las rondas se pasan del tope", () => {
    expect(avisoDeSuizo(6, 5)).toBe(
      "Con 6 jugadores caben 3 rondas sin repetir rival y el torneo tiene 5. Baja a 3 rondas o cámbialo a liguilla: 5 rondas, todos contra todos."
    );
  });

  it("con impares la liguilla tiene N rondas", () => {
    expect(avisoDeSuizo(5, 4)).toBe(
      "Con 5 jugadores caben 3 rondas sin repetir rival y el torneo tiene 4. Baja a 3 rondas o cámbialo a liguilla: 5 rondas, todos contra todos."
    );
  });

  it("no avisa cuando las rondas caben", () => {
    expect(avisoDeSuizo(6, 3)).toBeNull();
    expect(avisoDeSuizo(12, 4)).toBeNull();
  });

  it("no avisa sin torneo", () => {
    expect(avisoDeSuizo(1, 5)).toBeNull();
    expect(avisoDeSuizo(6, 0)).toBeNull();
  });
});

describe("repiteEnfrentamiento", () => {
  const rondas: RondaJugada[] = [
    {
      numero: 1,
      descansa: null,
      emparejamientos: [
        { blancas: "a", negras: "b", resultado: "1" },
        { blancas: "c", negras: "d", resultado: null },
      ],
    },
  ];

  it("detecta el par en cualquier color", () => {
    expect(repiteEnfrentamiento(rondas, [{ blancas: "b", negras: "a" }])).toEqual({
      blancas: "b",
      negras: "a",
    });
    expect(repiteEnfrentamiento(rondas, [{ blancas: "a", negras: "b" }])).not.toBeNull();
  });

  it("cuenta también las partidas aún sin resultado", () => {
    expect(repiteEnfrentamiento(rondas, [{ blancas: "d", negras: "c" }])).not.toBeNull();
  });

  it("una incomparecencia no cuenta como haberse enfrentado (C.04.2 3.5)", () => {
    const conInc: RondaJugada[] = [
      {
        numero: 1,
        descansa: null,
        emparejamientos: [{ blancas: "a", negras: "b", resultado: "0", incomparecencia: "blancas" }],
      },
    ];
    expect(repiteEnfrentamiento(conInc, [{ blancas: "b", negras: "a" }])).toBeNull();
  });

  it("devuelve null si no hay revancha", () => {
    expect(
      repiteEnfrentamiento(rondas, [
        { blancas: "a", negras: "c" },
        { blancas: "b", negras: "d" },
      ])
    ).toBeNull();
  });
});

describe("rondaLiguillaPorCalendario", () => {
  const fichas = ["a", "b", "c", "d", "e", "f"];
  const calendario = calendarioLiguilla(fichas);

  it("con lo jugado igual al calendario devuelve la ronda siguiente", () => {
    expect(rondaLiguillaPorCalendario(fichas, [])).toEqual(calendario[0]);
    const dos = calendario.slice(0, 2).map(jugada);
    expect(rondaLiguillaPorCalendario(fichas, dos)).toEqual(calendario[2]);
  });

  it("no mira colores ni el orden de los tableros", () => {
    const una = jugada(calendario[0]);
    const girada: RondaJugada = {
      ...una,
      emparejamientos: [...una.emparejamientos]
        .reverse()
        .map((e) => ({ ...e, blancas: e.negras, negras: e.blancas })),
    };
    expect(rondaLiguillaPorCalendario(fichas, [girada])).toEqual(calendario[1]);
  });

  it("con un orden distinto al del calendario devuelve null", () => {
    const otroOrden = calendarioLiguilla(["b", "a", "c", "d", "e", "f"]);
    expect(rondaLiguillaPorCalendario(fichas, [jugada(otroOrden[0])])).toBeNull();
  });

  it("con todas las rondas jugadas no hay siguiente", () => {
    expect(rondaLiguillaPorCalendario(fichas, calendario.map(jugada))).toBeNull();
  });

  it("con impares compara también el descanso", () => {
    const cinco = ["a", "b", "c", "d", "e"];
    const cal = calendarioLiguilla(cinco);
    expect(rondaLiguillaPorCalendario(cinco, [jugada(cal[0])])).toEqual(cal[1]);
    const otroDescanso = { ...jugada(cal[0]), descansa: cal[1].descansa };
    expect(rondaLiguillaPorCalendario(cinco, [otroDescanso])).toBeNull();
  });
});

describe("siguienteRondaLiguilla", () => {
  const ronda = (numero: number, pares: [string, string][], descansa: string | null = null): RondaJugada => ({
    numero,
    descansa,
    emparejamientos: pares.map(([blancas, negras]) => ({ blancas, negras, resultado: "1" as const })),
  });

  it("desde cero completa la liguilla sin repetir, pares e impares", () => {
    for (const n of [2, 3, 4, 5, 6, 7, 8]) recorrerHastaElFinal(fichasDe(n), []);
  });

  it("6 jugadores con dos rondas que no salen del círculo del TPN: completa las 5", () => {
    const fichas = fichasDe(6);
    // Lo jugado sale del círculo con OTRO orden de la lista.
    const otro = calendarioLiguilla(["j3", "j1", "j5", "j2", "j6", "j4"]);
    const jugadas = otro.slice(0, 2).map(jugada);
    expect(rondaLiguillaPorCalendario(fichas, jugadas)).toBeNull();
    recorrerHastaElFinal(fichas, jugadas);
  });

  it("nunca devuelve una revancha ni un segundo descanso", () => {
    const fichas = fichasDe(5);
    const jugadas = [
      ronda(1, [["j1", "j2"], ["j3", "j4"]], "j5"),
      ronda(2, [["j1", "j3"], ["j2", "j5"]], "j4"),
    ];
    const r = siguienteRondaLiguilla(fichas, jugadas)!;
    expect(repiteEnfrentamiento(jugadas, r.emparejamientos)).toBeNull();
    expect(["j5", "j4"]).not.toContain(r.descansa);
    expect(r.numero).toBe(3);
  });

  it("devuelve null con la liguilla completa o con menos de dos jugadores", () => {
    const fichas = fichasDe(4);
    const todas = calendarioLiguilla(fichas).map(jugada);
    expect(siguienteRondaLiguilla(fichas, todas)).toBeNull();
    expect(siguienteRondaLiguilla(["j1"], [])).toBeNull();
    expect(siguienteRondaLiguilla([], [])).toBeNull();
  });

  it("es determinista", () => {
    const fichas = fichasDe(7);
    const jugadas = calendarioLiguilla(["j2", "j1", "j3", "j4", "j5", "j6", "j7"]).slice(0, 2).map(jugada);
    expect(siguienteRondaLiguilla(fichas, jugadas)).toEqual(siguienteRondaLiguilla(fichas, jugadas));
  });

  it("50 estados aleatorios con semilla (4 a 10 jugadores) se completan hasta el final", () => {
    const azar = semilla(20261204);
    for (let caso = 0; caso < 50; caso++) {
      const n = 4 + Math.floor(azar() * 7); // 4..10
      const fichas = fichasDe(n);
      // Prefijo de un calendario completo y válido sobre una permutación al azar.
      const completo = calendarioLiguilla(barajar(fichas, azar));
      const prefijo = Math.floor(azar() * completo.length); // 0..largo-1
      const jugadas = completo.slice(0, prefijo).map(jugada);
      recorrerHastaElFinal(fichas, jugadas);
    }
  });

  it("estados del fallo antiguo (rondas 1-2 de un orden, ronda 3 de otro): nunca repite, y null solo si de verdad no hay final", () => {
    const azar = semilla(7);
    let conRonda = 0;
    let sinRonda = 0;
    for (let caso = 0; caso < 40; caso++) {
      const n = 5 + Math.floor(azar() * 4); // 5..8
      const fichas = fichasDe(n);
      const a = calendarioLiguilla(barajar(fichas, azar));
      const b = calendarioLiguilla(barajar(fichas, azar));
      const jugadas = [jugada(a[0]), jugada(a[1]), { ...jugada(b[2]), numero: 3 }];
      // Si el propio estado ya repite, no es un estado alcanzable: se salta.
      const vistos = new Set<string>();
      let repetido = false;
      for (const r of jugadas) {
        for (const e of r.emparejamientos) {
          const k = clave(e.blancas, e.negras);
          if (vistos.has(k)) repetido = true;
          vistos.add(k);
        }
      }
      if (repetido) continue;

      // Con un descanso repetido ya no hay reparto completo posible: solo se exige
      // que cada ronda que salga no sea una revancha (ver "historias sucias").
      const descansos = jugadas.map((r) => r.descansa).filter((d) => d !== null);
      if (new Set(descansos).size < descansos.length) {
        const sucias = [...jugadas];
        for (let r = siguienteRondaLiguilla(fichas, sucias); r; r = siguienteRondaLiguilla(fichas, sucias)) {
          expect(repiteEnfrentamiento(sucias, r.emparejamientos)).toBeNull();
          sucias.push(jugada(r));
        }
        continue;
      }

      const siguiente = siguienteRondaLiguilla(fichas, jugadas);
      if (siguiente && existeFinal(fichas, jugadas)) {
        conRonda++;
        expect(repiteEnfrentamiento(jugadas, siguiente.emparejamientos)).toBeNull();
        recorrerHastaElFinal(fichas, jugadas);
      } else {
        // Ya no hay reparto completo ni ronda: solo puede ser que ningún emparejamiento
        // de pares sin jugar exista (en estos tamaños, nunca pasa; se cuenta por si acaso).
        sinRonda++;
        // Sin reparto completo: puede salir una ronda sin revancha, y solo es null si
        // de verdad no existe ningún emparejamiento de pares sin jugar.
        if (siguiente) {
          expect(repiteEnfrentamiento(jugadas, siguiente.emparejamientos)).toBeNull();
        } else {
          expect(existeFinal(fichas, jugadas, 1)).toBe(false);
        }
      }
    }
    expect(conRonda + sinRonda).toBeGreaterThan(0);
  });
});

describe("siguienteRondaLiguilla con historias sucias o grandes", () => {
  const LIMITE_MS = 500;

  /** Historia limpia de pares con los descansos dados (aleatoria con semilla). */
  function historiaConDescansos(fichas: string[], byes: (string | null)[], seed: number): RondaJugada[] {
    const azar = semilla(seed);
    const jugados = new Set<string>();
    return byes.map((bye, i) => {
      const libres = barajar(
        fichas.filter((f) => f !== bye),
        azar
      );
      const pares: [string, string][] = [];
      const buscar = (rest: string[]): boolean => {
        if (rest.length === 0) return true;
        const [a, ...resto] = rest;
        for (let k = 0; k < resto.length; k++) {
          const c = clave(a, resto[k]);
          if (jugados.has(c)) continue;
          jugados.add(c);
          pares.push([a, resto[k]]);
          if (buscar(resto.filter((_, j) => j !== k))) return true;
          pares.pop();
          jugados.delete(c);
        }
        return false;
      };
      expect(buscar(libres), `ronda ${i + 1} bye ${bye}`).toBe(true);
      return {
        numero: i + 1,
        descansa: bye,
        emparejamientos: pares.map(([blancas, negras]) => ({ blancas, negras, resultado: "1" as const })),
      };
    });
  }

  function conTiempo(fichas: string[], rondas: RondaJugada[], opciones?: { presupuesto?: number }) {
    const t0 = performance.now();
    const r = siguienteRondaLiguilla(fichas, rondas, opciones);
    expect(performance.now() - t0).toBeLessThan(LIMITE_MS);
    return r;
  }

  it("N=11, 5 rondas con un segundo descanso (j5 dos veces): responde rápido y sin revancha", () => {
    const fichas = fichasDe(11);
    const rondas = historiaConDescansos(fichas, ["j5", "j3", "j9", "j6", "j5"], 11);
    const r = conTiempo(fichas, rondas);
    expect(r).not.toBeNull();
    expect(r!.numero).toBe(6);
    expect(repiteEnfrentamiento(rondas, r!.emparejamientos)).toBeNull();
    expect(r!.descansa).not.toBe("j5");
  });

  it("N=15, 3 rondas con j3 descansando dos veces: responde rápido y sin revancha", () => {
    const fichas = fichasDe(15);
    const rondas = historiaConDescansos(fichas, ["j3", "j11", "j3"], 15);
    const r = conTiempo(fichas, rondas);
    expect(r).not.toBeNull();
    expect(repiteEnfrentamiento(rondas, r!.emparejamientos)).toBeNull();
    expect(r!.descansa).not.toBe("j3");
    expect(r!.descansa).not.toBe("j11");
  });

  it.each([10, 12, 14, 16])("N=%i con una revancha ya en la historia: una ronda sin NUEVA revancha", (n) => {
    const fichas = fichasDe(n);
    const cal = calendarioLiguilla(fichas);
    // La ronda 3 repite los pares de la 1 (con otro orden de tableros).
    const rondas: RondaJugada[] = [
      jugada(cal[0]),
      jugada(cal[1]),
      { ...jugada(cal[0]), numero: 3, emparejamientos: [...jugada(cal[0]).emparejamientos].reverse() },
    ];
    const r = conTiempo(fichas, rondas);
    expect(r).not.toBeNull();
    expect(r!.numero).toBe(4);
    expect(repiteEnfrentamiento(rondas, r!.emparejamientos)).toBeNull();
    const enRonda = r!.emparejamientos.flatMap((e) => [e.blancas, e.negras]);
    expect([...enRonda].sort()).toEqual([...fichas].sort());
  });

  it("si nadie puede descansar sin dejar a otro sin rival nuevo, devuelve null", () => {
    // 3 jugadores, j1-j2 y j1-j3 y j2-j3 ya jugados dos veces: no queda ningún par nuevo.
    const fichas = fichasDe(3);
    const rondas: RondaJugada[] = [
      { numero: 1, descansa: "j3", emparejamientos: [{ blancas: "j1", negras: "j2", resultado: "1" }] },
      { numero: 2, descansa: "j3", emparejamientos: [{ blancas: "j2", negras: "j1", resultado: "1" }] },
    ];
    // Solo falta jugar j1-j3 y j2-j3, pero ambas con descanso del tercero: imposible un
    // emparejamiento nuevo con descanso de j1 o j2 (j3 contra el otro SÍ es nuevo).
    const r = conTiempo(fichas, rondas);
    expect(r === null || repiteEnfrentamiento(rondas, r.emparejamientos) === null).toBe(true);
    // Con todos los pares ya jugados, null seguro.
    const agotadas: RondaJugada[] = [
      { numero: 1, descansa: "j3", emparejamientos: [{ blancas: "j1", negras: "j2", resultado: "1" }] },
      { numero: 2, descansa: "j2", emparejamientos: [{ blancas: "j1", negras: "j3", resultado: "1" }] },
    ];
    const r2 = conTiempo(fichas, agotadas);
    expect(r2).not.toBeNull(); // falta j2-j3, descansa j1
    expect(r2!.descansa).toBe("j1");
    const tope: RondaJugada[] = [
      ...agotadas,
      { numero: 3, descansa: "j1", emparejamientos: [{ blancas: "j2", negras: "j3", resultado: "1" }] },
    ];
    expect(conTiempo(fichas, tope)).toBeNull();
  });

  it("si la búsqueda exacta agota el presupuesto, cae al emparejamiento sobre pares no jugados", () => {
    const fichas = fichasDe(10);
    const rondas = calendarioLiguilla(fichas).slice(0, 3).map(jugada);
    const r = conTiempo(fichas, rondas, { presupuesto: 1 });
    expect(r).not.toBeNull();
    expect(r!.numero).toBe(4);
    expect(repiteEnfrentamiento(rondas, r!.emparejamientos)).toBeNull();
  });

  it("estados del fallo antiguo con N=11 y 12: rápido y nunca una revancha", () => {
    const azar = semilla(99);
    for (const n of [11, 12, 11, 12]) {
      const fichas = fichasDe(n);
      const a = calendarioLiguilla(barajar(fichas, azar));
      const b = calendarioLiguilla(barajar(fichas, azar));
      const rondas = [jugada(a[0]), jugada(a[1]), { ...jugada(b[2]), numero: 3 }];
      const r = conTiempo(fichas, rondas);
      if (r) expect(repiteEnfrentamiento(rondas, r.emparejamientos)).toBeNull();
    }
  });

  it("historia limpia sin reparto completo (resto = Petersen): juega la ronda que pueda, sin revancha, y acaba solo sin emparejamiento posible", () => {
    // Se juegan 6 rondas que cubren todos los pares menos los 15 de un grafo de Petersen.
    // Petersen no se puede repartir en 3 rondas (no es 3-coloreable en aristas), pero SÍ
    // tiene emparejamientos perfectos: se puede jugar una ronda más, no las tres.
    const fichas = fichasDe(10);
    const f = (i: number) => fichas[i];
    const petersen = new Set<string>();
    for (let i = 0; i < 5; i++) {
      petersen.add(clave(f(i), f((i + 1) % 5)));
      petersen.add(clave(f(5 + i), f(5 + ((i + 2) % 5))));
      petersen.add(clave(f(i), f(5 + i)));
    }
    const permitidos = new Set<string>();
    for (let i = 0; i < 10; i++)
      for (let j = i + 1; j < 10; j++)
        if (!petersen.has(clave(f(i), f(j)))) permitidos.add(clave(f(i), f(j)));

    // Factorización del resto (6-regular) en 6 emparejamientos perfectos, por búsqueda.
    const usados = new Set<string>();
    const rondasPares: [string, string][][] = [];
    const ronda = (): boolean => {
      if (rondasPares.length === 6) return true;
      const pares: [string, string][] = [];
      const casar = (libres: string[]): boolean => {
        if (libres.length === 0) {
          rondasPares.push([...pares]);
          if (ronda()) return true;
          rondasPares.pop();
          return false;
        }
        const [a, ...resto] = libres;
        for (let k = 0; k < resto.length; k++) {
          const c = clave(a, resto[k]);
          if (!permitidos.has(c) || usados.has(c)) continue;
          usados.add(c);
          pares.push([a, resto[k]]);
          if (casar(resto.filter((_, j) => j !== k))) return true;
          pares.pop();
          usados.delete(c);
        }
        return false;
      };
      return casar(fichas);
    };
    expect(ronda()).toBe(true);
    const hist: RondaJugada[] = rondasPares.map((pares, i) => ({
      numero: i + 1,
      descansa: null,
      emparejamientos: pares.map(([blancas, negras]) => ({ blancas, negras, resultado: "1" as const })),
    }));
    expect(existeFinal(fichas, hist)).toBe(false);

    let r = conTiempo(fichas, hist);
    expect(r).not.toBeNull();
    expect(r!.numero).toBe(7);
    while (r) {
      expect(repiteEnfrentamiento(hist, r.emparejamientos)).toBeNull();
      hist.push(jugada(r));
      r = conTiempo(fichas, hist);
    }
    // Acaba cuando ya no hay emparejamiento perfecto de pares sin jugar, y antes de la ronda 9.
    expect(existeFinal(fichas, hist, 1)).toBe(false);
    expect(hist.length).toBeLessThan(9);
  });
});
