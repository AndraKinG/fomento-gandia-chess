import { describe, expect, it } from "vitest";
import { conjuntosMdp, intercambios, transposiciones } from "./candidatos";

const rango = (desde: number, hasta: number) =>
  Array.from({ length: hasta - desde + 1 }, (_, i) => desde + i);

/** Los primeros `n` elementos de un generador, sin recorrer el resto. */
function primeros<T>(g: Generator<T>, n: number): T[] {
  const out: T[] = [];
  for (const x of g) {
    out.push(x);
    if (out.length >= n) break;
  }
  return out;
}

// Un intercambio se describe por lo que se mueve: qué BSN bajan de S1 a S2 y
// cuáles suben de S2 a S1 respecto de los S1 y S2 ORIGINALES.
function movidos(s1Original: number[], r: { s1: number[]; s2: number[] }) {
  const bajan = s1Original.filter((b) => !r.s1.includes(b));
  const suben = r.s1.filter((b) => !s1Original.includes(b));
  return `${bajan.join("+")}<->${suben.join("+")}`;
}

describe("transposiciones (Art. 4.2)", () => {
  it("homogéneo de 11 (S1 = 1..5, S2 = 6..11): 720 y en el orden del ejemplo FIDE", () => {
    const todas = [...transposiciones(rango(6, 11), 5)];
    expect(todas).toHaveLength(720);
    const prefijo = (t: number[]) => t.slice(0, 5).join("-");
    // Las secuencias que escribe el propio 4.2.2. OJO: el texto FIDE (versión
    // 2026) pone de tercera "6-7-8-10-11", pero eso choca con su propia regla
    // (orden lexicográfico de los N1 primeros) y con su propia cuenta de 720:
    // "6-7-8-10-9" es una transposición distinta (deja fuera al 11, no al 9) y
    // va antes. Manda la regla; el ejemplo se sigue cumpliendo en el resto de
    // puntos que da (6-11-10-9-8 cierra las del 6, 7-6-8-9-10 abre las del 7,
    // 11-10-9-8-7 es la última).
    expect(todas.slice(0, 4).map(prefijo)).toEqual([
      "6-7-8-9-10",
      "6-7-8-9-11",
      "6-7-8-10-9",
      "6-7-8-10-11",
    ]);
    expect(prefijo(todas[119])).toBe("6-11-10-9-8");
    expect(prefijo(todas[120])).toBe("7-6-8-9-10");
    expect(prefijo(todas[719])).toBe("11-10-9-8-7");
  });

  it("la primera es la identidad y la cola va ordenada", () => {
    const [a, b] = primeros(transposiciones(rango(6, 11), 5), 2);
    expect(a).toEqual([6, 7, 8, 9, 10, 11]);
    expect(b).toEqual([6, 7, 8, 9, 11, 10]);
  });

  it("heterogéneo con 2 MDP (S1 = 2, S2 = 3..11): 72 y en el orden del ejemplo FIDE", () => {
    const todas = [...transposiciones(rango(3, 11), 2)];
    expect(todas).toHaveLength(72);
    const prefijo = (t: number[]) => t.slice(0, 2).join("-");
    expect(todas.slice(0, 3).map(prefijo)).toEqual(["3-4", "3-5", "3-6"]);
    expect(prefijo(todas[7])).toBe("3-11");
    expect(todas.slice(8, 10).map(prefijo)).toEqual(["4-3", "4-5"]);
    expect(prefijo(todas[71])).toBe("11-10");
  });

  it("no repite prefijos y cada transposición es una ordenación completa de S2", () => {
    const todas = [...transposiciones([4, 5, 6, 7], 2)];
    expect(new Set(todas.map((t) => t.slice(0, 2).join("-"))).size).toBe(todas.length);
    for (const t of todas) expect([...t].sort((x, y) => x - y)).toEqual([4, 5, 6, 7]);
  });

  it("ordena S2 si llega desordenado", () => {
    const [a] = primeros(transposiciones([9, 7, 8], 1), 1);
    expect(a).toEqual([7, 8, 9]);
  });

  it("es perezoso: con S2 de 20 da las primeras sin enumerar 20!", () => {
    const tres = primeros(transposiciones(rango(21, 40), 20), 3);
    expect(tres[0]).toEqual(rango(21, 40));
    expect(tres[1].slice(-2)).toEqual([40, 39]);
  });
});

describe("intercambios (Art. 4.3)", () => {
  it("S1 = 1..4, S2 = 5..8: el primero cambia solo el 4 por el 5, y se reordena", () => {
    const [primero] = primeros(intercambios(rango(1, 4), rango(5, 8)), 1);
    expect(primero).toEqual({ s1: [1, 2, 3, 5], s2: [4, 6, 7, 8] });
  });

  it("todos los simples van antes que los dobles, y estos antes que los triples", () => {
    const s1 = rango(1, 4);
    const tamaños = [...intercambios(s1, rango(5, 9))].map(
      (r) => r.s1.filter((b) => !s1.includes(b)).length,
    );
    for (let i = 1; i < tamaños.length; i++) expect(tamaños[i]).toBeGreaterThanOrEqual(tamaños[i - 1]);
    expect(tamaños[0]).toBe(1);
  });

  it("los da todos: C(n1+n2, n1) − 1 (todos menos no cambiar nada)", () => {
    // C(9,4) = 126.
    expect([...intercambios(rango(1, 4), rango(5, 9))]).toHaveLength(125);
  });

  it("simples con S1 = 1..5 y S2 = 6..10: por diferencia de sumas y luego por el BSN de S1 más alto", () => {
    const s1 = rango(1, 5);
    const simples = primeros(intercambios(s1, rango(6, 10)), 10).map((r) => movidos(s1, r));
    // Derivado de 4.3.2: diferencia 1; 2; 3; 4 (dentro, primero el BSN de S1 más alto).
    expect(simples).toEqual([
      "5<->6",
      "5<->7", "4<->6",
      "5<->8", "4<->7", "3<->6",
      "5<->9", "4<->8", "3<->7", "2<->6",
    ]);
  });

  describe("los ejemplos del propio 4.3.2 (grupo de 11: S1 = 1..5, S2 = 6..11)", () => {
    const s1 = rango(1, 5);
    const orden = [...intercambios(s1, rango(6, 11))].map((r) => movidos(s1, r));
    const pos = (bajan: number[], suben: number[]) => {
      const clave = `${bajan.join("+")}<->${suben.join("+")}`;
      const i = orden.indexOf(clave);
      expect(i, clave).toBeGreaterThanOrEqual(0);
      return i;
    };

    it("criterio 1: uno mejor que dos", () => {
      expect(pos([1], [10])).toBeLessThan(pos([4, 5], [6, 7]));
    });
    it("criterio 2: 6 por 4 mejor que 8 por 5; 8+6 por 4+3 mejor que 9+8 por 5+4", () => {
      expect(pos([4], [6])).toBeLessThan(pos([5], [8]));
      expect(pos([3, 4], [6, 8])).toBeLessThan(pos([4, 5], [8, 9]));
    });
    it("criterio 3: bajar el 5 mejor que el 4; 5-2 mejor que 4-3; 5-4-1 mejor que 5-3-2", () => {
      expect(pos([5], [7])).toBeLessThan(pos([4], [6]));
      expect(pos([2, 5], [7, 9])).toBeLessThan(pos([3, 4], [7, 9]));
      expect(pos([1, 4, 5], [6, 7, 10])).toBeLessThan(pos([2, 3, 5], [6, 7, 10]));
    });
    it("criterio 4: subir el 6 mejor que el 7; 6-9 mejor que 7-8; 6-7-10 mejor que 6-8-9", () => {
      expect(pos([5], [6])).toBeLessThan(pos([5], [7]));
      expect(pos([4, 5], [6, 9])).toBeLessThan(pos([4, 5], [7, 8]));
      expect(pos([3, 4, 5], [6, 7, 10])).toBeLessThan(pos([3, 4, 5], [6, 8, 9]));
    });
  });

  it("coincide con una ordenación de referencia hecha a mano con las cuatro claves", () => {
    const s1 = rango(1, 4);
    const s2 = rango(5, 10);
    const obtenido = [...intercambios(s1, s2)].map((r) => movidos(s1, r));

    const subconjuntos = (xs: number[]): number[][] =>
      xs.reduce<number[][]>((acc, x) => acc.concat(acc.map((a) => [...a, x])), [[]]);
    const suma = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
    const desc = (xs: number[]) => [...xs].sort((a, b) => b - a);
    const lex = (a: number[], b: number[]) => {
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
      return 0;
    };
    const todos: { bajan: number[]; suben: number[] }[] = [];
    for (const bajan of subconjuntos(s1))
      for (const suben of subconjuntos(s2))
        if (bajan.length > 0 && bajan.length === suben.length) todos.push({ bajan, suben });
    todos.sort(
      (a, b) =>
        a.bajan.length - b.bajan.length ||
        suma(a.suben) - suma(a.bajan) - (suma(b.suben) - suma(b.bajan)) ||
        -lex(desc(a.bajan), desc(b.bajan)) ||
        lex(a.suben, b.suben),
    );
    expect(obtenido).toEqual(todos.map((t) => `${t.bajan.join("+")}<->${t.suben.join("+")}`));
  });

  it("es perezoso: con 15 y 15 da los primeros sin construir los de tamaño grande", () => {
    const [a, b] = primeros(intercambios(rango(1, 15), rango(16, 30)), 2);
    expect(movidos(rango(1, 15), a)).toBe("15<->16");
    expect(movidos(rango(1, 15), b)).toBe("15<->17");
  });

  it("un S1 que no va entero por delante de S2 es un error de quien llama", () => {
    expect(() => [...intercambios([1, 6], [2, 3])]).toThrow();
  });
});

describe("conjuntosMdp (Art. 4.4)", () => {
  it("por el BSN diferente más pequeño: orden lexicográfico de los conjuntos", () => {
    expect([...conjuntosMdp([1, 2, 3, 4], 2)]).toEqual([
      [1, 2], [1, 3], [1, 4], [2, 3], [2, 4], [3, 4],
    ]);
  });
  it("M1 = 3 de 4", () => {
    expect([...conjuntosMdp([4, 3, 2, 1], 3)]).toEqual([
      [1, 2, 3], [1, 2, 4], [1, 3, 4], [2, 3, 4],
    ]);
  });
  it("M1 = 0 da el conjunto vacío una vez; M1 mayor que los MDP no da ninguno", () => {
    expect([...conjuntosMdp([1, 2], 0)]).toEqual([[]]);
    expect([...conjuntosMdp([1, 2], 3)]).toEqual([]);
  });
});
