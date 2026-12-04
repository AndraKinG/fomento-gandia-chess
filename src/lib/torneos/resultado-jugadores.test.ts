import { describe, expect, it } from "vitest";
import {
  avisoPropuesta,
  avisoRechazo,
  desenlaceDe,
  destinatariosRechazo,
  esDesenlace,
  esValor,
  loQueDice,
  marcador,
  propuestasPendientes,
  quePuede,
  textoFirma,
  valorDesde,
  type Color,
  type Desenlace,
  type ParaDecidir,
} from "./resultado-jugadores";

const BASE: ParaDecidir = {
  organizadoEn: "app",
  estadoTorneo: "en_curso",
  blancasId: "joan",
  negrasId: "miguel",
  resultado: null,
  resultadoPropuesto: null,
  propuestoPor: null,
  enVivoConJugadas: false,
};

describe("esValor / esDesenlace", () => {
  it("reconoce los valores buenos y rechaza el resto", () => {
    expect(esValor("1")).toBe(true);
    expect(esValor("0.5")).toBe(true);
    expect(esValor("0")).toBe(true);
    expect(esValor("1-0")).toBe(false);
    expect(esValor(null)).toBe(false);
  });
  it("lo mismo con los desenlaces", () => {
    expect(esDesenlace("gane")).toBe(true);
    expect(esDesenlace("tablas")).toBe(true);
    expect(esDesenlace("perdi")).toBe(true);
    expect(esDesenlace("1-0")).toBe(false);
    expect(esDesenlace(null)).toBe(false);
  });
});

describe("valorDesde / desenlaceDe", () => {
  it("traduce desde el color de quien juega", () => {
    expect(valorDesde("gane", "negras")).toBe("0");
    expect(valorDesde("gane", "blancas")).toBe("1");
    expect(valorDesde("tablas", "blancas")).toBe("0.5");
    expect(valorDesde("tablas", "negras")).toBe("0.5");
    expect(valorDesde("perdi", "negras")).toBe("1");
    expect(valorDesde("perdi", "blancas")).toBe("0");
  });
  it("ida y vuelta en los 6 casos", () => {
    const ds: Desenlace[] = ["gane", "tablas", "perdi"];
    const cs: Color[] = ["blancas", "negras"];
    for (const d of ds) for (const c of cs) expect(desenlaceDe(valorDesde(d, c), c)).toBe(d);
  });
});

describe("marcador", () => {
  it("escribe el marcador", () => {
    expect(marcador("1")).toBe("1-0");
    expect(marcador("0.5")).toBe("½-½");
    expect(marcador("0")).toBe("0-1");
  });
});

describe("quePuede", () => {
  it("no es tuya si no eres ninguno de los dos (y gana a los demás motivos)", () => {
    const r = quePuede({ ...BASE, organizadoEn: "chesspairings" }, "pepe");
    expect(r).toEqual({ tipo: "nada", motivo: "Esa partida no es tuya." });
    expect(quePuede(BASE, null)).toEqual({ tipo: "nada", motivo: "Esa partida no es tuya." });
  });
  it("ChessPairings", () => {
    expect(quePuede({ ...BASE, organizadoEn: "chesspairings", estadoTorneo: "terminado" }, "joan")).toEqual({
      tipo: "nada",
      motivo: "Este torneo se lleva en ChessPairings.",
    });
  });
  it("torneo no en curso", () => {
    expect(quePuede({ ...BASE, estadoTorneo: "inscripcion", resultado: "1" }, "joan")).toEqual({
      tipo: "nada",
      motivo: "El torneo no está en curso.",
    });
  });
  it("ya tiene resultado", () => {
    expect(quePuede({ ...BASE, resultado: "1", enVivoConJugadas: true }, "joan")).toEqual({
      tipo: "nada",
      motivo: "Esa partida ya tiene resultado.",
    });
  });
  it("se juega en vivo", () => {
    expect(quePuede({ ...BASE, enVivoConJugadas: true }, "joan")).toEqual({
      tipo: "nada",
      motivo: "Esta partida se está jugando en la app: el resultado se apunta solo.",
    });
  });
  it("sin propuesta, se puede proponer con el color propio", () => {
    expect(quePuede(BASE, "joan")).toEqual({ tipo: "proponer", color: "blancas", rivalId: "miguel" });
    expect(quePuede(BASE, "miguel")).toEqual({ tipo: "proponer", color: "negras", rivalId: "joan" });
  });
  it("propuesta sin autor se trata como sin propuesta", () => {
    expect(quePuede({ ...BASE, resultadoPropuesto: "1", propuestoPor: null }, "joan").tipo).toBe("proponer");
  });
  it("propuesta propia: esperando", () => {
    expect(quePuede({ ...BASE, resultadoPropuesto: "1", propuestoPor: "joan" }, "joan")).toEqual({
      tipo: "esperando",
      color: "blancas",
      rivalId: "miguel",
      propuesto: "1",
    });
  });
  it("propuesta del rival: responder, con el color de quien mira", () => {
    expect(quePuede({ ...BASE, resultadoPropuesto: "0", propuestoPor: "joan" }, "miguel")).toEqual({
      tipo: "responder",
      color: "negras",
      rivalId: "joan",
      propuesto: "0",
    });
  });
  it("propuesta de un ajeno: proponer", () => {
    expect(quePuede({ ...BASE, resultadoPropuesto: "1", propuestoPor: "pepe" }, "joan").tipo).toBe("proponer");
  });
});

describe("loQueDice", () => {
  it("dice quién ganó según quien lee", () => {
    expect(loQueDice("Joan", "1", "negras")).toBe("Joan dice que ganó él");
    expect(loQueDice("Joan", "1", "blancas")).toBe("Joan dice que ganaste tú");
    expect(loQueDice("Joan", "0.5", "negras")).toBe("Joan dice que hicisteis tablas");
  });
});

describe("textoFirma", () => {
  const nombre = (f: string) => (f === "joan" ? "Joan" : "Miguel");
  const base = { blancasId: "joan", negrasId: "miguel" };
  it("rival", () => {
    expect(textoFirma({ ...base, firma: "rival", firmadoPor: "miguel" }, nombre)).toBe("lo ha confirmado Miguel");
    expect(textoFirma({ ...base, firma: "rival", firmadoPor: null }, nombre)).toBe("lo ha confirmado el rival");
  });
  it("solo", () => {
    expect(textoFirma({ ...base, firma: "solo", firmadoPor: "joan" }, nombre)).toBe(
      "lo ha puesto Joan (Miguel no usa la app)"
    );
    expect(textoFirma({ ...base, firma: "solo", firmadoPor: null }, nombre)).toBe("lo ha puesto un jugador");
  });
  it("junta", () => {
    expect(textoFirma({ ...base, firma: "junta", firmadoPor: "joan" }, nombre)).toBe("lo ha puesto la junta (Joan)");
    expect(textoFirma({ ...base, firma: "junta", firmadoPor: null }, nombre)).toBe("lo ha puesto la junta");
  });
  it("app y null", () => {
    expect(textoFirma({ ...base, firma: "app", firmadoPor: null }, nombre)).toBe("jugada en la app");
    expect(textoFirma({ ...base, firma: null, firmadoPor: null }, nombre)).toBeNull();
  });
});

describe("avisos", () => {
  it("propuesta", () => {
    expect(
      avisoPropuesta({ proponente: "Joan", mesa: 3, propuesto: "1", colorDelRival: "negras", torneo: "Rápidas" })
    ).toEqual({
      titulo: "Confirma el resultado",
      cuerpo: "Joan ha apuntado que ganó él en la mesa 3 (Rápidas). ¿Es así?",
    });
    expect(
      avisoPropuesta({ proponente: "Joan", mesa: 3, propuesto: "0.5", colorDelRival: "blancas", torneo: "T" }).cuerpo
    ).toContain("hicisteis tablas");
    expect(
      avisoPropuesta({ proponente: "Joan", mesa: 3, propuesto: "1", colorDelRival: "blancas", torneo: "T" }).cuerpo
    ).toContain("ganaste tú");
  });
  it("rechazo", () => {
    expect(avisoRechazo({ quienRechaza: "Miguel", mesa: 3, torneo: "Rápidas" })).toEqual({
      titulo: "Resultado rechazado",
      cuerpo:
        "Miguel no está de acuerdo con el resultado de la mesa 3 (Rápidas). Volved a apuntarlo o que lo ponga la junta.",
    });
  });
});

describe("destinatariosRechazo", () => {
  it("proponente y creador iguales: uno solo", () => {
    expect(destinatariosRechazo({ proponente: "a", creador: "a", quienRechaza: "b" })).toEqual({
      ids: ["a"],
      tambienJunta: false,
    });
  });
  it("el creador es quien rechaza: no se avisa a sí mismo", () => {
    expect(destinatariosRechazo({ proponente: "a", creador: "b", quienRechaza: "b" })).toEqual({
      ids: ["a"],
      tambienJunta: false,
    });
  });
  it("sin creador: también la junta", () => {
    expect(destinatariosRechazo({ proponente: "a", creador: null, quienRechaza: "b" })).toEqual({
      ids: ["a"],
      tambienJunta: true,
    });
  });
  it("sin proponente: el creador", () => {
    expect(destinatariosRechazo({ proponente: null, creador: "c", quienRechaza: "b" })).toEqual({
      ids: ["c"],
      tambienJunta: false,
    });
  });
  it("proponente y creador distintos: los dos", () => {
    expect(destinatariosRechazo({ proponente: "a", creador: "c", quienRechaza: "b" }).ids).toEqual(["a", "c"]);
  });
});

describe("propuestasPendientes", () => {
  it("cuenta solo propuesta sin resultado", () => {
    expect(
      propuestasPendientes([
        { resultado: null, resultadoPropuesto: "1" },
        { resultado: "1", resultadoPropuesto: "1" },
        { resultado: null, resultadoPropuesto: null },
        { resultado: null, resultadoPropuesto: "0.5" },
      ])
    ).toBe(2);
    expect(propuestasPendientes([])).toBe(0);
  });
});
