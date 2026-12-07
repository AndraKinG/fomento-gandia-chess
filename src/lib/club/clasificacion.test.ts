import { describe, expect, it } from "vitest";
import {
  clasificar,
  inscritosTrasRonda,
  DESEMPATES,
  rondaCompleta,
  type FilaClasificacion,
  type OpcionesClasificacion,
  type Resultado,
  type RondaJugada,
} from "./clasificacion";

/*
 * Desempates FIDE C.07 (vigente desde el 1-mar-2026). Cada prueba cita el
 * artículo que comprueba. Todos los torneos son inventados (datos sintéticos);
 * los valores esperados están calculados a mano según el reglamento, salvo los de
 * la liguilla, que salen de los ejercicios oficiales de la FIDE (ver más abajo).
 */

const SUIZO = (rondasTotales: number | null): OpcionesClasificacion => ({
  sistema: "suizo",
  rondasTotales,
});
const LIGUILLA = (rondasTotales: number | null): OpcionesClasificacion => ({
  sistema: "liguilla",
  rondasTotales,
});

/**
 * Una ronda escrita como texto: "ana-bea 1, cris-dani 0.5". Blancas a la
 * izquierda; el resultado es el de las blancas; "?" = aún sin resultado.
 */
function ronda(numero: number, partidas: string, descansa: string | null = null): RondaJugada {
  return {
    numero,
    descansa,
    emparejamientos: partidas
      .split(",")
      .map((p) => p.trim())
      .filter((p) => p !== "")
      .map((p) => {
        const [par, res] = p.split(" ");
        const [blancas, negras] = par.split("-");
        return { blancas, negras, resultado: res === "?" ? null : (res as Resultado) };
      }),
  };
}

/** Inscritos con TPN 1, 2, 3... en el orden dado y ELO decreciente. */
function inscribir(fichas: string[]) {
  return fichas.map((ficha, i) => ({ ficha, eloInicial: 2000 - i * 10, tpn: i + 1 }));
}

const fila = (tabla: FilaClasificacion[], ficha: string) => tabla.find((f) => f.ficha === ficha)!;
const orden = (tabla: FilaClasificacion[]) => tabla.map((f) => f.ficha);
/** Orden de los que acabaron con `puntos`. */
const ordenCon = (tabla: FilaClasificacion[], puntos: number) =>
  orden(tabla.filter((f) => f.puntos === puntos));

describe("clasificar: puntos y partidas", () => {
  const cuatro = inscribir(["ana", "bea", "cris", "dani"]);

  it("cuenta puntos, victorias, tablas y derrotas de los dos lados", () => {
    const tabla = clasificar([ronda(1, "ana-bea 1, cris-dani 0.5")], cuatro, SUIZO(3));
    expect(fila(tabla, "ana")).toMatchObject({ puntos: 1, victorias: 1, jugadas: 1 });
    expect(fila(tabla, "bea")).toMatchObject({ puntos: 0, derrotas: 1 });
    expect(fila(tabla, "cris")).toMatchObject({ puntos: 0.5, tablas: 1 });
  });

  it("Review Focus 4: una partida sin resultado no cuenta para nada (puntos, rival, BH, SB, WON)", () => {
    const tabla = clasificar(
      [ronda(1, "ana-bea 1, cris-dani 1"), ronda(2, "ana-cris ?, bea-dani ?")],
      cuatro,
      SUIZO(3)
    );
    const ana = fila(tabla, "ana");
    expect(ana).toMatchObject({ puntos: 1, jugadas: 1, victorias: 1 });
    // Su único rival es Bea (0 puntos): Cris, aún sin resultado, no entra en el BH.
    expect(ana.bh).toBe(0);
    expect(ana.sb).toBe(0);
    expect(fila(tabla, "cris").jugadas).toBe(1);
  });

  it("el descanso del impar vale un punto, pero no es partida jugada ni victoria", () => {
    const dani = fila(clasificar([ronda(1, "", "dani")], cuatro, SUIZO(3)), "dani");
    // Un punto (regla del club desde el 2026-12-06; antes, medio).
    expect(dani).toMatchObject({ puntos: 1, descansos: 1, jugadas: 0, victorias: 0 });
  });

  it("todos los inscritos salen en la tabla, aunque no hayan jugado, con su TPN", () => {
    const tabla = clasificar([], cuatro, SUIZO(3));
    expect(tabla).toHaveLength(4);
    expect(tabla.every((f) => f.puntos === 0)).toBe(true);
    expect(fila(tabla, "cris").tpn).toBe(3);
  });

  it("la lista de desempates, en palabras, para el pie de la tabla", () => {
    expect(DESEMPATES.suizo).toBe(
      "Desempates: Buchholz −1, Buchholz, encuentro directo, Sonneborn-Berger, victorias."
    );
    expect(DESEMPATES.liguilla).toBe("Desempates: encuentro directo, Sonneborn-Berger, victorias.");
  });
});

describe("Buchholz (Art. 8.1) y Buchholz −1 (Art. 14.1.1)", () => {
  it("BH suma los puntos finales de los rivales; BH-C1 quita el más bajo", () => {
    const rondas = [
      ronda(1, "ana-bea 1, cris-dani 1, eva-fran 0.5"),
      ronda(2, "ana-cris 0.5, bea-eva 1, dani-fran 0"),
      ronda(3, "ana-eva 1, bea-dani 1, cris-fran 1"),
    ];
    const tabla = clasificar(rondas, inscribir(["ana", "bea", "cris", "dani", "eva", "fran"]), SUIZO(3));
    // Ana (2,5): rivales Bea 2 + Cris 2,5 + Eva 0,5 = 5; se corta Eva (0,5).
    expect(fila(tabla, "ana")).toMatchObject({ puntos: 2.5, bh: 5, bhC1: 4.5 });
    // Cris (2,5): rivales Dani 0 + Ana 2,5 + Fran 1,5 = 4; se corta Dani (0).
    expect(fila(tabla, "cris")).toMatchObject({ puntos: 2.5, bh: 4, bhC1: 4 });
    expect(ordenCon(tabla, 2.5)).toEqual(["ana", "cris"]);
  });

  it("suizo: BH-C1 va antes que BH, y BH deshace lo que BH-C1 deja empatado (Art. 4.2)", () => {
    const rondas = [
      ronda(1, "a-x 1, y-c 0.5, e-b 1, d-f 0.5"),
      ronda(2, "x-b 1, d-y 0.5, a-f 1, c-e 1"),
    ];
    const tabla = clasificar(rondas, inscribir(["a", "b", "c", "d", "e", "f", "x", "y"]), SUIZO(2));
    // Con 1 punto: X (BH 2, C1 2), Y (BH 2,5, C1 1,5), E (BH 1,5, C1 1,5), D (BH 1,5, C1 1).
    expect(fila(tabla, "x")).toMatchObject({ bh: 2, bhC1: 2 });
    expect(fila(tabla, "y")).toMatchObject({ bh: 2.5, bhC1: 1.5 });
    expect(fila(tabla, "e")).toMatchObject({ bh: 1.5, bhC1: 1.5 });
    expect(fila(tabla, "d")).toMatchObject({ bh: 1.5, bhC1: 1 });
    // X delante de Y aunque Y tenga más BH; Y delante de E por BH.
    expect(ordenCon(tabla, 1)).toEqual(["x", "y", "e", "d"]);
  });

  it("suizo: BH va antes que el encuentro directo (Art. 6)", () => {
    const rondas = [
      ronda(1, "m-n 1, s1-w1 0, s2-f1 0, w2-f2 0"),
      ronda(2, "m-s1 1, n-w2 1, s2-f2 0, w1-f1 0"),
      ronda(3, "m-s2 0, n-w1 1, s1-w2 0, f1-f2 0.5"),
    ];
    const tabla = clasificar(
      rondas,
      inscribir(["m", "n", "s1", "s2", "w1", "w2", "f1", "f2"]),
      SUIZO(3)
    );
    // M ganó a N, pero empatan en BH-C1 (3) y N tiene más BH (4 contra 3).
    expect(fila(tabla, "m")).toMatchObject({ puntos: 2, bh: 3, bhC1: 3 });
    expect(fila(tabla, "n")).toMatchObject({ puntos: 2, bh: 4, bhC1: 3 });
    expect(ordenCon(tabla, 2)).toEqual(["n", "m"]);
  });
});

describe("El descanso en el suizo (Art. 16)", () => {
  // 5 jugadores, 3 rondas; descansan E, D y B (un bye por ronda).
  // Puntos (el descanso vale 1): A 3, E 3, C 1, B 1, D 1.
  const rondas = [
    ronda(1, "a-b 1, c-d 1", "e"),
    ronda(2, "a-c 1, e-b 1", "d"),
    ronda(3, "a-d 1, e-c 1", "b"),
  ];
  const cinco = inscribir(["a", "b", "c", "d", "e"]);

  it("16.3: a los rivales de quien descansó les cuentan sus puntos totales, bye incluido", () => {
    const tabla = clasificar(rondas, cinco, SUIZO(3));
    expect(fila(tabla, "b").puntos).toBe(1);
    expect(fila(tabla, "d").puntos).toBe(1);
    // A jugó contra B (1), C (1) y D (1).
    expect(fila(tabla, "a").bh).toBe(3);
  });

  it("16.4.2: en su propio BH el rival ficticio vale sus puntos con tope de 0,5 × rondas, y entra en el corte de BH-C1", () => {
    const tabla = clasificar(rondas, cinco, SUIZO(3));
    // E (3): ficticio min(3; 0,5 × 3 = 1,5) + B 1 + C 1 = 3,5. Se corta un 1.
    expect(fila(tabla, "e")).toMatchObject({ puntos: 3, bh: 3.5, bhC1: 2.5 });
    // D (1): C 1 + ficticio min(1; 1,5) = 1 + A 3 = 5. Se corta un 1.
    expect(fila(tabla, "d")).toMatchObject({ bh: 5, bhC1: 4 });
  });

  it("9.1 con 16.4: en el SB el rival ficticio cuenta sus puntos × lo que dio el bye (1)", () => {
    const tabla = clasificar(rondas, cinco, SUIZO(3));
    // E: 1 × ficticio 1,5 + 1 × B 1 + 1 × C 1 = 3,5.
    expect(fila(tabla, "e").sb).toBe(3.5);
    // D: 0 × C + 1 × ficticio 1 + 0 × A = 1.
    expect(fila(tabla, "d").sb).toBe(1);
  });

  it("Review Focus 4: con rondasTotales null, el tope del rival ficticio usa las rondas que hay", () => {
    // Con 5 rondas el tope sería 2,5: el ficticio de E vale min(3; 2,5) = 2,5.
    expect(fila(clasificar(rondas, cinco, SUIZO(5)), "e").bh).toBe(4.5);
    // Sin total conocido, se toman las 3 rondas que hay: tope 1,5.
    expect(fila(clasificar(rondas, cinco, SUIZO(null)), "e").bh).toBe(3.5);
  });
});

describe("Sonneborn-Berger (Art. 9.1) y la liguilla", () => {
  it("en la liguilla el descanso suma sus puntos pero no aporta SB, y no hay BH", () => {
    const rondas = [
      ronda(1, "a-b 1", "c"),
      ronda(2, "c-a 0", "b"),
      ronda(3, "b-c 1", "a"),
    ];
    const tres = inscribir(["a", "b", "c"]);
    const liguilla = clasificar(rondas, tres, LIGUILLA(3));
    const a = fila(liguilla, "a");
    // Con el descanso a 1: A 3, B 2, C 1.
    expect(a.puntos).toBe(3);
    // 1 × B 2 + 1 × C 1 = 3; el descanso no tiene rival.
    expect(a.sb).toBe(3);
    // C.07 Art. 8 (nota de 2026): nada de Buchholz en liguilla. Se deja a 0.
    expect(liguilla.every((f) => f.bh === 0 && f.bhC1 === 0)).toBe(true);
    // En un suizo, el mismo bye sí aportaría: 1 × min(3; 1,5) = 1,5 más.
    expect(fila(clasificar(rondas, tres, SUIZO(3)), "a").sb).toBe(4.5);
  });

  /*
   * Liguilla de los ejercicios oficiales de la FIDE: "C.07 2023 Tiebreak
   * exercises" (IA Mario Held, arbiters.fide.com), tabla 2.2, ejercicios 14 (SB) y
   * 26 (encuentro directo). TPN = número de la tabla en formato liguilla.
   *
   * Ajustes: (1) la ronda 4 Franck-Helene fue una incomparecencia de Franck; la
   * app no modela incomparecencias y en liguilla cuentan como partida jugada
   * (Art. 15.2), así que va como 0-1. Solo cambiaría el WON de Helene, que aquí no
   * decide nada. (2) Las reglas de 2026 no cambian el SB ni el DE en liguilla (los
   * cambios de 2026 son del Art. 16, que es del suizo, y la prohibición del BH).
   */
  const fide = {
    inscritos: inscribir(["alyx", "bruno", "charline", "david", "helene", "franck"]),
    rondas: [
      ronda(1, "alyx-franck 0.5, bruno-helene 1, charline-david 1"),
      ronda(2, "alyx-bruno 1, helene-charline 0, franck-david 1"),
      ronda(3, "charline-alyx 0, bruno-franck 1, david-helene 0.5"),
      ronda(4, "alyx-david 0, bruno-charline 0.5, franck-helene 0"),
      ronda(5, "helene-alyx 0, david-bruno 0, charline-franck 1"),
    ],
  };

  it("ejercicio FIDE 14: SB en liguilla (9.1)", () => {
    const tabla = clasificar(fide.rondas, fide.inscritos, LIGUILLA(5));
    expect(tabla.map((f) => [f.ficha, f.puntos, f.sb])).toEqual(
      expect.arrayContaining([
        ["alyx", 3.5, 9.25],
        ["bruno", 3.5, 6.25],
        ["charline", 3.5, 6.25],
        ["david", 1.5, 4.25],
        ["franck", 1.5, 3.25],
        ["helene", 1.5, 2.25],
      ])
    );
  });

  it("ejercicio FIDE 26: el encuentro directo va antes que el SB en liguilla (6.2)", () => {
    const tabla = clasificar(fide.rondas, fide.inscritos, LIGUILLA(5));
    // 3,5: Alyx ganó a los dos (DE 2). Bruno y Charline hicieron tablas: siguen
    // empatados en DE, en SB (6,25) y en victorias (3): decide el TPN.
    // 1,5: DE Helene 1,5, Franck 1, David 0,5 — al revés que el SB.
    expect(orden(tabla)).toEqual(["alyx", "bruno", "charline", "helene", "franck", "david"]);
  });
});

describe("Encuentro directo (Art. 6)", () => {
  it("6.3: en el suizo, si falta una partida pero uno queda primero pase lo que pase, va primero", () => {
    // P ganó a Q y a R; Q-R no se jugó. Los tres: 2 puntos, BH 10, BH-C1 8.
    // Separada: P 2; Q y R 0 (como mucho 1 si se jugara Q-R) → P primero.
    // Q y R no se enfrentaron: el DE no los separa; SB 5,5 los dos, WON 2, TPN.
    // Y eso aunque P tenga peor SB (4) y el peor TPN.
    const rondas = [
      ronda(1, "p-a 0, q-d 1, r-e 0, b-z1 1, g-z2 1"),
      ronda(2, "p-b 0, q-e 0, r-g 1, a-z1 1, d-z2 0.5"),
      ronda(3, "p-q 1, r-b 1, a-z2 1, g-z1 1, d-e 1"),
      ronda(4, "p-r 1, q-a 1, b-z2 1, d-z1 1, g-e 0.5"),
    ];
    const tabla = clasificar(
      rondas,
      inscribir(["q", "r", "a", "b", "d", "e", "g", "z1", "z2", "p"]),
      SUIZO(4)
    );
    expect(fila(tabla, "p")).toMatchObject({ bh: 10, bhC1: 8, sb: 4 });
    expect(fila(tabla, "q")).toMatchObject({ bh: 10, bhC1: 8, sb: 5.5 });
    expect(fila(tabla, "r")).toMatchObject({ bh: 10, bhC1: 8, sb: 5.5 });
    expect(ordenCon(tabla, 2)).toEqual(["p", "q", "r"]);
  });

  it("6.3: tras fijar a quien queda primero seguro, se vuelve a aplicar el Art. 6 a los que quedan", () => {
    // P, Q, R y T con 2 puntos, BH 9 y BH-C1 7. Entre ellos: P ganó a Q y a R,
    // Q ganó a T, Q-R y R-T tablas; P-T no se jugó. Separada: P 2, Q 1,5, R 1,
    // T 0,5 (como mucho 1,5). P queda primero seguro; Q no (T podría igualarle).
    // Entre Q, R y T sí se jugó todo: se vuelve a aplicar el 6 y salen Q, R, T,
    // al revés que el SB (R 5, T 4,75, Q 4,5) y que el TPN.
    const rondas = [
      ronda(1, "p-q 1, r-t 0.5, a-b 0.5, c-z1 1, d-z2 1, z3-z4 0.5"),
      ronda(2, "p-r 1, q-t 1, a-z1 1, b-z4 0.5, c-z2 1, d-z3 1"),
      ronda(3, "q-r 0.5, p-a 0, t-b 0.5, c-z3 0.5, d-z4 1, z1-z2 0.5"),
      ronda(4, "p-b 0, t-a 1, q-c 0.5, r-d 1, z2-z3 0.5, z4-z1 0.5"),
    ];
    const tabla = clasificar(
      rondas,
      inscribir(["t", "r", "q", "p", "a", "b", "c", "d", "z1", "z2", "z3", "z4"]),
      SUIZO(4)
    );
    for (const j of ["p", "q", "r", "t"]) {
      expect(fila(tabla, j)).toMatchObject({ puntos: 2, bh: 9, bhC1: 7 });
    }
    expect(["p", "q", "r", "t"].map((j) => fila(tabla, j).sb)).toEqual([4, 4.5, 5, 4.75]);
    expect(ordenCon(tabla, 2)).toEqual(["p", "q", "r", "t"]);
  });

  it("6.2: si la separada deja empates dentro, se vuelve a aplicar el Art. 6 a cada uno", () => {
    // Liguilla de 6: A, B, C y D con 3 puntos. Entre ellos: A 2, B 2, C 1, D 1.
    // Vuelta a aplicar: A ganó a B y C ganó a D. Sin ella, el SB (A=B 7,5, C=D 6)
    // y las victorias (3 todos) empatarían y el TPN pondría B, A, D, C.
    const rondas = [
      ronda(1, "a-b 1, c-f 1, d-e 1"),
      ronda(2, "a-c 1, b-e 1, d-f 1"),
      ronda(3, "a-d 0, b-c 1, e-f 0.5"),
      ronda(4, "b-d 1, a-f 1, c-e 1"),
      ronda(5, "c-d 1, a-e 0, b-f 0"),
    ];
    const tabla = clasificar(rondas, inscribir(["b", "a", "d", "c", "e", "f"]), LIGUILLA(5));
    expect(["a", "b", "c", "d"].map((j) => fila(tabla, j).sb)).toEqual([7.5, 7.5, 6, 6]);
    expect(orden(tabla)).toEqual(["a", "b", "c", "d", "e", "f"]);
  });

  it("6.2/6.3: si falta una partida y nadie queda primero seguro, el DE no decide", () => {
    // S ganó a G e hizo tablas con I; G-I no se jugó. Los tres: 2 puntos, BH 10,5,
    // BH-C1 8,5. Separada: S 1,5; I 0,5 (podría llegar a 1,5); G 0. S no queda sola
    // arriba pase lo que pase, así que manda el SB: G 6, I 5,25, S 4,5.
    const rondas = [
      ronda(1, "s-g 1, c-i 0, a-z1 1, z5-b 0.5, f1-z3 1, gx-z2 1, z4-h1 0.5"),
      ronda(2, "i-s 0.5, f1-g 0, z4-a 0.5, b-z1 1, gx-z3 1, c-z2 1, h1-z5 0.5"),
      ronda(3, "a-s 1, f1-i 1, h1-g 1, b-z2 1, gx-z1 1, c-z3 1, z4-z5 0.5"),
      ronda(4, "s-b 0.5, i-h1 0.5, gx-g 0, a-z2 1, f1-z4 1, c-z1 1, z3-z5 1"),
    ];
    const tabla = clasificar(
      rondas,
      inscribir(["s", "i", "g", "a", "b", "c", "f1", "gx", "h1", "z1", "z2", "z3", "z4", "z5"]),
      SUIZO(4)
    );
    for (const j of ["s", "i", "g"]) {
      expect(fila(tabla, j)).toMatchObject({ puntos: 2, bh: 10.5, bhC1: 8.5 });
    }
    expect([fila(tabla, "g").sb, fila(tabla, "i").sb, fila(tabla, "s").sb]).toEqual([6, 5.25, 4.5]);
    expect(ordenCon(tabla, 2)).toEqual(["g", "i", "s"]);
  });

  it("4.2: el DE se calcula dentro del subgrupo que sigue empatado tras BH-C1, no en todo el grupo de puntos", () => {
    // P, Q y W con 2 puntos y un ciclo: P ganó a Q, Q a W, W a P.
    // BH-C1 saca a W (8 contra 7,5). Entre P y Q (BH 9,5 los dos), el DE se
    // calcula SOLO entre ellos: P ganó → P delante, aunque Q tenga más SB (5 a 4,5).
    // Calculado sobre los tres, el ciclo daría 1-1-1 y Q pasaría por SB.
    const rondas = [
      ronda(1, "p-q 1, w-x3 0.5, x4-z1 1, x2-z2 1, x1-z3 1"),
      ronda(2, "q-w 1, p-x1 1, x3-z2 1, x4-z3 0.5, x2-z1 1"),
      ronda(3, "w-p 1, q-x2 1, z3-x3 0.5, x4-z2 1, z1-x1 0.5"),
      ronda(4, "x2-p 1, x1-q 1, x4-w 0.5, x3-z1 1, z2-z3 0.5"),
    ];
    const tabla = clasificar(
      rondas,
      inscribir(["q", "w", "p", "x1", "x2", "x3", "x4", "z1", "z2", "z3"]),
      SUIZO(4)
    );
    expect(fila(tabla, "w")).toMatchObject({ bh: 10, bhC1: 8 });
    expect(fila(tabla, "p")).toMatchObject({ bh: 9.5, bhC1: 7.5, sb: 4.5 });
    expect(fila(tabla, "q")).toMatchObject({ bh: 9.5, bhC1: 7.5, sb: 5 });
    expect(ordenCon(tabla, 2)).toEqual(["w", "p", "q"]);
  });
});

describe("Victorias (WON, Art. 7.2) y el final de la lista", () => {
  it("WON cuenta solo victorias en el tablero y decide tras DE y SB empatados", () => {
    // Liguilla de 4 donde todos acaban con 1,5, con DE completo e igualado y SB
    // 2,25 para todos. Ana solo hizo tablas: 0 victorias, última pese a su TPN 1.
    const rondas = [
      ronda(1, "ana-cris 0.5, bea-dani 1"),
      ronda(2, "dani-ana 0.5, cris-bea 1"),
      ronda(3, "ana-bea 0.5, cris-dani 0"),
    ];
    const tabla = clasificar(rondas, inscribir(["ana", "bea", "cris", "dani"]), LIGUILLA(3));
    expect(tabla.every((f) => f.puntos === 1.5 && f.sb === 2.25)).toBe(true);
    expect(fila(tabla, "ana").victorias).toBe(0);
    expect(orden(tabla)).toEqual(["bea", "cris", "dani", "ana"]);
  });

  it("suizo: SB antes que WON, y WON antes que TPN", () => {
    // Con 1 punto: J, K, U y V, todos con BH 2 y BH-C1 1,5, sin partidas entre ellos.
    // SB: K y U 1; J y V 0,5. WON: J y V 1; K y U 0.
    const rondas = [
      ronda(1, "j-a 1, k-c 0.5, b-u 0.5, d-v 1"),
      ronda(2, "b-j 1, d-k 0.5, a-u 0.5, v-c 1"),
    ];
    const tabla = clasificar(
      rondas,
      inscribir(["j", "v", "u", "k", "a", "b", "c", "d"]),
      SUIZO(2)
    );
    for (const j of ["j", "k", "u", "v"]) {
      expect(fila(tabla, j)).toMatchObject({ puntos: 1, bh: 2, bhC1: 1.5 });
    }
    expect([fila(tabla, "k").sb, fila(tabla, "u").sb]).toEqual([1, 1]);
    expect([fila(tabla, "j").sb, fila(tabla, "v").sb]).toEqual([0.5, 0.5]);
    // SB parte en {K, U} y {J, V}; dentro, WON empata y decide el TPN.
    expect(ordenCon(tabla, 1)).toEqual(["u", "k", "j", "v"]);
  });

  it("Art. 7.8: el TPN manda sobre el ELO cuando todo lo demás empata", () => {
    const inscritos = [
      { ficha: "ana", eloInicial: 1500, tpn: 1 },
      { ficha: "bea", eloInicial: 2200, tpn: 2 },
    ];
    expect(orden(clasificar([], inscritos, SUIZO(5)))).toEqual(["ana", "bea"]);
  });

  it("sin TPN (torneos viejos): ELO de partida y luego ficha", () => {
    const inscritos = [
      { ficha: "cris", eloInicial: 1800 },
      { ficha: "bea", eloInicial: 1900, tpn: null },
      { ficha: "ana", eloInicial: 1800 },
    ];
    expect(orden(clasificar([], inscritos, LIGUILLA(null)))).toEqual(["bea", "ana", "cris"]);
    expect(fila(clasificar([], inscritos, LIGUILLA(null)), "ana").tpn).toBeNull();
  });

  it("es determinista y no depende del orden de los inscritos", () => {
    const rondas = [
      ronda(1, "a-x 1, y-c 0.5, e-b 1, d-f 0.5"),
      ronda(2, "x-b 1, d-y 0.5, a-f 1, c-e 1"),
    ];
    const inscritos = inscribir(["a", "b", "c", "d", "e", "f", "x", "y"]);
    const tabla = clasificar(rondas, inscritos, SUIZO(2));
    expect(clasificar(rondas, [...inscritos].reverse(), SUIZO(2))).toEqual(tabla);
  });
});

describe("rondaCompleta", () => {
  it("solo cuando todas las partidas tienen resultado", () => {
    expect(rondaCompleta(ronda(1, "a-b 1, c-d ?"))).toBe(false);
    expect(rondaCompleta(ronda(1, "a-b 1"))).toBe(true);
  });

  it("una ronda de solo descanso está completa", () => {
    expect(rondaCompleta({ numero: 1, descansa: "a", emparejamientos: [] })).toBe(true);
  });
});

/*
 * Rondas no jugadas (migración 0060, C.07 Art. 16). Valores calculados a mano:
 * R1: a-b 1, c-d ½. R2: a-c gana a porque c no vino; b-d 0. R3: c pide descanso
 * (última ronda: vale 0), a-d ½, b descansa (impar, ½).
 *   Puntos: a 2,5 · d 2 · b 0,5 · c 0,5. Ajustados para los rivales (16.3): c cuenta su
 *   descanso pedido de la última ronda como tablas → 1; los demás, sus puntos.
 *   a: BH = b 0,5 + ficticio min(2,5; c ajustado 1) + d 2 = 3,5; sin VUR → C1 corta 0,5 = 3.
 *      SB = 0,5·1 + 1·1 + 2·0,5 = 2,5. WON 1 (la incomparecencia no es victoria en el tablero).
 *   c: BH = d 2 + ficticio min(0,5; a 2,5) + ficticio min(0,5; 1,5) = 3; C1 corta la
 *      VUR más baja (0,5) = 2,5. SB = 2·0,5 = 1.
 *   b: BH = a 2,5 + d 2 + ficticio 0,5 = 5; C1 = 4,5. Empata a 0,5 con c y va delante.
 *   d: BH = c ajustado 1 + b 0,5 + a 2,5 = 4; C1 = 3,5. SB = 0,5 + 0,5 + 1,25 = 2,25.
 */
describe("rondas no jugadas (Art. 16): incomparecencias y descansos pedidos", () => {
  const rondasNoJugadas: RondaJugada[] = [
    {
      numero: 1,
      descansa: null,
      emparejamientos: [
        { blancas: "a", negras: "b", resultado: "1" },
        { blancas: "c", negras: "d", resultado: "0.5" },
      ],
    },
    {
      numero: 2,
      descansa: null,
      emparejamientos: [
        { blancas: "a", negras: "c", resultado: "1", incomparecencia: "negras" },
        { blancas: "b", negras: "d", resultado: "0" },
      ],
    },
    {
      numero: 3,
      descansa: "b",
      emparejamientos: [{ blancas: "a", negras: "d", resultado: "0.5" }],
    },
  ];
  const inscritosNJ = ["a", "b", "c", "d"].map((ficha, i) => ({ ficha, eloInicial: 1000, tpn: i + 1 }));
  const tabla = clasificar(rondasNoJugadas, inscritosNJ, {
    sistema: "suizo",
    rondasTotales: 3,
    pedidos: [{ ficha: "c", ronda: 3 }],
    regla: { medioPunto: 2, finalesSinBye: 1 },
  });
  const de = (f: string) => tabla.find((x) => x.ficha === f)!;

  it("orden y puntos", () => {
    expect(tabla.map((f) => f.ficha)).toEqual(["a", "d", "b", "c"]);
    // B descansa en la ronda 3 (el impar): 1 punto.
    expect([de("a").puntos, de("d").puntos, de("b").puntos, de("c").puntos]).toEqual([2.5, 2, 1, 0.5]);
  });

  it("la incomparecencia no es partida jugada ni victoria en el tablero (WON)", () => {
    expect(de("a").jugadas).toBe(2);
    expect(de("a").victorias).toBe(1);
    expect(de("c").jugadas).toBe(1);
  });

  it("Buchholz, Buchholz −1 y Sonneborn-Berger con rival ficticio y puntos ajustados", () => {
    // Ajustados (16.3): C 1 (su pedido de la última ronda cuenta como tablas); el resto, sus puntos.
    // A: B 1 + ficticio min(2,5; C 1) + D 2 = 4; corte 1; SB 1 + 1 + 2 × ½ = 3.
    expect([de("a").bh, de("a").bhC1, de("a").sb]).toEqual([4, 3, 3]);
    expect([de("c").bh, de("c").bhC1, de("c").sb]).toEqual([3, 2.5, 1]);
    // B: A 2,5 + D 2 + ficticio min(1; 1,5) = 5,5; corte 1.
    expect([de("b").bh, de("b").bhC1]).toEqual([5.5, 4.5]);
    // D: C 1 + B 1 + A 2,5 = 4,5; corte 1; SB ½ × 1 + 1 × 1 + ½ × 2,5 = 2,75.
    expect([de("d").bh, de("d").bhC1, de("d").sb]).toEqual([4.5, 3.5, 2.75]);
  });

  it("un descanso pedido dentro del cupo y fuera de las rondas finales vale ½", () => {
    const t = clasificar(rondasNoJugadas, inscritosNJ, {
      sistema: "suizo",
      rondasTotales: 5,
      pedidos: [{ ficha: "c", ronda: 3 }],
      regla: { medioPunto: 2, finalesSinBye: 1 },
    });
    expect(t.find((x) => x.ficha === "c")!.puntos).toBe(1);
  });

  it("marca a los retirados", () => {
    const t = clasificar(rondasNoJugadas, [...inscritosNJ.slice(0, 3), { ficha: "d", eloInicial: 1000, tpn: 4, retiradoDesde: 4 }], {
      sistema: "suizo",
      rondasTotales: 3,
    });
    expect(t.find((x) => x.ficha === "d")!.retirado).toBe(true);
    expect(t.find((x) => x.ficha === "a")!.retirado).toBe(false);
  });
});

/**
 * LA CLASIFICACIÓN TRAS UNA RONDA PASADA (auditoría del 2026-12-07): se calculaba con los
 * inscritos de AHORA. Quien se retiró en la ronda 3 salía como retirado en la tabla de la
 * ronda 1, y quien entró en la ronda 3 salía con 0 puntos en ella, cuando aún no jugaba.
 */
describe("inscritosTrasRonda", () => {
  const ins = [
    { ficha: "a", eloInicial: 1500 },
    { ficha: "d", eloInicial: 1500, retiradoDesde: 3 },
    { ficha: "e", eloInicial: 1500, entraEnRonda: 3 },
    { ficha: "f", eloInicial: 1500, retiradoDesde: 2 },
  ];

  it("tras la ronda 1: sin el que entró después y sin la chapa de quien se retiró después", () => {
    const r = inscritosTrasRonda(ins, 1);
    expect(r.map((i) => i.ficha)).toEqual(["a", "d", "f"]);
    expect(r.find((i) => i.ficha === "d")?.retiradoDesde ?? null).toBeNull();
    expect(r.find((i) => i.ficha === "f")?.retiradoDesde ?? null).toBeNull();
  });

  it("tras la ronda 2: el retirado desde la 2 ya sale retirado", () => {
    const r = inscritosTrasRonda(ins, 2);
    expect(r.find((i) => i.ficha === "f")?.retiradoDesde).toBe(2);
    expect(r.find((i) => i.ficha === "d")?.retiradoDesde ?? null).toBeNull();
  });

  it("tras la ronda 3: todos como ahora", () => {
    expect(inscritosTrasRonda(ins, 3)).toEqual(ins);
  });

  it("clasificar con ellos no pinta al tardío ni la chapa de retirado", () => {
    const tabla = clasificar([], inscritosTrasRonda(ins, 1), { sistema: "suizo", rondasTotales: 5 });
    expect(tabla.map((f) => f.ficha).sort()).toEqual(["a", "d", "f"]);
    expect(tabla.every((f) => !f.retirado)).toBe(true);
  });
});
