import { describe, expect, it } from "vitest";
import { avisoDeCoche } from "./avisos";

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
});
