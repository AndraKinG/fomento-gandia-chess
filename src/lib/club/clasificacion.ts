/**
 * Clasificación de un torneo interno.
 *
 * Módulo puro. Calcula puntos y desempates a partir de los emparejamientos con
 * resultado, y deja la tabla ordenada según la C.07 de la FIDE (vigente desde el
 * 1-mar-2026, https://handbook.fide.com/chapter/TieBreakRegulations032026), con la
 * lista de desempates que eligió el propietario:
 *
 * - **Suizo:** puntos → BH-C1 → BH → encuentro directo → SB → WON → TPN.
 * - **Liguilla:** puntos → encuentro directo → SB → WON → TPN. Sin Buchholz: la
 *   nota de 2026 del Art. 8 lo prohíbe en liguillas.
 * - Si no hay TPN (torneos de antes de la 0058), el último criterio es el ELO de
 *   partida y luego la ficha, para que el orden sea siempre determinista.
 */

export type Resultado = "1" | "0.5" | "0";

export type EmparejamientoJugado = {
  blancas: string;
  negras: string;
  /** null si la partida aún no se ha jugado. */
  resultado: Resultado | null;
};

export type RondaJugada = {
  numero: number;
  emparejamientos: EmparejamientoJugado[];
  /** Quien descansó esa ronda, si hubo impares. */
  descansa: string | null;
};

export type OpcionesClasificacion = {
  sistema: "suizo" | "liguilla";
  /** Rondas previstas. null si no se sabe: entonces se usan las rondas que hay. */
  rondasTotales: number | null;
};

export type FilaClasificacion = {
  ficha: string;
  puntos: number;
  /** Partidas con resultado. Los descansos no cuentan como jugadas. */
  jugadas: number;
  /** Victorias en el tablero (WON, Art. 7.2). El descanso no es victoria. */
  victorias: number;
  tablas: number;
  derrotas: number;
  /** Descansos, que puntúan pero no son partidas. */
  descansos: number;
  /** Buchholz −1 (Art. 8.1 + 14.1.1). En liguilla vale 0: no se calcula ni se pinta. */
  bhC1: number;
  /** Buchholz (Art. 8.1). En liguilla vale 0: no se calcula ni se pinta. */
  bh: number;
  /** Sonneborn-Berger (Art. 9.1). */
  sb: number;
  /** Número de emparejamiento (0058). null en los torneos viejos. */
  tpn: number | null;
  eloInicial: number;
};

/** La lista de desempates en palabras, para el pie de la tabla. */
export const DESEMPATES: Record<"suizo" | "liguilla", string> = {
  suizo: "Desempates: Buchholz −1, Buchholz, encuentro directo, Sonneborn-Berger, victorias.",
  liguilla: "Desempates: encuentro directo, Sonneborn-Berger, victorias.",
};

/**
 * Un descanso puntúa como TABLAS: medio punto.
 *
 * Regla del club, decidida por el propietario. Hay torneos que dan el punto
 * entero por incomparecencia ajena, pero aquí no: quien se queda sin rival por
 * ser impares no sale perjudicado, pero tampoco se le regala una victoria que no
 * ha jugado.
 *
 * No cuenta como partida jugada, así que no mueve su ELO ni su porcentaje.
 */
export const PUNTOS_POR_DESCANSO = 0.5;

/** Puntos de unas tablas: el tope del rival ficticio es esto × rondas (Art. 16.4.2). */
const PUNTOS_POR_TABLAS = 0.5;

/** Margen para comparar desempates (las medias del Art. 6.1.2 pueden no ser exactas). */
const EPSILON = 1e-9;

function puntosDe(resultado: Resultado): number {
  return resultado === "1" ? 1 : resultado === "0.5" ? 0.5 : 0;
}

/** Una partida con resultado, vista desde un jugador. */
type Partida = { rival: string; puntos: number };

/** Lo que aporta una ronda al BH y al SB: los puntos del rival y lo que sacaste. */
type Aportacion = { puntosRival: number; puntosSacados: number };

/** Parte un grupo en bloques que siguen empatados, del mejor al peor. */
type Criterio = (grupo: FilaClasificacion[]) => FilaClasificacion[][];

/**
 * Tabla de clasificación ordenada.
 *
 * Los desempates que dependen de los rivales (BH, SB) se calculan al final,
 * cuando ya se conocen los puntos de todos: por eso hay dos pasadas.
 *
 * **El descanso (Art. 16, solo en el suizo).** Es un bye asignado por el
 * emparejamiento (categoría 16.2.1):
 * - Para sus rivales (16.3) cuentan los puntos que de verdad tiene quien descansó.
 * - Para su propio BH y SB (16.4) cuenta como una partida contra un rival ficticio
 *   que tiene sus mismos puntos, con tope de 0,5 × rondas (16.4.2). Sin
 *   `rondasTotales`, se usan las rondas que hay. Esa "partida" vale lo que dio el
 *   descanso (0,5) para el SB.
 * - No es una ronda no jugada voluntaria, así que en BH-C1 se corta el valor más
 *   bajo, sea el del ficticio o no (no aplica la excepción del 16.5).
 *
 * **El descanso en la liguilla** (impares) suma sus puntos y nada más: no tiene
 * rival, así que no entra en el SB ni en el encuentro directo, y BH no hay.
 */
export function clasificar(
  rondas: RondaJugada[],
  inscritos: { ficha: string; eloInicial: number; tpn?: number | null }[],
  opciones: OpcionesClasificacion
): FilaClasificacion[] {
  const suizo = opciones.sistema === "suizo";
  const filas = new Map<string, FilaClasificacion>(
    inscritos.map((i) => [
      i.ficha,
      {
        ficha: i.ficha,
        puntos: 0,
        jugadas: 0,
        victorias: 0,
        tablas: 0,
        derrotas: 0,
        descansos: 0,
        bhC1: 0,
        bh: 0,
        sb: 0,
        tpn: i.tpn ?? null,
        eloInicial: i.eloInicial,
      },
    ])
  );
  const partidas = new Map<string, Partida[]>(inscritos.map((i) => [i.ficha, []]));

  const anota = (ficha: string, resultado: Resultado, rival: string): void => {
    const fila = filas.get(ficha);
    if (!fila) return; // alguien que jugó pero no está inscrito: se ignora
    const puntos = puntosDe(resultado);
    fila.puntos += puntos;
    fila.jugadas += 1;
    if (resultado === "1") fila.victorias += 1;
    else if (resultado === "0.5") fila.tablas += 1;
    else fila.derrotas += 1;
    partidas.get(ficha)?.push({ rival, puntos });
  };

  for (const ronda of rondas) {
    for (const e of ronda.emparejamientos) {
      if (e.resultado === null) continue; // sin jugar: no cuenta para nada
      anota(e.blancas, e.resultado, e.negras);
      anota(e.negras, e.resultado === "1" ? "0" : e.resultado === "0" ? "1" : "0.5", e.blancas);
    }
    if (ronda.descansa) {
      const fila = filas.get(ronda.descansa);
      if (fila) {
        fila.puntos += PUNTOS_POR_DESCANSO;
        fila.descansos += 1;
      }
    }
  }

  // Segunda pasada: BH y SB necesitan los puntos finales de los rivales.
  const topeFicticio = PUNTOS_POR_TABLAS * (opciones.rondasTotales ?? rondas.length);
  for (const fila of filas.values()) {
    const aportaciones: Aportacion[] = (partidas.get(fila.ficha) ?? []).map((p) => ({
      puntosRival: filas.get(p.rival)?.puntos ?? 0,
      puntosSacados: p.puntos,
    }));
    if (suizo) {
      const ficticio = Math.min(fila.puntos, topeFicticio);
      for (let i = 0; i < fila.descansos; i++) {
        aportaciones.push({ puntosRival: ficticio, puntosSacados: PUNTOS_POR_DESCANSO });
      }
    }
    fila.sb = aportaciones.reduce((s, a) => s + a.puntosRival * a.puntosSacados, 0);
    if (suizo && aportaciones.length > 0) {
      fila.bh = aportaciones.reduce((s, a) => s + a.puntosRival, 0);
      fila.bhC1 = fila.bh - Math.min(...aportaciones.map((a) => a.puntosRival));
    }
  }

  const directo: Criterio = (grupo) =>
    encuentroDirecto(
      grupo.map((f) => f.ficha),
      partidas,
      suizo
    ).map((bloque) => bloque.map((ficha) => filas.get(ficha)!));

  const criterios: Criterio[] = [
    porValor((f) => f.puntos, "desc"),
    ...(suizo
      ? [porValor((f) => f.bhC1, "desc"), porValor((f) => f.bh, "desc")]
      : []),
    directo,
    porValor((f) => f.sb, "desc"),
    porValor((f) => f.victorias, "desc"),
    porValor((f) => f.tpn ?? Infinity, "asc"),
  ];

  // Orden de partida fijo, para que el resultado no dependa de cómo llegó la lista.
  const todos = [...filas.values()].sort((a, b) => a.ficha.localeCompare(b.ficha));
  return ordenar(todos, criterios);
}

/**
 * Art. 4.2: se aplica el primer criterio y, a cada subgrupo que sigue empatado,
 * el siguiente. Cuando se acaba la lista (o no hay TPN), ELO de partida y ficha.
 */
function ordenar(grupo: FilaClasificacion[], criterios: Criterio[]): FilaClasificacion[] {
  if (grupo.length <= 1) return grupo;
  if (criterios.length === 0) {
    return [...grupo].sort(
      (a, b) => b.eloInicial - a.eloInicial || a.ficha.localeCompare(b.ficha)
    );
  }
  const [criterio, ...resto] = criterios;
  return criterio(grupo).flatMap((bloque) => ordenar(bloque, resto));
}

/** Criterio numérico: ordena por el valor y deja juntos a los que empatan. */
function porValor(valor: (f: FilaClasificacion) => number, sentido: "asc" | "desc"): Criterio {
  return (grupo) => partir(grupo, valor, sentido);
}

function partir<T>(grupo: T[], valor: (x: T) => number, sentido: "asc" | "desc"): T[][] {
  const signo = sentido === "desc" ? -1 : 1;
  const ordenado = [...grupo].sort((a, b) => {
    const va = valor(a);
    const vb = valor(b);
    return va === vb ? 0 : signo * (va - vb);
  });
  const bloques: T[][] = [];
  for (const x of ordenado) {
    const ultimo = bloques[bloques.length - 1];
    const v = valor(x);
    if (ultimo && (v === valor(ultimo[0]) || Math.abs(v - valor(ultimo[0])) < EPSILON)) {
      ultimo.push(x);
    } else {
      bloques.push([x]);
    }
  }
  return bloques;
}

/**
 * Encuentro directo (Art. 6) entre los empatados de `grupo`, que es SIEMPRE el
 * subgrupo actual (Art. 4.2), no todo el grupo de puntos.
 *
 * - 6.1: clasificación aparte con los puntos de las partidas entre ellos. Si dos
 *   se enfrentaron más de una vez, cuenta la media (6.1.2).
 * - 6.2: si todos jugaron contra todos, esa clasificación decide, y se vuelve a
 *   aplicar el Art. 6 a cada empate que quede dentro.
 * - 6.3 (solo suizo): si falta alguna partida, va primero quien quede solo arriba
 *   pase lo que pase en las que faltan; luego el segundo, y así. Después se vuelve
 *   a aplicar el Art. 6 a los que queden. Con una partida pendiente de la liguilla
 *   no se aplica: el reglamento lo limita al suizo.
 *
 * Devuelve bloques ordenados; un bloque de varios es un empate que el DE no rompe.
 */
function encuentroDirecto(
  grupo: string[],
  partidas: Map<string, Partida[]>,
  suizo: boolean
): string[][] {
  if (grupo.length < 2) return [grupo];

  const marcador = new Map<string, number>();
  const faltan = new Map<string, number>();
  for (const j of grupo) {
    let suma = 0;
    let sinJugar = 0;
    for (const r of grupo) {
      if (r === j) continue;
      const contra = (partidas.get(j) ?? []).filter((p) => p.rival === r);
      if (contra.length === 0) sinJugar += 1;
      else suma += contra.reduce((s, p) => s + p.puntos, 0) / contra.length;
    }
    marcador.set(j, suma);
    faltan.set(j, sinJugar);
  }

  // 6.2: todos contra todos.
  if (grupo.every((j) => faltan.get(j) === 0)) {
    const bloques = partir(grupo, (j) => marcador.get(j)!, "desc");
    if (bloques.length === 1) return [grupo];
    return bloques.flatMap((b) => (b.length > 1 ? encuentroDirecto(b, partidas, suizo) : [b]));
  }

  if (!suizo) return [grupo];

  // 6.3: quien queda solo arriba pase lo que pase. Lo peor para él es perder lo que
  // le falta (se queda con su marcador); lo mejor para cada rival, ganarlo todo.
  const fijos: string[] = [];
  let resto = grupo;
  while (resto.length > 1) {
    const lider = resto.reduce((a, b) => (marcador.get(b)! > marcador.get(a)! ? b : a));
    const seguro = resto.every(
      (q) => q === lider || marcador.get(lider)! > marcador.get(q)! + faltan.get(q)! + EPSILON
    );
    if (!seguro) break;
    fijos.push(lider);
    resto = resto.filter((q) => q !== lider);
  }
  if (fijos.length === 0) return [grupo];
  return [...fijos.map((f) => [f]), ...encuentroDirecto(resto, partidas, suizo)];
}

/** ¿Están todas las partidas de la ronda con resultado? */
export function rondaCompleta(ronda: RondaJugada): boolean {
  return ronda.emparejamientos.every((e) => e.resultado !== null);
}
