import { describe, expect, it } from "vitest";
import { leerRespuestaIA, redactar, type PeticionRedaccion } from "./redactar";
import { plantillaTorneo } from "./cronica";

const ok = '{"titulo":"T","entradilla":"E","cuerpo":"C"}';
const esperado = { titulo: "T", entradilla: "E", cuerpo: "C" };

const peticionTorneo: PeticionRedaccion = {
  tipo: "torneo_club",
  datos: {
    nombre: "Torneo de Navidad",
    jugadores: 8,
    rondas: 3,
    podio: [
      { puesto: 1, nombre: "Ana Pérez", puntos: 3 },
      { puesto: 2, nombre: "Luis Gil", puntos: 2 },
      { puesto: 3, nombre: "Eva Soler", puntos: 1.5 },
    ],
    conResultados: true,
  },
};

describe("leerRespuestaIA", () => {
  it("lee JSON limpio, con vallas y con texto alrededor", () => {
    expect(leerRespuestaIA(ok)).toEqual(esperado);
    expect(leerRespuestaIA("```json\n" + ok + "\n```")).toEqual(esperado);
    expect(leerRespuestaIA("Aquí tienes:\n" + ok + "\n¡Suerte!")).toEqual(esperado);
  });
  it("devuelve null con basura o campos vacíos", () => {
    expect(leerRespuestaIA("no es json")).toBeNull();
    expect(leerRespuestaIA('{"titulo":"","entradilla":"E","cuerpo":"C"}')).toBeNull();
  });
});

describe("redactar", () => {
  it("usa la IA si va bien", async () => {
    const r = await redactar(peticionTorneo, async () => ok);
    expect(r.redactadoPor).toBe("ia");
    expect(r.redaccion).toEqual(esperado);
    expect(r.motivo).toBeUndefined();
  });
  it("cae a plantilla si la IA lanza", async () => {
    const r = await redactar(peticionTorneo, async () => {
      throw new Error("Gemini 429 (gemini-3.1-flash-lite)");
    });
    expect(r.redactadoPor).toBe("plantilla");
    // El motivo se guarda para Admin → Errores: sin él, el fallo era invisible.
    expect(r.motivo).toBe("Gemini 429 (gemini-3.1-flash-lite)");
  });
  it("cae a plantilla si devuelve basura", async () => {
    const r = await redactar(peticionTorneo, async () => "basura");
    expect(r.redactadoPor).toBe("plantilla");
    expect(r.motivo).toBe("respuesta no válida");
    if (peticionTorneo.tipo === "torneo_club")
      expect(r.redaccion).toEqual(plantillaTorneo(peticionTorneo.datos));
  });
});
