import { describe, expect, it } from "vitest";
import { esUrlDeChessResults, esperaAntesDeReintentar, motivoHttp } from "./red";

describe("esUrlDeChessResults", () => {
  it("acepta chess-results con y sin www, solo https", () => {
    expect(esUrlDeChessResults("https://chess-results.com/tnr1326545.aspx?art=46")).toBe(true);
    expect(esUrlDeChessResults("https://www.chess-results.com/tnr1.aspx")).toBe(true);
    expect(esUrlDeChessResults("http://chess-results.com/tnr1.aspx")).toBe(false);
  });

  it("rechaza otros hosts, aunque disimulen", () => {
    // Estos enlaces vienen del HTML de la FACV, no de nosotros: el cron los
    // seguiría con privilegio de servidor, y por eso el host se comprueba.
    expect(esUrlDeChessResults("https://malo.com/chess-results.com")).toBe(false);
    expect(esUrlDeChessResults("https://chess-results.com.malo.com/x")).toBe(false);
    expect(esUrlDeChessResults("https://xchess-results.com/x")).toBe(false);
  });

  it("con basura no lanza: devuelve false", () => {
    expect(esUrlDeChessResults("")).toBe(false);
    expect(esUrlDeChessResults("no es una url")).toBe(false);
  });
});

describe("esperaAntesDeReintentar", () => {
  const ahora = Date.parse("2026-12-01T10:00:00Z");

  it("solo reintenta 429 y 503, y como mucho dos veces", () => {
    expect(esperaAntesDeReintentar(429, null, 0, ahora)).toBe(3000);
    expect(esperaAntesDeReintentar(503, null, 1, ahora)).toBe(3000);
    expect(esperaAntesDeReintentar(429, null, 2, ahora)).toBeNull();
    expect(esperaAntesDeReintentar(200, null, 0, ahora)).toBeNull();
    expect(esperaAntesDeReintentar(404, null, 0, ahora)).toBeNull();
    expect(esperaAntesDeReintentar(500, null, 0, ahora)).toBeNull();
  });

  it("hace caso al Retry-After en segundos, con tope de 10 s", () => {
    expect(esperaAntesDeReintentar(429, "2", 0, ahora)).toBe(2000);
    expect(esperaAntesDeReintentar(429, "0", 0, ahora)).toBe(0);
    // Si pide más de 10 s, no se espera: con la pantalla delante, mejor decirlo ya.
    expect(esperaAntesDeReintentar(429, "120", 0, ahora)).toBeNull();
  });

  it("hace caso al Retry-After como fecha", () => {
    expect(esperaAntesDeReintentar(429, "Tue, 01 Dec 2026 10:00:05 GMT", 0, ahora)).toBe(5000);
    // Una fecha ya pasada es "ya": cero.
    expect(esperaAntesDeReintentar(429, "Tue, 01 Dec 2026 09:59:00 GMT", 0, ahora)).toBe(0);
  });

  it("con un Retry-After que no se entiende, la espera por defecto", () => {
    expect(esperaAntesDeReintentar(429, "pronto", 0, ahora)).toBe(3000);
  });
});

describe("motivoHttp", () => {
  it("explica el 429 en cristiano", () => {
    expect(motivoHttp(429)).toBe("HTTP 429: la web está recibiendo demasiadas peticiones; prueba otra vez en unos minutos");
  });

  it("el resto, solo el código", () => {
    expect(motivoHttp(404)).toBe("HTTP 404");
    expect(motivoHttp(500)).toBe("HTTP 500");
  });
});
