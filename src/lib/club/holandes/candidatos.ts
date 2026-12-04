/**
 * Generadores de candidatos del sistema holandés (FIDE C.04.3, Art. 4.2–4.4).
 *
 * El procesado de un grupo (Art. 3.6–3.7) prueba candidatos uno tras otro y
 * se queda con el primero que cumple; por eso aquí lo único que importa es el
 * ORDEN, que es el del reglamento. Todo trabaja sobre BSN (números de 1 en
 * adelante dentro del grupo o del resto, Art. 4.1) y son generadores
 * perezosos: quien llama suele parar pronto, y enumerarlo todo de antemano
 * sería inviable (las transposiciones de un S2 de 10 ya son 3,6 millones).
 */

const asc = (xs: number[]) => [...xs].sort((a, b) => a - b);
const suma = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** Combinaciones de `k` elementos de `xs`, en orden lexicográfico de posiciones. */
function* combinaciones(xs: number[], k: number, desde = 0, acc: number[] = []): Generator<number[]> {
  if (acc.length === k) {
    yield [...acc];
    return;
  }
  // Si no quedan bastantes elementos para completar, no hay nada que dar.
  for (let i = desde; i <= xs.length - (k - acc.length); i++) {
    acc.push(xs[i]);
    yield* combinaciones(xs, k, i + 1, acc);
    acc.pop();
  }
}

/**
 * Transposiciones de S2 (Art. 4.2): ordenaciones de S2 ordenadas por el valor
 * lexicográfico de sus primeros `n1` BSN (los que se enfrentan a S1).
 *
 * Dos ordenaciones con el mismo prefijo dan los mismos emparejamientos S1↔S2:
 * la cola no juega contra S1 (en el grupo se queda para el resto). Por eso
 * cada prefijo sale una sola vez, con la cola en orden ascendente, que es la
 * primera ordenación de ese prefijo. Con S2 = 6..11 y N1 = 5 salen las 720 del
 * ejemplo del reglamento; la primera es la identidad.
 */
export function* transposiciones(s2: number[], n1: number): Generator<number[]> {
  const ordenado = asc(s2);
  const k = Math.max(0, Math.min(n1, ordenado.length));
  yield* prefijos(ordenado, k, []);
}

function* prefijos(resto: number[], k: number, prefijo: number[]): Generator<number[]> {
  if (k === 0) {
    // `resto` se mantiene ascendente: quitar un elemento no desordena.
    yield [...prefijo, ...resto];
    return;
  }
  for (let i = 0; i < resto.length; i++) {
    prefijo.push(resto[i]);
    yield* prefijos([...resto.slice(0, i), ...resto.slice(i + 1)], k - 1, prefijo);
    prefijo.pop();
  }
}

/**
 * Intercambios de residentes (Art. 4.3) entre el S1 y el S2 ORIGINALES, en el
 * orden de 4.3.2:
 *  1. menos BSN intercambiados (todos los de 1 por 1, luego los de 2 por 2…);
 *  2. menor diferencia entre la suma de lo que sube de S2 a S1 y la de lo que
 *     baja de S1 a S2;
 *  3. el mayor BSN diferente entre los que bajan de S1;
 *  4. el menor BSN diferente entre los que suben de S2.
 * Cada resultado trae el nuevo S1 y el nuevo S2 ya reordenados por BSN
 * (Art. 3.6.1, que manda reordenar según el 1.2).
 *
 * "Mayor BSN diferente" entre dos conjuntos del mismo tamaño equivale a
 * compararlos ordenados de mayor a menor, elemento a elemento: el primero en
 * que difieren es el mayor de la diferencia simétrica (los ejemplos del
 * reglamento, 5-4-1 antes que 5-3-2, lo confirman). Igual para el criterio 4
 * con el orden ascendente (6-7-10 antes que 6-8-9). Con eso las cuatro claves
 * ya no dejan empates: dos intercambios que empatan en 3 y 4 mueven los mismos
 * BSN, son el mismo.
 *
 * Exige que todo S1 vaya por delante de S2 (así salen siempre del Art. 3.2:
 * S1 son los primeros del grupo o del resto). Gracias a eso la diferencia de
 * sumas es siempre positiva y no hace falta valor absoluto; si no se cumpliera
 * el orden saldría mal sin avisar, así que se lanza un error.
 */
export function* intercambios(
  s1: number[],
  s2: number[],
): Generator<{ s1: number[]; s2: number[] }> {
  const a = asc(s1);
  const b = asc(s2);
  if (a.length > 0 && b.length > 0 && a[a.length - 1] >= b[0]) {
    throw new Error("intercambios: el S1 original debe ir entero por delante de S2 (Art. 3.2)");
  }

  for (let k = 1; k <= Math.min(a.length, b.length); k++) {
    // Lo que baja de S1, ya en el orden del criterio 3: combinar sobre S1
    // descendente da los conjuntos de mayor a menor, comparados desde arriba.
    const bajan = [...combinaciones([...a].reverse(), k)];
    // Lo que sube de S2, por suma (criterio 2) y, a igual suma, por el
    // criterio 4 (lexicográfico ascendente). `sort` es estable en JS, y las
    // combinaciones ya salen en ese orden lexicográfico.
    const suben = [...combinaciones(b, k)]
      .map((c) => ({ c, s: suma(c) }))
      .sort((x, y) => x.s - y.s);
    const sumaBajan = bajan.map(suma);

    // Mezcla perezosa: para cada conjunto que baja, sus parejas salen por
    // diferencia creciente (las que suben están ordenadas por suma). Un montón
    // con una entrada por conjunto que baja da el orden global por
    // (diferencia, criterio 3, criterio 4) sin construir todos los pares.
    const monton = new Monton();
    for (let i = 0; i < bajan.length; i++) monton.meter({ d: suben[0].s - sumaBajan[i], i, j: 0 });

    while (monton.tamaño > 0) {
      const { i, j } = monton.sacar();
      const baja = bajan[i];
      const sube = suben[j].c;
      yield {
        s1: asc([...a.filter((x) => !baja.includes(x)), ...sube]),
        s2: asc([...b.filter((x) => !sube.includes(x)), ...baja]),
      };
      if (j + 1 < suben.length) monton.meter({ d: suben[j + 1].s - sumaBajan[i], i, j: j + 1 });
    }
  }
}

type Entrada = { d: number; i: number; j: number };

const antes = (x: Entrada, y: Entrada) => x.d - y.d || x.i - y.i || x.j - y.j;

/** Montón binario mínimo por (diferencia, posición del que baja, posición del que sube). */
class Monton {
  private datos: Entrada[] = [];
  get tamaño() {
    return this.datos.length;
  }
  meter(e: Entrada) {
    const h = this.datos;
    h.push(e);
    let n = h.length - 1;
    while (n > 0) {
      const p = (n - 1) >> 1;
      if (antes(h[n], h[p]) >= 0) break;
      [h[n], h[p]] = [h[p], h[n]];
      n = p;
    }
  }
  sacar(): Entrada {
    const h = this.datos;
    const cima = h[0];
    const ultimo = h.pop()!;
    if (h.length > 0) {
      h[0] = ultimo;
      let n = 0;
      for (;;) {
        const l = 2 * n + 1;
        const r = l + 1;
        let m = n;
        if (l < h.length && antes(h[l], h[m]) < 0) m = l;
        if (r < h.length && antes(h[r], h[m]) < 0) m = r;
        if (m === n) break;
        [h[n], h[m]] = [h[m], h[n]];
        n = m;
      }
    }
    return cima;
  }
}

/**
 * Conjuntos de `m1` MDP emparejables (Art. 4.4.2), ordenados por su BSN
 * diferente más pequeño: entre dos conjuntos manda el que tiene el menor BSN
 * que el otro no tiene, que es el orden lexicográfico de los conjuntos
 * ordenados de menor a mayor. Si el que se queda fuera (el Limbo) cumple el
 * C7 lo decide quien llama (4.4.1); esto solo ordena.
 */
export function* conjuntosMdp(mdps: number[], m1: number): Generator<number[]> {
  if (m1 < 0 || m1 > mdps.length) return;
  yield* combinaciones(asc(mdps), m1);
}
