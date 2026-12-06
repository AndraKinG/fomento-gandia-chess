import { describe, expect, it } from "vitest";
import type { RondaJugada } from "./clasificacion";
import { avisosDeCambio, errorDeCambio } from "./cambio-manual";

// Datos sintéticos: fichas "a".."e". Nada toca la base.
const antes = {
  emparejamientos: [
    { blancas: "a", negras: "b" },
    { blancas: "c", negras: "d" },
  ],
  descansa: "e",
};

describe("errorDeCambio", () => {
  it("vale intercambiar dos jugadores o invertir colores", () => {
    expect(
      errorDeCambio(antes, {
        emparejamientos: [
          { blancas: "b", negras: "a" },
          { blancas: "c", negras: "e" },
        ],
        descansa: "d",
      })
    ).toBeNull();
  });

  it("no deja meter, sacar ni duplicar a nadie", () => {
    expect(errorDeCambio(antes, { emparejamientos: [{ blancas: "a", negras: "b" }], descansa: "e" })).toMatch(
      /mismos jugadores/
    );
    expect(
      errorDeCambio(antes, {
        emparejamientos: [
          { blancas: "a", negras: "b" },
          { blancas: "c", negras: "a" },
        ],
        descansa: "e",
      })
    ).toMatch(/dos sitios/);
    expect(
      errorDeCambio(antes, {
        emparejamientos: [
          { blancas: "a", negras: "a" },
          { blancas: "c", negras: "d" },
        ],
        descansa: "e",
      })
    ).toMatch(/sí mismo/);
  });
});

describe("avisosDeCambio", () => {
  const ins = ["a", "b", "c", "d", "e"].map((ficha, i) => ({ ficha, tpn: i + 1 }));
  const previas: RondaJugada[] = [
    {
      numero: 1,
      descansa: "e",
      emparejamientos: [
        { blancas: "a", negras: "b", resultado: "1" },
        { blancas: "c", negras: "d", resultado: "0", incomparecencia: "blancas" },
      ],
    },
    {
      numero: 2,
      descansa: "d",
      emparejamientos: [
        { blancas: "a", negras: "c", resultado: "0.5" },
        { blancas: "e", negras: "b", resultado: "0" },
      ],
    },
  ];
  const nombre = (f: string) => f.toUpperCase();

  it("avisa de revancha, tercer color seguido y descanso repetido; no de una incomparecencia", () => {
    const avisos = avisosDeCambio(
      previas,
      ins,
      {
        emparejamientos: [
          { blancas: "b", negras: "a" },
          { blancas: "c", negras: "d" },
        ],
        descansa: "e",
      },
      nombre,
      { puntosBye: 0.5 }
    );
    expect(avisos).toContain("B y A ya han jugado entre ellos.");
    expect(avisos.some((a) => a.startsWith("C y D"))).toBe(false);
    expect(avisos).toContain("E ya ha descansado (o ganado sin jugar) antes en este torneo.");
  });

  it("tercera vez seguida con el mismo color", () => {
    const avisos = avisosDeCambio(
      previas,
      ins,
      {
        emparejamientos: [
          { blancas: "a", negras: "d" },
          { blancas: "b", negras: "c" },
        ],
        descansa: "e",
      },
      nombre,
      { puntosBye: 0.5 }
    );
    expect(avisos).toContain("A llevaría blancas por tercera vez seguida.");
  });

  it("sin nada raro, ningún aviso", () => {
    const avisos = avisosDeCambio(
      previas,
      ins,
      {
        emparejamientos: [
          { blancas: "d", negras: "a" },
          { blancas: "b", negras: "c" },
        ],
        descansa: null,
      },
      nombre,
      { puntosBye: 0.5 }
    );
    expect(avisos).toEqual([]);
  });
});
