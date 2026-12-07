import { describe, expect, it } from "vitest";
import {
  asistenciasDeJornada,
  destinatariosCocheNuevo,
  faltanCochesEnJornada,
  limpiezaTrasPublicar,
  participantesDeJornada,
  puedeUsarCochesDeJornada,
  type JornadaParaCoches,
} from "./jornada";
import type { Estado } from "@/lib/torneos/coches";

const fuera = (cambios: Partial<JornadaParaCoches> = {}): JornadaParaCoches => ({
  esLocal: false,
  estado: "pendiente",
  convocados: ["ana", "berta", "carlos"],
  capitanes: ["capi"],
  ...cambios,
});

describe("participantesDeJornada", () => {
  it("son los convocados de la publicada más los capitanes, sin repetir", () => {
    expect(participantesDeJornada(fuera({ capitanes: ["capi", "ana"] }))).toEqual([
      "ana",
      "berta",
      "carlos",
      "capi",
    ]);
  });

  it("sin convocatoria publicada no hay nadie, ni el capitán", () => {
    expect(participantesDeJornada(fuera({ convocados: null }))).toEqual([]);
  });
});

describe("puedeUsarCochesDeJornada", () => {
  it("un convocado puede", () => {
    expect(puedeUsarCochesDeJornada("berta", fuera())).toEqual({ puede: true });
  });

  it("el capitán puede aunque no juegue", () => {
    expect(puedeUsarCochesDeJornada("capi", fuera())).toEqual({ puede: true });
  });

  it("un socio que no está convocado, no", () => {
    expect(puedeUsarCochesDeJornada("otro", fuera())).toEqual({
      puede: false,
      motivo: "no_convocado",
    });
  });

  it("sin ficha, no", () => {
    expect(puedeUsarCochesDeJornada(null, fuera())).toEqual({
      puede: false,
      motivo: "no_convocado",
    });
  });

  it("en casa no hay coches, ni para el capitán", () => {
    expect(puedeUsarCochesDeJornada("capi", fuera({ esLocal: true }))).toEqual({
      puede: false,
      motivo: "en_casa",
    });
  });

  it("una jornada jugada ya no admite coches", () => {
    expect(puedeUsarCochesDeJornada("ana", fuera({ estado: "jugado" }))).toEqual({
      puede: false,
      motivo: "jugada",
    });
  });

  it("sin convocatoria publicada, nadie (tampoco el capitán)", () => {
    expect(puedeUsarCochesDeJornada("capi", fuera({ convocados: null }))).toEqual({
      puede: false,
      motivo: "sin_convocatoria",
    });
  });
});

describe("asistenciasDeJornada", () => {
  it("todos los participantes cuentan como 'voy' (no hay asistencia que marcar)", () => {
    expect(asistenciasDeJornada(["ana", "capi"])).toEqual({ ana: "voy", capi: "voy" });
  });
});

describe("limpiezaTrasPublicar", () => {
  // Coche de Ana con Berta y Carlos; coche de Dani con Eva.
  const estado = (): Estado => ({
    coches: [
      { id: "c-ana", conductorId: "ana", plazas: 3 },
      { id: "c-dani", conductorId: "dani", plazas: 2 },
    ],
    asientos: [
      { cocheId: "c-ana", playerId: "berta" },
      { cocheId: "c-ana", playerId: "carlos" },
      { cocheId: "c-dani", playerId: "eva" },
    ],
    asistencias: {},
  });

  it("si todos siguen, no cambia nada", () => {
    expect(limpiezaTrasPublicar(estado(), ["ana", "berta", "carlos", "dani", "eva"])).toEqual({
      cambios: [],
      avisos: [],
    });
  });

  it("al pasajero que sale se le libera la plaza y se avisa a su conductor", () => {
    expect(limpiezaTrasPublicar(estado(), ["ana", "berta", "dani", "eva"])).toEqual({
      cambios: [{ tipo: "liberar_plaza", cocheId: "c-ana", playerId: "carlos" }],
      avisos: [
        {
          tipo: "plaza_liberada",
          destinatarioId: "ana",
          pasajeroId: "carlos",
          motivo: "no_convocado",
        },
      ],
    });
  });

  it("un conductor que sale y lleva gente: el coche se queda y se le avisa a él", () => {
    expect(limpiezaTrasPublicar(estado(), ["ana", "berta", "carlos", "eva"])).toEqual({
      cambios: [],
      avisos: [
        {
          tipo: "conductor_fuera",
          destinatarioId: "dani",
          cocheId: "c-dani",
          pasajeros: 1,
          cocheQuitado: false,
        },
      ],
    });
  });

  it("un conductor que sale con el coche vacío: se quita el coche", () => {
    const e = estado();
    e.asientos = e.asientos.filter((a) => a.cocheId !== "c-dani");
    expect(limpiezaTrasPublicar(e, ["ana", "berta", "carlos"])).toEqual({
      cambios: [{ tipo: "borrar_coche", cocheId: "c-dani" }],
      avisos: [
        {
          tipo: "conductor_fuera",
          destinatarioId: "dani",
          cocheId: "c-dani",
          pasajeros: 0,
          cocheQuitado: true,
        },
      ],
    });
  });

  it("si salen el conductor y todos sus pasajeros, se liberan las plazas y se quita el coche, con un solo aviso al conductor", () => {
    expect(limpiezaTrasPublicar(estado(), ["ana", "berta", "carlos"])).toEqual({
      cambios: [
        { tipo: "liberar_plaza", cocheId: "c-dani", playerId: "eva" },
        { tipo: "borrar_coche", cocheId: "c-dani" },
      ],
      avisos: [
        {
          tipo: "conductor_fuera",
          destinatarioId: "dani",
          cocheId: "c-dani",
          pasajeros: 0,
          cocheQuitado: true,
        },
      ],
    });
  });
});

describe("destinatariosCocheNuevo", () => {
  const fila = (playerId: string, extra: Partial<{ activo: boolean | null; dePrueba: boolean | null }> = {}) => ({
    userId: `u-${playerId}`,
    playerId,
    activo: true,
    dePrueba: false,
    ...extra,
  });

  it("los convocados con cuenta, menos el conductor", () => {
    expect(
      destinatariosCocheNuevo([fila("ana"), fila("berta"), fila("carlos")], {
        convocados: ["ana", "berta", "carlos"],
        conductorId: "ana",
        equipoDePrueba: false,
      })
    ).toEqual(["u-berta", "u-carlos"]);
  });

  it("solo convocados: el capitán que no juega no lo recibe", () => {
    expect(
      destinatariosCocheNuevo([fila("ana"), fila("capi")], {
        convocados: ["ana"],
        conductorId: "otro",
        equipoDePrueba: false,
      })
    ).toEqual(["u-ana"]);
  });

  it("ni bajas ni fichas de prueba en un equipo de verdad", () => {
    expect(
      destinatariosCocheNuevo(
        [fila("ana", { activo: false }), fila("berta", { dePrueba: true }), fila("carlos", { activo: null })],
        { convocados: ["ana", "berta", "carlos"], conductorId: "x", equipoDePrueba: false }
      )
    ).toEqual([]);
  });

  it("en un equipo de prueba, solo fichas de prueba (ningún socio real se entera del ensayo)", () => {
    expect(
      destinatariosCocheNuevo([fila("ana"), fila("berta", { dePrueba: true })], {
        convocados: ["ana", "berta"],
        conductorId: "x",
        equipoDePrueba: true,
      })
    ).toEqual(["u-berta"]);
  });
});

describe("faltanCochesEnJornada", () => {
  const coche = (id: string, conductorId: string, plazas: number) => ({ id, conductorId, plazas });

  it("convocados que ni conducen ni van en un coche, y no caben en las plazas libres", () => {
    // 6 convocados; un coche de Ana con 3 plazas y las 3 cogidas: quedan 2 fuera.
    const j = fuera({ convocados: ["ana", "berta", "carlos", "dani", "eva", "fran"] });
    const r = faltanCochesEnJornada(j, {
      coches: [coche("c1", "ana", 3)],
      asientos: [
        { cocheId: "c1", playerId: "berta" },
        { cocheId: "c1", playerId: "carlos" },
        { cocheId: "c1", playerId: "dani" },
      ],
    });
    expect(r).toEqual({ sinCoche: ["eva", "fran"], plazasLibres: 0 });
  });

  it("si caben en las plazas libres, no falta nada", () => {
    const r = faltanCochesEnJornada(fuera(), { coches: [coche("c1", "ana", 4)], asientos: [] });
    expect(r).toBeNull();
  });

  it("sin ningún coche no dice nada: quizá van cada uno por su cuenta", () => {
    expect(faltanCochesEnJornada(fuera(), { coches: [], asientos: [] })).toBeNull();
  });

  it("el capitán que no juega no cuenta como sin coche: puede que no viaje", () => {
    const r = faltanCochesEnJornada(fuera({ convocados: ["ana", "berta"], capitanes: ["capi"] }), {
      coches: [coche("c1", "ana", 0)],
      asientos: [],
    });
    expect(r).toEqual({ sinCoche: ["berta"], plazasLibres: 0 });
  });

  it("el capitán que conduce sí aporta sus plazas", () => {
    const r = faltanCochesEnJornada(fuera({ convocados: ["ana", "berta"], capitanes: ["capi"] }), {
      coches: [coche("c1", "capi", 2)],
      asientos: [{ cocheId: "c1", playerId: "ana" }],
    });
    expect(r).toBeNull();
  });

  it("en casa, jugada o sin convocatoria publicada no hay aviso", () => {
    const estado = { coches: [coche("c1", "ana", 0)], asientos: [] };
    expect(faltanCochesEnJornada(fuera({ esLocal: true }), estado)).toBeNull();
    expect(faltanCochesEnJornada(fuera({ estado: "jugado" }), estado)).toBeNull();
    expect(faltanCochesEnJornada(fuera({ convocados: null }), estado)).toBeNull();
  });
});
