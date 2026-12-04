import { describe, expect, it } from "vitest";
import { avisoCocheNuevo, avisoDeCoche } from "./avisos";

const torneo = { tipo: "torneo" as const, id: "t1" };

describe("avisoDeCoche", () => {
  it("al bajarse, el conductor lee que ya no va EN SU COCHE (sigue yendo al torneo)", () => {
    expect(
      avisoDeCoche(
        { tipo: "plaza_liberada", destinatarioId: "ana", pasajeroId: "carlos", motivo: "se_baja" },
        { evento: torneo, nombreEvento: "Open de Gandia", nombrePasajero: "Ximo" }
      )
    ).toEqual({
      tipo: "coche_plaza_libre",
      titulo: "Se ha liberado una plaza",
      cuerpo: "Ximo ya no va en tu coche a Open de Gandia.",
      url: "/club/torneos/facv/t1",
    });
  });

  it("si dice que no va al torneo, el aviso dice que ya no va", () => {
    expect(
      avisoDeCoche(
        { tipo: "plaza_liberada", destinatarioId: "ana", pasajeroId: "carlos", motivo: "no_va" },
        { evento: torneo, nombreEvento: "Open de Gandia", nombrePasajero: "Ximo" }
      ).cuerpo
    ).toBe("Ximo ya no va a Open de Gandia.");
  });

  it("sin nombre del pasajero dice 'Un socio'", () => {
    expect(
      avisoDeCoche(
        { tipo: "plaza_liberada", destinatarioId: "ana", pasajeroId: "carlos", motivo: "se_baja" },
        { evento: torneo, nombreEvento: "Open de Gandia", nombrePasajero: null }
      ).cuerpo
    ).toBe("Un socio ya no va en tu coche a Open de Gandia.");
  });

  it("al borrar el coche, el pasajero se entera y el enlace lleva al torneo", () => {
    expect(
      avisoDeCoche(
        { tipo: "te_quedas_sin_coche", destinatarioId: "carlos", cocheId: "c1" },
        { evento: torneo, nombreEvento: "Open de Gandia", nombrePasajero: null }
      )
    ).toEqual({
      tipo: "coche_sin_plaza",
      titulo: "Te has quedado sin coche",
      cuerpo: "El coche al que ibas a Open de Gandia ya no está disponible.",
      url: "/club/torneos/facv/t1",
    });
  });

  const jornada = { tipo: "jornada" as const, id: "m1" };
  const etiqueta = "Fomento de Gandia B @ Alzira (09 de enero)";

  it("en una jornada, todos los avisos de coche van como coche_jornada (grupo Interclubs) y llevan a la jornada", () => {
    expect(
      avisoDeCoche(
        { tipo: "plaza_liberada", destinatarioId: "ana", pasajeroId: "carlos", motivo: "se_baja" },
        { evento: jornada, nombreEvento: etiqueta, nombrePasajero: "Ximo" }
      )
    ).toEqual({
      tipo: "coche_jornada",
      titulo: "Se ha liberado una plaza",
      cuerpo: `Ximo ya no va en tu coche a ${etiqueta}.`,
      url: "/club/jornadas/m1",
    });
    expect(
      avisoDeCoche(
        { tipo: "te_quedas_sin_coche", destinatarioId: "carlos", cocheId: "c1" },
        { evento: jornada, nombreEvento: etiqueta, nombrePasajero: null }
      ).tipo
    ).toBe("coche_jornada");
  });

  it("si el pasajero sale de la convocatoria, el conductor lo lee así", () => {
    expect(
      avisoDeCoche(
        { tipo: "plaza_liberada", destinatarioId: "ana", pasajeroId: "carlos", motivo: "no_convocado" },
        { evento: jornada, nombreEvento: etiqueta, nombrePasajero: "Ximo" }
      ).cuerpo
    ).toBe(`Ximo ya no está convocado y deja libre su plaza en tu coche a ${etiqueta}.`);
  });

  it("conductor que sale de la convocatoria con el coche vacío: se le dice que se ha quitado", () => {
    expect(
      avisoDeCoche(
        { tipo: "conductor_fuera", destinatarioId: "dani", cocheId: "c1", pasajeros: 0, cocheQuitado: true },
        { evento: jornada, nombreEvento: etiqueta, nombrePasajero: null }
      )
    ).toEqual({
      tipo: "coche_jornada",
      titulo: "Hemos quitado tu coche",
      cuerpo: `Ya no estás convocado para ${etiqueta} y no llevabas a nadie, así que tu coche se ha quitado.`,
      url: "/club/jornadas/m1",
    });
  });

  it("conductor que sale con gente: el coche sigue y se le pide que decida", () => {
    expect(
      avisoDeCoche(
        { tipo: "conductor_fuera", destinatarioId: "dani", cocheId: "c1", pasajeros: 1, cocheQuitado: false },
        { evento: jornada, nombreEvento: etiqueta, nombrePasajero: null }
      ).cuerpo
    ).toBe(
      `Ya no estás convocado para ${etiqueta}, pero llevas 1 pasajero en tu coche. Si no lo vas a llevar, quítalo para que busque otro.`
    );
    expect(
      avisoDeCoche(
        { tipo: "conductor_fuera", destinatarioId: "dani", cocheId: "c1", pasajeros: 3, cocheQuitado: false },
        { evento: jornada, nombreEvento: etiqueta, nombrePasajero: null }
      ).cuerpo
    ).toBe(
      `Ya no estás convocado para ${etiqueta}, pero llevas 3 pasajeros en tu coche. Si no lo vas a llevar, quítalo para que busquen otro.`
    );
  });
});

describe("avisoCocheNuevo", () => {
  it("dice quién lleva coche, a qué jornada y cuántas plazas", () => {
    expect(
      avisoCocheNuevo({
        matchId: "m1",
        conductor: "Ximo",
        jornada: "Fomento de Gandia B @ Alzira (09 de enero)",
        plazas: 3,
      })
    ).toEqual({
      tipo: "coche_jornada",
      titulo: "Hay coche para la jornada",
      cuerpo: "Ximo lleva coche a Fomento de Gandia B @ Alzira (09 de enero) · 3 plazas",
      url: "/club/jornadas/m1",
    });
  });

  it("una plaza, en singular", () => {
    expect(
      avisoCocheNuevo({ matchId: "m1", conductor: "Ximo", jornada: "X", plazas: 1 }).cuerpo
    ).toBe("Ximo lleva coche a X · 1 plaza");
  });
});
