/**
 * Vectores de calidad y problema de asignación con costes vectoriales.
 *
 * Los criterios del holandés no se suman en una sola cifra: se comparan en
 * orden de prioridad (lexicográfico). Los vectores de enteros con ese orden
 * forman un grupo abeliano ordenado (se suman, se restan y se comparan), y
 * el método húngaro solo necesita eso; así encuentra la asignación de coste
 * mínimo "criterio a criterio" sin tener que convertir el vector en un número
 * gigante. Módulo puro.
 */

export type Vec = number[];

/** < 0 si a va antes que b en orden lexicográfico, 0 si son iguales. */
export function comparar(a: Vec, b: Vec): number {
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

export function sumar(a: Vec, b: Vec): Vec {
  return a.map((x, i) => x + b[i]);
}

export function cero(ancho: number): Vec {
  return new Array<number>(ancho).fill(0);
}

/**
 * Asignación de coste mínimo (lexicográfico) de `filas` filas a columnas
 * distintas, con filas ≤ columnas: método húngaro con potenciales, O(f·c²)
 * operaciones de vector. Devuelve el coste total y la columna de cada fila;
 * las columnas que sobran quedan sin asignar.
 *
 * Los vectores van en arrays planos (posición × ancho) y se operan en el
 * sitio: con objetos nuevos en cada resta era varias veces más lento, y esto
 * se llama miles de veces por ronda.
 */
export function asignacionMinima(
  filas: number,
  columnas: number,
  coste: (i: number, j: number) => Vec,
  ancho: number
): { total: Vec; columna: number[] } {
  if (filas === 0) return { total: cero(ancho), columna: [] };
  if (filas > columnas) throw new Error("asignacionMinima: más filas que columnas");
  const W = ancho;

  // Índices desde 1; la columna 0 es ficticia (la del algoritmo clásico).
  const c = new Float64Array(filas * columnas * W);
  for (let i = 0; i < filas; i++)
    for (let j = 0; j < columnas; j++) {
      const v = coste(i, j);
      const o = (i * columnas + j) * W;
      for (let k = 0; k < W; k++) c[o + k] = v[k];
    }
  const u = new Float64Array((filas + 1) * W);
  const v = new Float64Array((columnas + 1) * W);
  const minv = new Float64Array((columnas + 1) * W);
  const delta = new Float64Array(W);
  const cur = new Float64Array(W);
  const p = new Int32Array(columnas + 1);
  const via = new Int32Array(columnas + 1);
  const usada = new Uint8Array(columnas + 1);
  // minv "infinito": los costes son finitos, así que tras la primera pasada
  // por las columnas libres todas tienen ya un valor.
  const conValor = new Uint8Array(columnas + 1);

  /** cur < minv[j] */
  const menorQueMinv = (j: number) => {
    const o = j * W;
    for (let k = 0; k < W; k++) {
      const d = cur[k] - minv[o + k];
      if (d !== 0) return d < 0;
    }
    return false;
  };
  /** minv[j] < delta */
  const minvMenorQueDelta = (j: number) => {
    const o = j * W;
    for (let k = 0; k < W; k++) {
      const d = minv[o + k] - delta[k];
      if (d !== 0) return d < 0;
    }
    return false;
  };

  for (let i = 1; i <= filas; i++) {
    p[0] = i;
    let j0 = 0;
    usada.fill(0);
    conValor.fill(0);
    do {
      usada[j0] = 1;
      const i0 = p[j0];
      let j1 = -1;
      const oc = (i0 - 1) * columnas * W;
      const ou = i0 * W;
      for (let j = 1; j <= columnas; j++) {
        if (usada[j]) continue;
        const occ = oc + (j - 1) * W;
        const ov = j * W;
        for (let k = 0; k < W; k++) cur[k] = c[occ + k] - u[ou + k] - v[ov + k];
        if (!conValor[j] || menorQueMinv(j)) {
          minv.set(cur, j * W);
          conValor[j] = 1;
          via[j] = j0;
        }
        if (j1 === -1 || minvMenorQueDelta(j)) {
          delta.set(minv.subarray(j * W, j * W + W));
          j1 = j;
        }
      }
      for (let j = 0; j <= columnas; j++) {
        const o = j * W;
        if (usada[j]) {
          const opu = p[j] * W;
          for (let k = 0; k < W; k++) {
            u[opu + k] += delta[k];
            v[o + k] -= delta[k];
          }
        } else {
          for (let k = 0; k < W; k++) minv[o + k] -= delta[k];
        }
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do {
      const j1 = via[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0 !== 0);
  }

  const columna = new Array<number>(filas).fill(-1);
  for (let j = 1; j <= columnas; j++) if (p[j] !== 0) columna[p[j] - 1] = j - 1;
  const total = cero(W);
  for (let i = 0; i < filas; i++) {
    const o = (i * columnas + columna[i]) * W;
    for (let k = 0; k < W; k++) total[k] += c[o + k];
  }
  return { total, columna };
}
