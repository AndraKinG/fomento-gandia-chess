import { describe, expect, it, vi } from "vitest";
import { decidirRonda, rondaVacia } from "./decidir-ronda";
import type { TorneoInterno } from "./datos";
import type { EntradaHolandes, SalidaHolandes } from "@/lib/club/holandes";
import type { Resultado, RondaJugada } from "@/lib/club/clasificacion";
import { calendarioLiguilla, siguienteRondaLiguilla } from "@/lib/club/emparejar";

// Datos sintéticos: fichas "a".."f" y nombres inventados. Nada toca la base.
const NOMBRES: Record<string, string> = {
  a: "Ana",
  b: "Bea",
  c: "Carlos",
  d: "Dani",
  e: "Eva",
  f: "Fede",
};

/** Ronda jugada a partir de [blancas, negras, resultado] y quien descansa. */
function ronda(
  numero: number,
  pares: [string, string, Resultado | null][],
  descansa: string | null = null
): RondaJugada {
  return {
    numero,
    descansa,
    emparejamientos: pares.map(([blancas, negras, resultado]) => ({ blancas, negras, resultado })),
  };
}

function torneo(
  datos: Partial<Omit<TorneoInterno, "inscritos" | "rondas">> & {
    fichas: string[];
    rondas?: RondaJugada[];
    /** TPN por ficha; por defecto, el orden de `fichas`. */
    tpn?: Record<string, number | null>;
    /** Incorporación tardía y retirada por ficha (0060). */
    participacion?: Record<string, { entraEnRonda?: number; retiradoDesde?: number | null }>;
  }
): TorneoInterno {
  const { fichas, rondas = [], tpn, participacion = {}, ...resto } = datos;
  return {
    id: "t1",
    nombre: "Torneo de prueba",
    sistema: "suizo",
    estado: "inscripcion",
    rondasTotales: 3,
    fechaInicio: null,
    notas: null,
    creadoPor: null,
    organizadoEn: "app",
    urlPublica: null,
    colorInicial: "blancas",
    byesMedioPunto: 2,
    rondasFinalesSinBye: 1,
    descansosPedidos: [],
    ...resto,
    inscritos: fichas.map((ficha, i) => ({
      ficha,
      nombre: NOMBRES[ficha] ?? ficha,
      eloInicial: 1000,
      tpn: tpn ? (tpn[ficha] ?? null) : i + 1,
      eloSiembra: null,
      entraEnRonda: participacion[ficha]?.entraEnRonda ?? 1,
      retiradoDesde: participacion[ficha]?.retiradoDesde ?? null,
    })),
    rondas: rondas.map((r) => ({
      ...r,
      id: `r${r.numero}`,
      fechaHora: null,
      pares: [],
    })),
  };
}

const exito = (s: Partial<Extract<SalidaHolandes, { ok: true }>>): SalidaHolandes => ({
  ok: true,
  pares: [],
  descansa: null,
  violacionesColor: [],
  relajoC3: false,
  aproximado: false,
  ...s,
});

const SIN_EMPAREJAMIENTO =
  "No hay emparejamiento posible sin repetir rival: el torneo termina aquí. Ciérralo con «Cerrar el torneo».";

describe("decidirRonda: suizo, antes de emparejar", () => {
  it("rechaza un suizo sin rondas", () => {
    const t = torneo({ fichas: ["a", "b", "c", "d"], rondasTotales: null });
    expect(decidirRonda(t, 1)).toEqual({
      error: "Elige cuántas rondas tendrá el suizo antes de empezar.",
    });
  });

  it("rechaza el exceso de rondas en la ronda 1 con el texto exacto, sin llamar al motor", () => {
    const t = torneo({ fichas: ["a", "b", "c", "d", "e", "f"], rondasTotales: 5 });
    const motor = vi.fn();
    expect(decidirRonda(t, 1, motor)).toEqual({
      error:
        "Con 6 jugadores caben 3 rondas sin repetir rival y el torneo tiene 5. Baja a 3 rondas o cámbialo a liguilla: 5 rondas, todos contra todos.",
    });
    expect(motor).not.toHaveBeenCalled();
  });

  it("deja el tope exacto (6 jugadores, 3 rondas)", () => {
    const t = torneo({ fichas: ["a", "b", "c", "d", "e", "f"], rondasTotales: 3 });
    expect(decidirRonda(t, 1)).not.toHaveProperty("error");
  });

  it("no deja pasar de las rondas del torneo", () => {
    const t = torneo({
      fichas: ["a", "b"],
      rondasTotales: 1,
      rondas: [ronda(1, [["a", "b", "1"]])],
    });
    expect(decidirRonda(t, 2)).toEqual({ error: "Este suizo es de 1 rondas." });
  });

  it("una ronda guardada sin partidas no cuenta como jugada: no saca la siguiente (carrera de dos «Generar»)", () => {
    // La llamada 1 ha guardado la ronda 2 y aún no sus partidas; la llamada 2 la lee así.
    const t = torneo({
      fichas: ["a", "b", "c", "d"],
      rondasTotales: 3,
      estado: "en_curso",
      rondas: [ronda(1, [["a", "c", "1"], ["d", "b", "0"]]), ronda(2, [])],
    });
    const motor = vi.fn();
    expect(decidirRonda(t, 3, motor)).toEqual({ error: rondaVacia(2) });
    expect(motor).not.toHaveBeenCalled();
  });

  it("lo mismo con la ronda 1 vacía: no sale una «ronda 2» que repite la 1", () => {
    const t = torneo({
      fichas: ["a", "b", "c", "d"],
      estado: "en_curso",
      rondas: [ronda(1, [])],
    });
    expect(decidirRonda(t, 2)).toEqual({ error: rondaVacia(1) });
  });

  it("con un resultado borrado en una ronda VIEJA no empareja, aunque la última esté completa", () => {
    const t = torneo({
      fichas: ["a", "b", "c", "d"],
      rondasTotales: 3,
      estado: "en_curso",
      rondas: [
        ronda(1, [["a", "c", null], ["d", "b", "0"]]),
        ronda(2, [["b", "a", "0.5"], ["c", "d", "1"]]),
      ],
    });
    const motor = vi.fn();
    expect(decidirRonda(t, 3, motor)).toEqual({
      error: "Falta el resultado de alguna partida de la ronda 1: apúntalo antes de generar la siguiente.",
    });
    expect(motor).not.toHaveBeenCalled();
  });

  it("con todas las rondas completas, sigue y llama al motor", () => {
    const t = torneo({
      fichas: ["a", "b", "c", "d"],
      rondasTotales: 3,
      estado: "en_curso",
      rondas: [
        ronda(1, [["a", "c", "1"], ["d", "b", "0"]]),
        ronda(2, [["b", "a", "0.5"], ["c", "d", "1"]]),
      ],
    });
    const pares = [
      { blancas: "a", negras: "d" },
      { blancas: "b", negras: "c" },
    ];
    const motor = vi.fn(() => exito({ pares }));
    expect(decidirRonda(t, 3, motor)).toEqual({ emparejamientos: pares, descansa: null });
    expect(motor).toHaveBeenCalledTimes(1);
  });

  it("la liguilla también exige todas las rondas completas", () => {
    const t = torneo({
      sistema: "liguilla",
      rondasTotales: 3,
      estado: "en_curso",
      fichas: ["a", "b", "c", "d"],
      rondas: [
        ronda(1, [["a", "c", "1"], ["d", "b", "0"]]),
        ronda(2, [["b", "a", "0.5"], ["c", "d", null]]),
      ],
    });
    expect(decidirRonda(t, 3)).toEqual({
      error: "Falta el resultado de alguna partida de la ronda 2: apúntalo antes de generar la siguiente.",
    });
  });

  it("sin TPN o sin color sorteado no empareja (lo hace antes la acción)", () => {
    const sinTpn = torneo({ fichas: ["a", "b"], rondasTotales: 1, tpn: { a: 1, b: null } });
    const sinColor = torneo({ fichas: ["a", "b"], rondasTotales: 1, colorInicial: null });
    const motor = vi.fn();
    const fallo = { error: "No se ha podido calcular la ronda y no se ha guardado nada. Avisa al administrador." };
    expect(decidirRonda(sinTpn, 1, motor)).toEqual(fallo);
    expect(decidirRonda(sinColor, 1, motor)).toEqual(fallo);
    expect(motor).not.toHaveBeenCalled();
  });
});

describe("decidirRonda: suizo con el holandés", () => {
  it("pasa al motor el estado, la ronda, las rondas, el color y medio punto por descanso", () => {
    const t = torneo({
      fichas: ["a", "b", "c"],
      rondasTotales: 2,
      colorInicial: "negras",
      rondas: [ronda(1, [["a", "b", "1"]], "c")],
    });
    const motor = vi.fn((e: EntradaHolandes) => {
      void e;
      return exito({ pares: [{ blancas: "c", negras: "a" }], descansa: "b" });
    });
    expect(decidirRonda(t, 2, motor)).toEqual({
      emparejamientos: [{ blancas: "c", negras: "a" }],
      descansa: "b",
    });
    const entrada = motor.mock.calls[0][0];
    expect(entrada).toMatchObject({ ronda: 2, rondasTotales: 2, colorInicial: "negras", puntosBye: 0.5 });
    const c = entrada.jugadores.find((j) => j.ficha === "c")!;
    expect(c).toMatchObject({ tpn: 3, puntos: 0.5, haTenidoBye: true });
  });

  it("ronda 1 de 4 con el motor de verdad: dos mesas, en el orden del motor", () => {
    const t = torneo({ fichas: ["a", "b", "c", "d"], rondasTotales: 2 });
    // 1-3 y 4-2 (C.04.3 5.2.5 con colorInicial blancas) y mesas por C.04.2 3.6.
    expect(decidirRonda(t, 1)).toEqual({
      emparejamientos: [
        { blancas: "a", negras: "c" },
        { blancas: "d", negras: "b" },
      ],
      descansa: null,
    });
  });

  it("devuelve el error de ok:false en el caso imposible de ChessPairings (5 jugadores, ronda 4)", () => {
    // a y b ya jugaron contra c, d y e, que ya descansaron: descansar solo pueden a o b,
    // y el otro se queda sin rival. El torneo tiene 4 rondas (más que el tope de 3):
    // un torneo viejo en curso, que en la ronda 4 ya no se rechaza por el tope.
    const t = torneo({
      fichas: ["a", "b", "c", "d", "e"],
      rondasTotales: 4,
      estado: "en_curso",
      rondas: [
        ronda(1, [["a", "c", "1"], ["d", "b", "0.5"]], "e"),
        ronda(2, [["d", "a", "0.5"], ["b", "e", "1"]], "c"),
        ronda(3, [["a", "e", "0.5"], ["c", "b", "0"]], "d"),
      ],
    });
    expect(decidirRonda(t, 4)).toEqual({ error: SIN_EMPAREJAMIENTO });
  });

  it("con motivo presupuesto, su propio error", () => {
    const t = torneo({ fichas: ["a", "b"], rondasTotales: 1 });
    const motor = () => ({ ok: false, motivo: "presupuesto" }) as const;
    expect(decidirRonda(t, 1, motor)).toEqual({
      error:
        "El emparejamiento era demasiado largo de calcular y no se ha guardado nada. Cierra el torneo con «Cerrar el torneo» y avisa al administrador.",
    });
  });

  it("si el motor lanza, error y nada que guardar", () => {
    const t = torneo({ fichas: ["a", "b"], rondasTotales: 1 });
    const motor = () => {
      throw new Error("invariante roto");
    };
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(decidirRonda(t, 1, motor)).toEqual({
      error: "No se ha podido calcular la ronda y no se ha guardado nada. Avisa al administrador.",
    });
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  it("si la ronda deja a alguien sin mesa ni descanso, no se guarda", () => {
    const t = torneo({ fichas: ["a", "b", "c", "d"], rondasTotales: 2 });
    const motor = () => exito({ pares: [{ blancas: "a", negras: "b" }], descansa: null });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(decidirRonda(t, 1, motor)).toEqual({
      error: "No se ha podido calcular la ronda y no se ha guardado nada. Avisa al administrador.",
    });
    log.mockRestore();
  });

  it("monta el aviso de color con el nombre, solo si se relajó C3", () => {
    const t = torneo({ fichas: ["a", "b", "c", "d"], rondasTotales: 2 });
    const pares = [
      { blancas: "a", negras: "c" },
      { blancas: "d", negras: "b" },
    ];
    const violacionesColor = [
      { ficha: "b", color: "negras", motivo: "tercera_seguida" },
      { ficha: "d", color: "blancas", motivo: "diferencia_mayor_que_dos" },
    ] as const;
    const relajada = decidirRonda(t, 1, () =>
      exito({ pares, violacionesColor: [...violacionesColor], relajoC3: true })
    );
    expect(relajada).toEqual({
      emparejamientos: pares,
      descansa: null,
      aviso:
        "Ronda 1 generada. Bea lleva negras por tercera vez seguida: era eso o repetir rival. Dani lleva tres blancas más que del otro color: era eso o repetir rival.",
    });

    // Sin relajar C3, las violaciones son cruces legales de topscorers: nada que decir.
    const legal = decidirRonda(t, 1, () => exito({ pares, violacionesColor: [...violacionesColor] }));
    expect(legal).not.toHaveProperty("aviso");
  });

  it("con aproximado, la ronda vale y se avisa", () => {
    const t = torneo({ fichas: ["a", "b"], rondasTotales: 1 });
    const r = decidirRonda(t, 1, () => exito({ pares: [{ blancas: "a", negras: "b" }], aproximado: true }));
    expect(r).toEqual({
      emparejamientos: [{ blancas: "a", negras: "b" }],
      descansa: null,
      aviso:
        "Ronda 1 generada. Es un emparejamiento válido y sin revanchas, pero el cálculo completo era demasiado largo y puede no ser exactamente el del reglamento.",
    });
  });

  it("C3 relajado con el motor de verdad: aviso con el nombre de quien rompe el color", () => {
    // Seis jugadores, cuatro rondas, todo tablas. a y b solo pueden jugar entre ellos y
    // los dos llevan negras-negras-blancas-blancas: alguien lleva la tercera blanca.
    const t = torneo({
      fichas: ["a", "b", "c", "d", "e", "f"],
      rondasTotales: 7,
      estado: "en_curso",
      rondas: [
        ronda(1, [["c", "a", "0.5"], ["d", "b", "0.5"], ["e", "f", "0.5"]]),
        ronda(2, [["d", "a", "0.5"], ["e", "b", "0.5"], ["f", "c", "0.5"]]),
        ronda(3, [["a", "e", "0.5"], ["b", "f", "0.5"], ["c", "d", "0.5"]]),
        ronda(4, [["a", "f", "0.5"], ["b", "c", "0.5"], ["d", "e", "0.5"]]),
      ],
    });
    const r = decidirRonda(t, 5);
    expect(r).toMatchObject({
      aviso: "Ronda 5 generada. Bea lleva blancas por tercera vez seguida: era eso o repetir rival.",
    });
    expect(r).toHaveProperty("emparejamientos");
    if ("emparejamientos" in r) expect(r.emparejamientos).toContainEqual({ blancas: "b", negras: "a" });
  });
});

describe("decidirRonda: liguilla", () => {
  it("usa el calendario por TPN cuando lo jugado coincide, aunque los inscritos lleguen en otro orden", () => {
    // TPN: c=1, a=2, d=3, b=4. leerTorneo los da en otro orden (por elo_inicial).
    const tpn = { c: 1, a: 2, d: 3, b: 4 };
    const porTpn = ["c", "a", "d", "b"];
    const cal = calendarioLiguilla(porTpn);
    const jugada = ronda(
      1,
      cal[0].emparejamientos.map((e) => [e.blancas, e.negras, "1"] as [string, string, Resultado]),
      cal[0].descansa
    );
    const t = torneo({ sistema: "liguilla", rondasTotales: null, fichas: ["a", "b", "c", "d"], tpn, rondas: [jugada] });
    expect(decidirRonda(t, 2)).toEqual({
      emparejamientos: cal[1].emparejamientos,
      descansa: cal[1].descansa,
    });
  });

  it("completa sin repetir cuando lo jugado no sale del calendario", () => {
    const fichas = ["a", "b", "c", "d", "e", "f"];
    // Dos rondas que no salen del círculo con este orden.
    const rondas = [
      ronda(1, [["a", "b", "1"], ["c", "d", "0"], ["e", "f", "0.5"]]),
      ronda(2, [["a", "c", "1"], ["b", "e", "0"], ["d", "f", "0.5"]]),
    ];
    const t = torneo({ sistema: "liguilla", rondasTotales: 5, estado: "en_curso", fichas, rondas });
    const r = decidirRonda(t, 3);
    expect(r).toEqual({
      emparejamientos: siguienteRondaLiguilla(fichas, rondas)!.emparejamientos,
      descansa: null,
    });
    const jugados = new Set(rondas.flatMap((x) => x.emparejamientos.map((e) => [e.blancas, e.negras].sort().join("-"))));
    if ("emparejamientos" in r) {
      for (const e of r.emparejamientos) expect(jugados.has([e.blancas, e.negras].sort().join("-"))).toBe(false);
    }
  });

  it("no pasa de la última ronda de la liguilla", () => {
    const t = torneo({
      sistema: "liguilla",
      rondasTotales: 1,
      fichas: ["a", "b"],
      rondas: [ronda(1, [["a", "b", "1"]])],
    });
    expect(decidirRonda(t, 2)).toEqual({ error: "La liguilla ya tiene todas sus rondas." });
  });

});

describe("decidirRonda: guarda anti-revancha", () => {
  it("la guarda corta una revancha que traiga el emparejador", () => {
    const t = torneo({
      fichas: ["a", "b", "c", "d"],
      rondasTotales: 2,
      estado: "en_curso",
      rondas: [ronda(1, [["a", "c", "1"], ["d", "b", "0"]])],
    });
    const motor = () =>
      exito({
        pares: [
          { blancas: "c", negras: "a" },
          { blancas: "b", negras: "d" },
        ],
      });
    expect(decidirRonda(t, 2, motor)).toEqual({
      error: "Este emparejamiento repetía una partida y no se ha guardado. Avisa al administrador.",
    });
  });
});

describe("decidirRonda: solo los activos (0060)", () => {
  const jugada = ronda(1, [["a", "d", "1"], ["e", "b", "0"], ["c", "f", "0.5"]]);
  const sentados = (r: ReturnType<typeof decidirRonda>) =>
    "error" in r ? [] : [...r.emparejamientos.flatMap((e) => [e.blancas, e.negras]), r.descansa].filter(Boolean);

  it("quien pidió descanso, el retirado y el que aún no entra no se sientan ni descansan", () => {
    const t = torneo({
      fichas: ["a", "b", "c", "d", "e", "f", "g"],
      rondasTotales: 3,
      estado: "en_curso",
      rondas: [{ ...jugada, descansa: null }],
      participacion: { f: { retiradoDesde: 2 }, g: { entraEnRonda: 3 } },
      descansosPedidos: [{ ficha: "e", ronda: 2 }],
    });
    const r = decidirRonda(t, 2);
    expect(r).not.toHaveProperty("error");
    expect(new Set(sentados(r))).toEqual(new Set(["a", "b", "c", "d"]));
  });

  it("el tardío entra en su ronda", () => {
    const t = torneo({
      fichas: ["a", "b", "c", "d", "e", "f", "g"],
      rondasTotales: 3,
      estado: "en_curso",
      rondas: [{ ...jugada, descansa: "g" }],
      participacion: { g: { entraEnRonda: 1 } },
    });
    expect(sentados(decidirRonda(t, 2))).toContain("g");
  });

  it("con menos de dos activos, no hay ronda", () => {
    const t = torneo({
      fichas: ["a", "b", "c"],
      rondasTotales: 2,
      estado: "en_curso",
      rondas: [ronda(1, [["a", "b", "1"]], "c")],
      participacion: { b: { retiradoDesde: 2 }, c: { retiradoDesde: 2 } },
    });
    expect(decidirRonda(t, 2)).toEqual({
      error: "En la ronda 2 juegan menos de dos jugadores: no hay ronda que generar.",
    });
  });

  it("la red de seguridad corta a un no activo sentado por el emparejador", () => {
    const t = torneo({
      fichas: ["a", "b", "c", "d"],
      rondasTotales: 2,
      estado: "en_curso",
      rondas: [ronda(1, [["a", "c", "1"], ["d", "b", "0"]])],
      descansosPedidos: [{ ficha: "d", ronda: 2 }],
    });
    const motor = () => exito({ pares: [{ blancas: "a", negras: "b" }, { blancas: "c", negras: "d" }] });
    expect(decidirRonda(t, 2, motor)).toEqual({
      error: "No se ha podido calcular la ronda y no se ha guardado nada. Avisa al administrador.",
    });
  });

  it("al motor no le llega quien no juega", () => {
    const t = torneo({
      fichas: ["a", "b", "c", "d"],
      rondasTotales: 2,
      estado: "en_curso",
      rondas: [ronda(1, [["a", "c", "1"], ["d", "b", "0"]])],
      descansosPedidos: [{ ficha: "d", ronda: 2 }],
    });
    const motor = vi.fn((e: EntradaHolandes) => exito({ pares: [], descansa: e.jugadores[0].ficha }));
    decidirRonda(t, 2, motor);
    expect(motor.mock.calls[0][0].jugadores.map((j) => j.ficha).sort()).toEqual(["a", "b", "c"]);
  });
});
