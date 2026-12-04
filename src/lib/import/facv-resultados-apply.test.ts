import { describe, expect, it } from "vitest";
import {
  claveDiscrepancia,
  decidirEncuentro,
  marcadorFACVCuenta,
  mensajeDiscrepancia,
} from "./facv-resultados-apply";

// Decisión PURA (sin I/O) sobre qué hacer con un encuentro al sincronizar
// resultados FACV (Task 8 fix round 1, finding 3): extraída de
// `sincronizarResultadosFACVCore` para poder testearla sin mockear Supabase.
describe("decidirEncuentro", () => {
  it("sin resultados por tablero (encuentro sin convocatoria/boards): escribe marcador FACV y no hay discrepancia", () => {
    const decision = decidirEncuentro({
      marcadorPropioFACV: 4.5,
      marcadorRivalFACV: 3.5,
      resultadosTablero: [],
      totalTableros: 0,
      marcadorPropioExistente: null,
      marcadorRivalExistente: null,
    });

    expect(decision).toEqual({
      escribir: true,
      marcadorPropio: 4.5,
      marcadorRival: 3.5,
    });
  });

  it("marcador ya guardado en una sync anterior (sin boards): omite sin discrepancia, no lo vuelve a tocar", () => {
    const decision = decidirEncuentro({
      marcadorPropioFACV: 4.5,
      marcadorRivalFACV: 3.5,
      resultadosTablero: [],
      totalTableros: 0,
      marcadorPropioExistente: 4.5,
      marcadorRivalExistente: 3.5,
    });

    expect(decision).toEqual({ escribir: false, marcarJugado: false, discrepancia: null });
  });

  // Revisión final 1C, item 5: antes este caso devolvía simplemente
  // `{ escribir: false, discrepancia: null }` y `sincronizarResultadosFACVCore`
  // no hacía NADA con él — el encuentro se quedaba en 'pendiente' para
  // siempre aunque FACV confirmase que ya se jugó, porque el único bloque que
  // actualizaba `matches.estado` era el de `decision.escribir === true`. Con
  // `marcarJugado: true` la sync marca el encuentro como jugado (sin tocar
  // marcador ni board_results) y añade un aviso para que el capitán termine
  // de anotar los tableros que faltan.
  it("boards incompletos (el capitán aún está anotando) pero FACV ya tiene marcador: marca jugado, sin discrepancia ni marcador", () => {
    const decision = decidirEncuentro({
      marcadorPropioFACV: 4.5,
      marcadorRivalFACV: 3.5,
      resultadosTablero: [1, 0.5, 1], // solo 3 de 8 tableros anotados
      totalTableros: 8,
      marcadorPropioExistente: null,
      marcadorRivalExistente: null,
    });

    expect(decision).toEqual({ escribir: false, marcarJugado: true, discrepancia: null });
  });

  it("boards completos y coinciden con FACV: omite, sin discrepancia", () => {
    const resultadosTablero = [1, 1, 0.5, 0, 1, 0.5, 0, 0.5]; // suma 4.5, 8 tableros
    const decision = decidirEncuentro({
      marcadorPropioFACV: 4.5,
      marcadorRivalFACV: 3.5,
      resultadosTablero,
      totalTableros: 8,
      marcadorPropioExistente: null,
      marcadorRivalExistente: null,
    });

    expect(decision).toEqual({ escribir: false, marcarJugado: false, discrepancia: null });
  });

  it("boards completos pero NO coinciden con FACV: omite (el dato del capitán prevalece) y añade discrepancia", () => {
    const resultadosTablero = [1, 1, 1, 1, 1, 1, 1, 1]; // suma 8, no 4.5
    const decision = decidirEncuentro({
      marcadorPropioFACV: 4.5,
      marcadorRivalFACV: 3.5,
      resultadosTablero,
      totalTableros: 8,
      marcadorPropioExistente: null,
      marcadorRivalExistente: null,
    });

    expect(decision).toEqual({
      escribir: false,
      marcarJugado: false,
      discrepancia: { nuestro: 8, rival: 0 },
    });
  });
});

// Interclubs 2027 (punto 12): el marcador de la FACV solo cuenta si la jornada ya
// pasó y suma los tableros del equipo. Antes cualquier "X - Y" valía, y un "0 - 0" en
// una jornada por jugar la marcaba "jugado" con ese marcador.
describe("marcadorFACVCuenta", () => {
  const ahora = new Date("2027-01-12T10:00:00Z");
  const pasada = "2027-01-10T16:00:00+00:00";
  const futura = "2027-01-24T16:00:00+00:00";

  it("jornada pasada que suma los 8 tableros: cuenta", () => {
    expect(
      marcadorFACVCuenta({ marcadorLocal: 4.5, marcadorVisitante: 3.5, fechaHora: pasada, numTableros: 8, ahora })
    ).toEqual({ cuenta: true });
  });

  it('"0 - 0" en una jornada futura: NO cuenta (ni marcador ni "jugado")', () => {
    expect(
      marcadorFACVCuenta({ marcadorLocal: 0, marcadorVisitante: 0, fechaHora: futura, numTableros: 8, ahora })
    ).toEqual({ cuenta: false, motivo: "futura" });
  });

  it("un marcador completo en una jornada futura tampoco cuenta", () => {
    expect(
      marcadorFACVCuenta({ marcadorLocal: 5, marcadorVisitante: 3, fechaHora: futura, numTableros: 8, ahora })
    ).toEqual({ cuenta: false, motivo: "futura" });
  });

  it("jornada pasada con un marcador que no suma los tableros del equipo: no cuenta", () => {
    expect(
      marcadorFACVCuenta({ marcadorLocal: 0, marcadorVisitante: 0, fechaHora: pasada, numTableros: 8, ahora })
    ).toEqual({ cuenta: false, motivo: "no-suma" });
    expect(
      marcadorFACVCuenta({ marcadorLocal: 2.5, marcadorVisitante: 1.5, fechaHora: pasada, numTableros: 8, ahora })
    ).toEqual({ cuenta: false, motivo: "no-suma" });
  });

  it("equipo de 4 tableros: 2½ - 1½ cuenta", () => {
    expect(
      marcadorFACVCuenta({ marcadorLocal: 2.5, marcadorVisitante: 1.5, fechaHora: pasada, numTableros: 4, ahora })
    ).toEqual({ cuenta: true });
  });

  it("sin fecha en la jornada: no se puede saber si ya pasó, no cuenta", () => {
    expect(
      marcadorFACVCuenta({ marcadorLocal: 4, marcadorVisitante: 4, fechaHora: null, numTableros: 8, ahora })
    ).toEqual({ cuenta: false, motivo: "sin-fecha" });
  });

  it("la hora de la jornada aún no ha llegado (mismo día, por la mañana): no cuenta", () => {
    expect(
      marcadorFACVCuenta({
        marcadorLocal: 4,
        marcadorVisitante: 4,
        fechaHora: "2027-01-12T16:00:00+00:00",
        numTableros: 8,
        ahora,
      })
    ).toEqual({ cuenta: false, motivo: "futura" });
  });
});

describe("discrepancia capitán / FACV en Admin → Errores", () => {
  const jornada = {
    matchId: "3f2a9c1e-8b4d-4e6f-9a1b-2c3d4e5f6a7b",
    equipo: "Fomento de Gandia B",
    ronda: 3,
    rival: "Club Rival",
    fechaHora: "2027-01-10T16:00:00+00:00",
  };

  it("el mensaje dice los dos marcadores con medios y la jornada con fecha de Madrid", () => {
    expect(
      mensajeDiscrepancia(jornada, { nuestro: 4.5, rival: 3.5 }, { nuestro: 4, rival: 4 })
    ).toBe(
      "Interclubs: el marcador del capitán (4½ – 3½) no coincide con el de la FACV (4 – 4) en " +
        "Fomento de Gandia B, ronda 3 contra Club Rival (10/01/2027). Se queda el del capitán."
    );
  });

  it("la clave es la misma para la misma jornada aunque cambien los marcadores", () => {
    // Una fila y un aviso POR JORNADA: si el capitán corrige un tablero y sigue sin
    // cuadrar, no es un fallo nuevo.
    expect(claveDiscrepancia(jornada)).toBe(claveDiscrepancia({ ...jornada }));
    expect(claveDiscrepancia(jornada)).toContain(jornada.matchId);
    expect(claveDiscrepancia(jornada)).not.toMatch(/\d+½|–/);
  });

  it("dos jornadas distintas tienen claves distintas", () => {
    expect(claveDiscrepancia(jornada)).not.toBe(
      claveDiscrepancia({ ...jornada, matchId: "00000000-0000-4000-8000-000000000000", ronda: 8 })
    );
  });
});
