import { describe, expect, it } from "vitest";
import { ordenDesdeFilas, type FilaOrden } from "./orden";
import { bloqueDe, calcularIndices, calcularInicios } from "@/lib/validador/contexto";
import { validar, type ConfigEquipo, type ContextoClub } from "@/lib/validador";

/** Fila de `force_order` con su ficha, como la devuelve la consulta de `contexto-bd.ts`. */
function fila(numero: number, opts: { activo?: boolean | null; apodo?: string | null } = {}): FilaOrden {
  return {
    player_id: `p${numero}`,
    numero,
    bis_index: 0,
    elo_oficial: 2400 - numero * 20,
    players: {
      nombre: `Jugador ${numero}`,
      apodo: opts.apodo ?? null,
      elo_fide: null,
      elo_feda: null,
      elo_otro: null,
      excepcion_tecnificacion: false,
      excepcion_veterano: false,
      activo: opts.activo === undefined ? true : opts.activo,
    },
  };
}

/** Orden de 12 con el nº5 de baja. */
function ordenDoceConBaja() {
  return ordenDesdeFilas(Array.from({ length: 12 }, (_, i) => fila(i + 1, { activo: i + 1 === 5 ? false : true })));
}

const config: ConfigEquipo = { margenElo: null, numTableros: 4, permitirInversionDentroMargen: false };

function ctx(equipoIndice: number): ContextoClub {
  return {
    equipoIndice,
    totalEquipos: 2,
    numTablerosPorEquipo: [8, 4],
    esDivisionAutonomica: [false, false],
    alineacionesMismaFecha: [],
    mismaSede: [],
    vecesEnSuperior: {},
    rondasJugadasPorEquipo: [0, 0],
  };
}

describe("ordenDesdeFilas: las bajas no mueven los bloques", () => {
  it("la baja sigue en el orden, marcada, y no se cuela nadie en su hueco", () => {
    const orden = ordenDoceConBaja();
    expect(orden).toHaveLength(12);
    expect(orden.find((p) => p.playerId === "p5")?.deBaja).toBe(true);
    expect(orden.filter((p) => p.deBaja)).toHaveLength(1);
  });

  it("con el nº5 de baja, el nº9 sigue en el bloque del B (A a 8 tableros)", () => {
    const orden = ordenDoceConBaja();
    const indices = calcularIndices(orden);
    const numTableros = [8, 4];
    expect(indices.get("p9")).toBe(8);
    expect(bloqueDe(indices.get("p9")!, numTableros, calcularInicios(numTableros))).toBe(1);
    // Y el nº8 sigue siendo titular del A.
    expect(bloqueDe(indices.get("p8")!, numTableros, calcularInicios(numTableros))).toBe(0);
  });

  it("el nº9 se puede alinear en el B sin error del 51.1", () => {
    const orden = ordenDoceConBaja();
    const infracciones = validar(
      orden,
      [
        { tablero: 1, playerId: "p9" },
        { tablero: 2, playerId: "p10" },
        { tablero: 3, playerId: "p11" },
        { tablero: 4, playerId: "p12" },
      ],
      config,
      ctx(1)
    );
    expect(infracciones.filter((i) => i.nivel === "error")).toEqual([]);
  });

  it("el nº8 (titular del A) sigue sin poder bajar al B", () => {
    const orden = ordenDoceConBaja();
    const infracciones = validar(orden, [{ tablero: 1, playerId: "p8" }], config, ctx(1));
    expect(infracciones.some((i) => i.articulo === "51.1" && i.nivel === "error")).toBe(true);
  });

  it("alinear a la baja da un error claro con su nombre (y no es estructural)", () => {
    const orden = ordenDesdeFilas(
      Array.from({ length: 12 }, (_, i) =>
        fila(i + 1, i + 1 === 5 ? { activo: false, apodo: "Ximo" } : {})
      )
    );
    const infracciones = validar(
      orden,
      [{ tablero: 1, playerId: "p5" }],
      { ...config, numTableros: 8 },
      ctx(0)
    );
    const deBaja = infracciones.filter((i) => i.articulo === "baja");
    expect(deBaja).toEqual([
      { nivel: "error", tablero: 1, articulo: "baja", mensaje: "Ximo está de baja en el club", playerIds: ["p5"] },
    ]);
  });

  it("la baja alineada da UN solo error: ni vacío en su tablero ni 51.2/51.1 en los demás", () => {
    const orden = ordenDoceConBaja();
    // La baja (nº5) en el tablero 1 del B, por delante del nº9: sin la exclusión saldría
    // además un 51.2 en el tablero 2 y un 51.1 (el nº5 es posición del bloque A).
    const infracciones = validar(
      orden,
      [
        { tablero: 1, playerId: "p5" },
        { tablero: 2, playerId: "p9" },
        { tablero: 3, playerId: "p10" },
        { tablero: 4, playerId: "p11" },
      ],
      config,
      ctx(1)
    );
    expect(infracciones).toEqual([
      expect.objectContaining({ nivel: "error", tablero: 1, articulo: "baja" }),
    ]);
  });

  it("una fila sin ficha no se quita: ocupa su posición y no es elegible", () => {
    const filas = Array.from({ length: 12 }, (_, i) => fila(i + 1));
    filas[4] = { ...filas[4], players: null };
    const orden = ordenDesdeFilas(filas);
    expect(orden).toHaveLength(12);
    expect(orden[4]).toMatchObject({ playerId: "p5", nombre: "Jugador sin ficha", deBaja: true, fuerza: 2300 });
    expect(calcularIndices(orden).get("p9")).toBe(8);
  });

  it("activo null o ausente cuenta como activo (solo `false` es baja)", () => {
    const orden = ordenDesdeFilas([fila(1, { activo: null }), fila(2)]);
    expect(orden.every((p) => !p.deBaja)).toBe(true);
  });

  it("fuerza: elo_oficial si lo hay; si no, la calculada con los ELOs de la ficha", () => {
    const sinOficial = { ...fila(1), elo_oficial: null };
    sinOficial.players = { ...sinOficial.players!, elo_fide: 2100 };
    const [a, b] = ordenDesdeFilas([sinOficial, fila(2)]);
    expect(a.fuerza).toBe(2100);
    expect(b.fuerza).toBe(2360);
  });
});
