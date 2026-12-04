/**
 * Emparejamientos de los torneos internos del club.
 *
 * Módulo puro: sin base de datos ni red. Aquí vive la **liguilla** (todos contra
 * todos, método del círculo) y lo que la rodea: completar una liguilla en curso sin
 * repetir rival, la guarda anti-revancha y el tope de rondas del suizo. El suizo en
 * sí (sistema holandés FIDE) está en `./holandes/`.
 */
import type { RondaJugada } from "./clasificacion";

export type Color = "blancas" | "negras";

export type Emparejamiento = {
  blancas: string;
  negras: string;
};

export type Ronda = {
  numero: number;
  emparejamientos: Emparejamiento[];
  /** Ficha que descansa esta ronda, si el número de jugadores es impar. */
  descansa: string | null;
};

// ---------------------------------------------------------------------------
// Round-robin
// ---------------------------------------------------------------------------

/**
 * Calendario completo de todos contra todos por el método del círculo.
 *
 * Con N jugadores salen N−1 rondas si N es par, y N rondas si es impar (en cada
 * una descansa uno). Se alternan los colores por ronda para que nadie lleve
 * blancas siempre.
 */
export function calendarioLiguilla(fichas: string[]): Ronda[] {
  // Menos de dos jugadores no es un torneo. Se comprueba ANTES de meter el hueco
  // de los impares: con un jugador, el hueco haría que pareciera que hay dos.
  if (fichas.length < 2) return [];

  const jugadores = [...fichas];
  // Con impares se mete un hueco: quien le toque, descansa esa ronda.
  const HUECO = "__descansa__";
  if (jugadores.length % 2 === 1) jugadores.push(HUECO);

  const n = jugadores.length;
  const rondas: Ronda[] = [];
  // El primero se queda fijo y el resto rota: es el método del círculo.
  const rotativos = jugadores.slice(1);

  // Los colores NO se pueden repartir alternando por ronda. El método del círculo
  // deja a un jugador siempre en el mismo lado del emparejamiento, y con eso una
  // liguilla de 4 acaba con alguien que no lleva blancas ni una vez (comprobado:
  // era un bug real de la primera versión).
  //
  // Se reparten dando blancas, en cada emparejamiento, a quien menos las lleve
  // hasta ese momento. Empates: a quien acabara de llevar negras, y como último
  // recurso el orden alfabético de la ficha, para que el calendario sea
  // determinista y no dependa de en qué orden llegó la lista.
  const blancasDe = new Map<string, number>(fichas.map((f) => [f, 0]));
  const ultimoColor = new Map<string, Color>();

  for (let r = 0; r < n - 1; r++) {
    const orden = [jugadores[0], ...rotativos];
    const emparejamientos: Emparejamiento[] = [];
    let descansa: string | null = null;

    for (let i = 0; i < n / 2; i++) {
      const a = orden[i];
      const b = orden[n - 1 - i];
      if (a === HUECO || b === HUECO) {
        descansa = a === HUECO ? b : a;
        continue;
      }

      const blancasA = blancasDe.get(a) ?? 0;
      const blancasB = blancasDe.get(b) ?? 0;
      let conBlancas: string;
      if (blancasA !== blancasB) {
        conBlancas = blancasA < blancasB ? a : b;
      } else if (ultimoColor.get(a) !== ultimoColor.get(b)) {
        conBlancas = ultimoColor.get(a) === "negras" ? a : b;
      } else {
        conBlancas = a < b ? a : b;
      }
      const conNegras = conBlancas === a ? b : a;

      blancasDe.set(conBlancas, (blancasDe.get(conBlancas) ?? 0) + 1);
      ultimoColor.set(conBlancas, "blancas");
      ultimoColor.set(conNegras, "negras");
      emparejamientos.push({ blancas: conBlancas, negras: conNegras });
    }

    rondas.push({ numero: r + 1, emparejamientos, descansa });
    rotativos.unshift(rotativos.pop()!);
  }

  return equilibrarColores(rondas);
}

/**
 * Reparte los colores de una liguilla ya emparejada, de forma óptima.
 *
 * NO se puede hacer con un reparto codicioso ronda a ronda. Se probó, y con un
 * número impar de jugadores siempre deja a alguien con 3 blancas y 1 negras
 * aunque el 2-2 fuera posible; girar emparejamientos sueltos después tampoco
 * arregla nada, porque cada giro mueve a los dos jugadores dos puntos en sentidos
 * opuestos y la suma no baja.
 *
 * Visto como problema de grafos sí tiene solución exacta: los jugadores son
 * vértices, las partidas aristas, y dar color es ORIENTAR cada arista. El
 * desequilibrio de un jugador es su grado de salida menos el de entrada, y
 * recorriendo un circuito euleriano cada vértice recibe tantas entradas como
 * salidas. Es decir:
 *
 * - Con jugadores IMPARES cada uno juega un número par de partidas, todos los
 *   grados son pares, y el desequilibrio queda en CERO para todos.
 * - Con jugadores PARES los grados son impares, así que el ±1 es inevitable, y
 *   esto lo reparte de modo que nadie pase de ahí.
 *
 * Para que exista el circuito con grados impares se emparejan los vértices de
 * grado impar con aristas ficticias, que al recorrer se ignoran.
 */
function equilibrarColores(rondas: Ronda[]): Ronda[] {
  type Arista = { a: string; b: string; ronda: number; indice: number; ficticia: boolean };

  const aristas: Arista[] = [];
  rondas.forEach((r, iRonda) => {
    r.emparejamientos.forEach((e, i) => {
      aristas.push({ a: e.blancas, b: e.negras, ronda: iRonda, indice: i, ficticia: false });
    });
  });
  if (aristas.length === 0) return rondas;

  const grado = new Map<string, number>();
  for (const ar of aristas) {
    grado.set(ar.a, (grado.get(ar.a) ?? 0) + 1);
    grado.set(ar.b, (grado.get(ar.b) ?? 0) + 1);
  }

  // Aristas ficticias entre los de grado impar, de dos en dos y en orden fijo
  // para no perder el determinismo.
  const impares = [...grado.entries()]
    .filter(([, g]) => g % 2 === 1)
    .map(([v]) => v)
    .sort();
  for (let i = 0; i + 1 < impares.length; i += 2) {
    aristas.push({ a: impares[i], b: impares[i + 1], ronda: -1, indice: -1, ficticia: true });
  }

  const vecinos = new Map<string, { otro: string; arista: number }[]>();
  aristas.forEach((ar, i) => {
    if (!vecinos.has(ar.a)) vecinos.set(ar.a, []);
    if (!vecinos.has(ar.b)) vecinos.set(ar.b, []);
    vecinos.get(ar.a)!.push({ otro: ar.b, arista: i });
    vecinos.get(ar.b)!.push({ otro: ar.a, arista: i });
  });

  const usada = new Array(aristas.length).fill(false);
  const orientacion = new Map<number, { desde: string; hasta: string }>();
  const siguiente = new Map<string, number>([...vecinos.keys()].map((v) => [v, 0]));

  // Hierholzer: se recorre hasta agotar el componente, y cada arista se orienta
  // en el sentido en que se pasa por ella.
  for (const inicio of [...vecinos.keys()].sort()) {
    const pila = [inicio];
    while (pila.length > 0) {
      const v = pila[pila.length - 1];
      const lista = vecinos.get(v)!;
      let i = siguiente.get(v)!;
      while (i < lista.length && usada[lista[i].arista]) i++;
      siguiente.set(v, i);
      if (i === lista.length) {
        pila.pop();
        continue;
      }
      const { otro, arista } = lista[i];
      usada[arista] = true;
      orientacion.set(arista, { desde: v, hasta: otro });
      pila.push(otro);
    }
  }

  for (let i = 0; i < aristas.length; i++) {
    const ar = aristas[i];
    if (ar.ficticia) continue;
    const o = orientacion.get(i);
    if (!o) continue;
    rondas[ar.ronda].emparejamientos[ar.indice] = {
      blancas: o.desde,
      negras: o.hasta,
    };
  }

  return rondas;
}

export type EstadoJugador = {
  ficha: string;
  /** Último recurso para desempatar los colores, y así sea determinista. */
  elo: number;
  /** Colores llevados, en orden. */
  colores: Color[];
};

/** Cuántas blancas de más (positivo) o de menos (negativo) lleva. */
export function balanceColor(colores: Color[]): number {
  return colores.reduce((n, c) => n + (c === "blancas" ? 1 : -1), 0);
}

/**
 * Reparte los colores de un enfrentamiento.
 *
 * Le tocan blancas a quien más las deba, y si van igualados, a quien no las
 * llevara la ronda pasada. Como último recurso decide el ELO, para que la
 * asignación sea determinista y no dependa del orden de la lista.
 */
export function colorearEnfrentamiento(
  a: EstadoJugador,
  b: EstadoJugador
): Emparejamiento {
  const balanceA = balanceColor(a.colores);
  const balanceB = balanceColor(b.colores);

  if (balanceA !== balanceB) {
    // Quien tenga el balance más bajo (menos blancas) lleva blancas.
    return balanceA < balanceB
      ? { blancas: a.ficha, negras: b.ficha }
      : { blancas: b.ficha, negras: a.ficha };
  }

  const ultimoA = a.colores[a.colores.length - 1];
  const ultimoB = b.colores[b.colores.length - 1];
  if (ultimoA !== ultimoB) {
    return ultimoA === "negras"
      ? { blancas: a.ficha, negras: b.ficha }
      : { blancas: b.ficha, negras: a.ficha };
  }

  return a.elo >= b.elo
    ? { blancas: a.ficha, negras: b.ficha }
    : { blancas: b.ficha, negras: a.ficha };
}

// ---------------------------------------------------------------------------
// Liguilla: calendario estable, completar sin repetir y guarda anti-revancha
// ---------------------------------------------------------------------------

const clavePar = (a: string, b: string) => (a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`);

/** Rondas de una liguilla completa con N jugadores: N−1 si es par, N si es impar. */
function rondasDeLiguilla(n: number): number {
  if (n < 2) return 0;
  return n % 2 === 0 ? n - 1 : n;
}

/**
 * La ronda siguiente del calendario del círculo, o null si lo jugado hasta ahora NO sale
 * de ese calendario.
 *
 * `fichasPorTpn` DEBE venir en orden de TPN: el círculo reparte los cruces según el orden
 * de la lista, y con otro orden saldría otro calendario (ese era el fallo de las
 * liguillas antiguas, que lo recalculaban con un orden que Postgres no garantiza).
 * Se compara por conjuntos de pares sin color más el descanso, sin mirar el orden de los
 * tableros ni quién lleva blancas.
 */
export function rondaLiguillaPorCalendario(
  fichasPorTpn: string[],
  rondas: RondaJugada[]
): Ronda | null {
  const calendario = calendarioLiguilla(fichasPorTpn);
  if (rondas.length >= calendario.length) return null;

  type ConDescanso = {
    emparejamientos: { blancas: string; negras: string }[];
    descansa: string | null;
  };
  const firma = (r: ConDescanso) =>
    JSON.stringify([
      r.emparejamientos.map((e) => clavePar(e.blancas, e.negras)).sort(),
      r.descansa,
    ]);
  const jugadas = [...rondas].sort((x, y) => x.numero - y.numero);
  for (let i = 0; i < jugadas.length; i++) {
    if (firma(jugadas[i]) !== firma(calendario[i])) return null;
  }
  return calendario[rondas.length];
}

/**
 * La siguiente ronda de una liguilla ya empezada, sin repetir rival, o null si desde
 * aquí no se puede completar.
 *
 * Sirve para las liguillas en curso cuyo calendario ya no sale del círculo (ver
 * `rondaLiguillaPorCalendario`). Devuelve la primera ronda de un reparto COMPLETO de las
 * rondas que faltan: cada pareja se juega exactamente una vez, y con N impar cada uno
 * descansa exactamente una vez. Nunca devuelve una revancha ni un segundo descanso, y
 * solo devuelve null cuando no existe ningún reparto así desde el estado dado.
 *
 * Vuelta atrás determinista (se prueba en el orden de `fichas`). Con los tamaños de una
 * liguilla de club (≤ ~14) cuesta nada. Los colores, con `colorearEnfrentamiento`.
 */
export function siguienteRondaLiguilla(
  fichas: string[],
  rondas: RondaJugada[]
): Ronda | null {
  const total = rondasDeLiguilla(fichas.length);
  if (rondas.length >= total) return null;

  const impar = fichas.length % 2 === 1;
  const jugados = new Set<string>();
  const descansaron = new Set<string>();
  const colores = new Map<string, Color[]>(fichas.map((f) => [f, []]));
  for (const r of [...rondas].sort((x, y) => x.numero - y.numero)) {
    if (r.descansa !== null) descansaron.add(r.descansa);
    for (const e of r.emparejamientos) {
      jugados.add(clavePar(e.blancas, e.negras));
      colores.get(e.blancas)?.push("blancas");
      colores.get(e.negras)?.push("negras");
    }
  }

  // Todos los emparejamientos perfectos de `libres` con pares aún no jugados, en orden
  // estable: el primero libre se casa con cada rival posible por orden de `fichas`.
  function* cruces(
    libres: string[],
    pares: [string, string][]
  ): Generator<[string, string][]> {
    if (libres.length === 0) {
      yield [...pares];
      return;
    }
    const [a, ...resto] = libres;
    for (let i = 0; i < resto.length; i++) {
      const b = resto[i];
      if (jugados.has(clavePar(a, b))) continue;
      pares.push([a, b]);
      yield* cruces(
        resto.filter((_, j) => j !== i),
        pares
      );
      pares.pop();
    }
  }

  type Plan = { pares: [string, string][]; descansa: string | null };

  // Las rondas que faltan, completas, o null si desde aquí no hay reparto.
  function completar(quedan: number): Plan[] | null {
    if (quedan === 0) return [];
    const candidatos = impar ? fichas.filter((f) => !descansaron.has(f)) : [null];
    for (const descansa of candidatos) {
      const libres = fichas.filter((f) => f !== descansa);
      if (descansa !== null) descansaron.add(descansa);
      for (const pares of cruces(libres, [])) {
        for (const [a, b] of pares) jugados.add(clavePar(a, b));
        const resto = completar(quedan - 1);
        for (const [a, b] of pares) jugados.delete(clavePar(a, b));
        if (resto) {
          if (descansa !== null) descansaron.delete(descansa);
          return [{ pares, descansa }, ...resto];
        }
      }
      if (descansa !== null) descansaron.delete(descansa);
    }
    return null;
  }

  const plan = completar(total - rondas.length);
  if (!plan) return null;

  const { pares, descansa } = plan[0];
  const emparejamientos = pares.map(([a, b]) =>
    colorearEnfrentamiento(
      { ficha: a, elo: 0, colores: colores.get(a) ?? [] },
      { ficha: b, elo: 0, colores: colores.get(b) ?? [] }
    )
  );
  return { numero: rondas.length + 1, emparejamientos, descansa };
}

/**
 * Primer emparejamiento nuevo que ya se jugó antes (en cualquier color), o null.
 *
 * Es la guarda anti-revancha: se pasa por aquí lo que se va a guardar, venga de donde
 * venga, y si devuelve algo no se guarda.
 */
export function repiteEnfrentamiento(
  rondas: RondaJugada[],
  nuevos: Emparejamiento[]
): Emparejamiento | null {
  const jugados = new Set<string>();
  for (const r of rondas) {
    for (const e of r.emparejamientos) jugados.add(clavePar(e.blancas, e.negras));
  }
  return nuevos.find((e) => jugados.has(clavePar(e.blancas, e.negras))) ?? null;
}

// ---------------------------------------------------------------------------
// Suizo: tope de rondas
// ---------------------------------------------------------------------------

/**
 * Cuántas rondas caben en un suizo SIN que nadie repita rival, garantizado: ceil(N/2).
 *
 * POR QUÉ ESTE TOPE (prueba): antes de la ronda R cada jugador ha jugado R−1 partidas,
 * de modo que le quedan N−1−(R−1) = N−R rivales posibles. En el grafo de "todavía no se
 * han enfrentado", el grado mínimo es N−R.
 *
 * - N par: V = N vértices. Si R ≤ N/2, el grado mínimo N−R ≥ N/2 = V/2.
 * - N impar: se añade un vértice ficticio para el descanso (el bye), unido a todos los
 *   que aún no han descansado; V = N+1 y el grado mínimo es N+1−R. Si R ≤ (N+1)/2 =
 *   ceil(N/2), N+1−R ≥ (N+1)/2 = V/2.
 *
 * En los dos casos el grado mínimo es al menos la mitad de los vértices, y por el
 * teorema de Dirac (grado mínimo ≥ V/2 ⇒ ciclo hamiltoniano) existe un ciclo
 * hamiltoniano; como V es par, alternando sus aristas sale un emparejamiento perfecto.
 * Es decir: hasta ceil(N/2) rondas, los rivales y el descanso NUNCA atascan; solo pueden
 * atascar los colores.
 *
 * Ejemplos: 5 → 3, 6 → 3, 8 → 4, 16 → 8.
 *
 * ANTES este número era el largo de una liguilla (N−1 o N), que NO es un techo seguro
 * para un suizo: además de no repetir hace falta que los grupos de puntuación casen.
 */
export function rondasMaximasSuizo(jugadores: number): number {
  if (jugadores < 2) return 0;
  return Math.ceil(jugadores / 2);
}

/**
 * El aviso que hay que dar antes de emparejar un suizo, o null si no hay nada que decir.
 *
 * SE DICE ANTES Y NO DESPUÉS: enterarse de que la ronda 4 repite rival cuando ya está
 * generada obliga a borrarla, y borrar una ronda con resultados reescribe la
 * clasificación.
 */
export function avisoDeSuizo(jugadores: number, rondas: number): string | null {
  if (jugadores < 2 || rondas < 1) return null;
  const tope = rondasMaximasSuizo(jugadores);
  if (rondas <= tope) return null;
  const rondasLiguilla = rondasDeLiguilla(jugadores);
  return `Con ${jugadores} jugadores caben ${tope} rondas sin repetir rival y el torneo tiene ${rondas}. Baja a ${tope} rondas o cámbialo a liguilla: ${rondasLiguilla} rondas, todos contra todos.`;
}
