import { describe, expect, it } from "vitest";
import {
  declaracionesPara,
  equiposQueCoinciden,
  HERRAMIENTAS,
  repartirJornadas,
  textoFechaMadrid,
} from "./herramientas";

describe("declaracionesPara", () => {
  it("un socio no ve las herramientas de junta", () => {
    // Lo que el modelo no ve, no lo puede llamar ni mencionar.
    const nombres = declaracionesPara("jugador").map((d) => d.name);
    expect(nombres).not.toContain("solicitudes_de_alta");
  });

  it("la junta sí las ve", () => {
    expect(declaracionesPara("junta").map((d) => d.name)).toContain("solicitudes_de_alta");
  });

  it("el admin lo ve todo", () => {
    expect(declaracionesPara("admin")).toHaveLength(HERRAMIENTAS.length);
  });

  it("cada rango ve al menos lo del de abajo", () => {
    const jugador = declaracionesPara("jugador").map((d) => d.name);
    const junta = declaracionesPara("junta").map((d) => d.name);
    expect(junta).toEqual(expect.arrayContaining(jugador));
  });

  it("todas las herramientas declaran su rango", () => {
    // Sin rango, una herramienta nueva se colaría para todo el mundo por olvido.
    for (const h of HERRAMIENTAS) {
      expect(["jugador", "junta", "admin"]).toContain(h.rango);
    }
  });

  it("lo que se le manda a la API NO lleva nuestro campo de rango", () => {
    // Gemini contesta 400 y se queda sin responder si le llega un campo que no
    // conoce. Pasó en la primera versión.
    for (const d of declaracionesPara("admin")) {
      expect(d).not.toHaveProperty("rango");
    }
  });

  it("las de datos propios del club son para cualquier socio", () => {
    const nombres = declaracionesPara("jugador").map((d) => d.name);
    expect(nombres).toContain("mi_ficha");
    expect(nombres).toContain("orden_de_fuerza");
    expect(nombres).toContain("buscar_partidas");
  });
});

// Interclubs 2027 (punto 15): las próximas, de la más cercana a la más lejana; las ya
// jugadas, de la más reciente a la más antigua (antes salían todas por fecha y, con un
// límite de 6, el asistente solo veía las seis primeras de la temporada).
describe("repartirJornadas", () => {
  const ahora = new Date("2027-02-01T12:00:00Z");
  const j = (id: string, fechaHora: string | null) => ({ id, fechaHora });

  it("próximas ascendentes y pasadas de la más reciente a la más antigua", () => {
    const { proximas, pasadas } = repartirJornadas(
      [
        j("ene10", "2027-01-10T16:00:00Z"),
        j("feb14", "2027-02-14T16:00:00Z"),
        j("ene24", "2027-01-24T16:00:00Z"),
        j("feb07", "2027-02-07T16:00:00Z"),
      ],
      ahora
    );
    expect(proximas.map((x) => x.id)).toEqual(["feb07", "feb14"]);
    expect(pasadas.map((x) => x.id)).toEqual(["ene24", "ene10"]);
  });

  it("una jornada sin fecha va a las próximas, al final", () => {
    const { proximas } = repartirJornadas(
      [j("sin", null), j("feb07", "2027-02-07T16:00:00Z")],
      ahora
    );
    expect(proximas.map((x) => x.id)).toEqual(["feb07", "sin"]);
  });
});

describe("equiposQueCoinciden", () => {
  const equipos = [
    { id: "a", nombre: "Fomento de Gandia" },
    { id: "b", nombre: "Fomento de Gandia B" },
    { id: "c", nombre: "Fomento de Gandia C" },
  ];

  it("por letra: «A» es el que no lleva letra", () => {
    expect(equiposQueCoinciden(equipos, "A").map((e) => e.id)).toEqual(["a"]);
    expect(equiposQueCoinciden(equipos, "equipo b").map((e) => e.id)).toEqual(["b"]);
    expect(equiposQueCoinciden(equipos, "Fomento de Gandía C").map((e) => e.id)).toEqual(["c"]);
  });

  it("por nombre, sin tildes ni mayúsculas", () => {
    expect(equiposQueCoinciden(equipos, "fomento de gandía b").map((e) => e.id)).toEqual(["b"]);
  });

  it("sin coincidencias: lista vacía", () => {
    expect(equiposQueCoinciden(equipos, "Valencia")).toEqual([]);
  });
});

describe("textoFechaMadrid", () => {
  it("fecha y hora en Madrid (invierno, UTC+1)", () => {
    expect(textoFechaMadrid("2027-01-09T16:00:00Z")).toEqual({
      fecha: "sábado, 9 de enero de 2027",
      hora: "17:00",
    });
  });

  it("sin fecha", () => {
    expect(textoFechaMadrid(null)).toEqual({ fecha: null, hora: null });
  });
});
