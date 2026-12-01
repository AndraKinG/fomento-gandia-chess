import { describe, it, expect } from "vitest";
import {
  claveInterclubs, claveTorneo, hayAlgoQueContar, plantillaInterclubs,
  debeRedactarTorneo, plantillaTorneo, type DatosInterclubs, type EquipoCronica,
} from "./cronica";
import { validarRedaccion } from "./texto";

const datos: DatosInterclubs = { fecha: "2027-01-16", equipos: [
  { equipo: "Fomento de Gandia", categoria: "1ª Autonómica Sur", rival: "CA Alzira", enCasa: true, marcador: "3½ – 2½", parcial: false, posicion: 2,
    tableros: [{ tablero: 1, nuestro: "Joan Martínez Ribes", rival: "Pep Soler", resultado: "1", incomparecencia: false },
               { tablero: 2, nuestro: "Ana Gil", rival: "—", resultado: "1", incomparecencia: true }] },
  { equipo: "Fomento de Gandia B", categoria: "1ª Provincial", rival: "Oliva", enCasa: false, marcador: null, parcial: false, posicion: null, tableros: [] },
]};

describe("crónica de Interclubs", () => {
  it("claves", () => {
    expect(claveInterclubs("2027-01-16")).toBe("interclubs:2027-01-16");
    expect(claveTorneo("abc")).toBe("torneo_club:abc");
  });
  it("plantilla de la jornada", () => {
    expect(hayAlgoQueContar(datos)).toBe(true);
    const r = plantillaInterclubs(datos);
    expect(validarRedaccion(r)).not.toBeNull();
    expect(r.cuerpo).toContain("3½ – 2½");
    expect(r.cuerpo).toContain("Joan Martínez Ribes");
    expect(r.cuerpo).toContain("sin resultado todavía");
    expect(r.cuerpo).not.toMatch(/Ana Gil.*gan/);
    expect(r.cuerpo).toContain("punto por incomparecencia");
  });
  it("sin marcadores no hay nada que contar", () => {
    expect(hayAlgoQueContar({ fecha: "2027-01-16", equipos: [{ ...datos.equipos[1] }] })).toBe(false);
  });
  it("con muchos equipos y tableros respeta los límites", () => {
    const equipo: EquipoCronica = {
      ...datos.equipos[0],
      tableros: Array.from({ length: 8 }, (_, i) => ({
        tablero: i + 1, nuestro: "Nombre Muy Largo De Jugador Numero " + i, rival: "Rival Con Nombre Larguísimo " + i,
        resultado: "1" as const, incomparecencia: false,
      })),
    };
    const r = plantillaInterclubs({ fecha: "2027-01-16", equipos: Array.from({ length: 12 }, () => equipo) });
    expect(validarRedaccion(r)).not.toBeNull();
  });
});

describe("crónica de torneo", () => {
  it("cuándo redactar", () => {
    expect(debeRedactarTorneo({ nombre: "X", jugadores: 1, rondas: 1, podio: [], conResultados: true })).toBe(false);
    expect(debeRedactarTorneo({ nombre: "X", jugadores: 8, rondas: 5, podio: [], conResultados: false })).toBe(false);
    expect(debeRedactarTorneo({ nombre: "X", jugadores: 8, rondas: 5, podio: [], conResultados: true })).toBe(true);
  });
  it("plantilla con podio", () => {
    const r = plantillaTorneo({ nombre: "Abierto de otoño", jugadores: 8, rondas: 5, conResultados: true,
      podio: [{ puesto: 1, nombre: "Pau Garcia", puntos: 4.5 }] });
    expect(r.cuerpo).toContain("Pau Garcia");
    expect(r.cuerpo).toContain("4½");
    expect(validarRedaccion(r)).not.toBeNull();
  });
  it("singular y plural de los puntos", () => {
    const r = plantillaTorneo({ nombre: "Rápido", jugadores: 8, rondas: 5, conResultados: true,
      podio: [
        { puesto: 1, nombre: "Pau Garcia", puntos: 1 },
        { puesto: 2, nombre: "Ana Gil", puntos: 0.5 },
        { puesto: 3, nombre: "Eva Roig", puntos: 2 },
        { puesto: 4, nombre: "Lluc Mas", puntos: 1.5 },
      ] });
    expect(r.cuerpo).toMatch(/Pau Garcia, 1 punto$/m);
    expect(r.cuerpo).toMatch(/Ana Gil, ½ punto$/m);
    expect(r.cuerpo).toContain("Eva Roig, 2 puntos");
    expect(r.cuerpo).toContain("Lluc Mas, 1½ puntos");
  });
  it("singular de «equipo» en la entradilla", () => {
    const uno = plantillaInterclubs({ fecha: "2027-01-16", equipos: [datos.equipos[0]] });
    expect(uno.entradilla).toContain("1 de 1 equipo del club");
    expect(plantillaInterclubs(datos).entradilla).toContain("1 de 2 equipos del club");
  });
});
