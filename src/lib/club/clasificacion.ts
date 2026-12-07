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

import {
  esVUR,
  puntosDeSituacion,
  situaciones,
  type DescansoPedido,
  type Participacion,
  type Situacion,
} from "./situacion";

export type Resultado = "1" | "0.5" | "0";

export type EmparejamientoJugado = {
  blancas: string;
  negras: string;
  /** null si la partida aún no se ha jugado. */
  resultado: Resultado | null;
  /**
   * Quién NO se presentó (migración 0060). Con `'ambas'` el resultado guardado es `'0'`
   * pero los dos puntúan 0. No es una partida jugada: ni rival, ni color (C.04.2 3.4, 3.5).
   */
  incomparecencia?: "blancas" | "negras" | "ambas" | null;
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
  /** Descansos pedidos ("no vengo a la ronda X", migración 0060). */
  pedidos?: DescansoPedido[];
  /** La regla del club para los descansos pedidos (0060). Sin ella, valen 0. */
  regla?: { medioPunto: number; finalesSinBye: number };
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
  /** Se ha retirado del torneo (0060): sus partidas cuentan, pero no se le empareja más. */
  retirado: boolean;
};

/** La lista de desempates en palabras, para el pie de la tabla. */
export const DESEMPATES: Record<"suizo" | "liguilla", string> = {
  suizo: "Desempates: Buchholz −1, Buchholz, encuentro directo, Sonneborn-Berger, victorias.",
  liguilla: "Desempates: encuentro directo, Sonneborn-Berger, victorias.",
};

/**
 * El descanso del IMPAR (quedarse sin rival por ser impares) vale UN PUNTO, como ganar.
 *
 * Regla del club, decidida por el propietario el 2026-12-06 (antes valía medio punto):
 * es lo que da el reglamento FIDE (C.04.1, "pairing-allocated bye") y lo que hacen los
 * torneos de fuera. Solo se puede descansar así UNA vez por torneo (C2 del holandés, y
 * en la liguilla cada uno descansa una vez). Los descansos PEDIDOS son otra cosa: ½ o 0
 * según la regla de cada torneo (0060).
 *
 * No cuenta como partida jugada, así que no mueve su ELO ni su porcentaje.
 */
export const PUNTOS_POR_DESCANSO = 1;

/** Puntos de unas tablas: el tope del rival ficticio es esto × rondas (Art. 16.4.2). */
const PUNTOS_POR_TABLAS = 0.5;

/** Margen para comparar desempates (las medias del Art. 6.1.2 pueden no ser exactas). */
const EPSILON = 1e-9;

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
 * **Las rondas no jugadas (Art. 16 entero, solo en el suizo; migración 0060).** Salen de
 * `situaciones` (`./situacion.ts`), la misma fuente que el emparejador. Categorías:
 * descanso del impar (16.2.1), victoria por incomparecencia (16.2.2), descanso pedido
 * seguido de alguna ronda jugada (16.2.3), derrota por incomparecencia (16.2.4) y
 * descanso pedido seguido solo de VUR o en la última ronda (16.2.5). Las rondas antes de
 * entrar, tras retirarse o sin mesa cuentan como descanso pedido de cero.
 * - Para sus RIVALES (16.3) cuentan los puntos que tiene, pero cada 16.2.5 como tablas.
 * - Para su PROPIO BH y SB (16.4) cada ronda no jugada es una partida contra un rival
 *   ficticio con sus mismos puntos, con tope: los puntos ajustados del rival que le
 *   tocaba (incomparecencias) o 0,5 × rondas (el resto). Sin `rondasTotales`, las rondas
 *   que hay. Para el SB vale lo que dio esa ronda.
 * - BH-C1 (16.5): si hay alguna VUR (descanso pedido, derrota por incomparecencia o
 *   ronda fuera), se corta la aportación VUR más baja; si no, la más baja de todas.
 * - Encuentro directo y WON (Art. 6 y 7.2) solo con partidas jugadas.
 * Un torneo sin nada de esto da exactamente lo mismo que antes de la 0060.
 *
 * **El descanso en la liguilla** (impares) suma sus puntos y nada más: no tiene
 * rival, así que no entra en el SB ni en el encuentro directo, y BH no hay.
 */
export function clasificar(
  rondas: RondaJugada[],
  inscritos: ({ eloInicial: number; tpn?: number | null } & Participacion)[],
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
        retirado: i.retiradoDesde != null,
      },
    ])
  );
  // Para el encuentro directo: solo partidas JUGADAS (Art. 6.1.1), salvo en la liguilla,
  // donde las incomparecencias sí cuentan (emparejamientos predeterminados, Art. 15.2).
  const partidas = new Map<string, Partida[]>(inscritos.map((i) => [i.ficha, []]));

  // QUÉ LE PASÓ A CADA UNO EN CADA RONDA (`situacion.ts`): partidas, incomparecencias,
  // descanso del impar, descansos pedidos y rondas fuera. Una sola fuente de puntos.
  const sits = situaciones(
    [...rondas].sort((a, b) => a.numero - b.numero),
    inscritos,
    opciones.pedidos ?? [],
    {
      medioPunto: opciones.regla?.medioPunto ?? 0,
      finalesSinBye: opciones.regla?.finalesSinBye ?? 0,
      rondasTotales: opciones.rondasTotales,
    }
  );
  const ordenRondas = (ficha: string): [number, Situacion][] =>
    [...(sits.get(ficha)?.entries() ?? [])].sort((a, b) => a[0] - b[0]);

  for (const fila of filas.values()) {
    for (const [, s] of ordenRondas(fila.ficha)) {
      fila.puntos += puntosDeSituacion(s, PUNTOS_POR_DESCANSO);
      if (s.tipo === "partida") {
        fila.jugadas += 1;
        if (s.puntos === 1) fila.victorias += 1;
        else if (s.puntos === 0.5) fila.tablas += 1;
        else fila.derrotas += 1;
        partidas.get(fila.ficha)?.push({ rival: s.rival, puntos: s.puntos });
      } else if (s.tipo === "incomparecencia" && !suizo) {
        partidas.get(fila.ficha)?.push({ rival: s.rival, puntos: s.gana ? 1 : 0 });
      } else if (s.tipo === "descanso") {
        fila.descansos += 1;
      }
    }
  }

  const rondaFinal = opciones.rondasTotales ?? Math.max(0, ...rondas.map((r) => r.numero));

  /**
   * PUNTOS AJUSTADOS, los que cuentan para el BH y el SB de SUS RIVALES (Art. 16.3): un
   * descanso pedido (o una ronda fuera) seguido solo de rondas no jugadas voluntarias, o
   * en la última ronda del torneo (categoría 16.2.5), cuenta como TABLAS; todo lo demás,
   * con los puntos que dio. Sin nada de eso, son sus puntos de siempre.
   */
  const ajustados = new Map<string, number>();
  for (const fila of filas.values()) {
    const lista = ordenRondas(fila.ficha);
    let ajuste = 0;
    lista.forEach(([numero, s], idx) => {
      if (s.tipo !== "pedido" && s.tipo !== "fuera") return;
      const soloVURDespues = lista.slice(idx + 1).every(([, t]) => esVUR(t));
      if (soloVURDespues || numero === rondaFinal) {
        ajuste += PUNTOS_POR_TABLAS - puntosDeSituacion(s, PUNTOS_POR_DESCANSO);
      }
    });
    ajustados.set(fila.ficha, fila.puntos + ajuste);
  }

  // Segunda pasada: BH y SB necesitan los puntos finales de los rivales.
  const topeFicticio = PUNTOS_POR_TABLAS * (opciones.rondasTotales ?? rondas.length);
  for (const fila of filas.values()) {
    const aportaciones: (Aportacion & { vur: boolean })[] = [];
    for (const [, s] of ordenRondas(fila.ficha)) {
      if (s.tipo === "partida") {
        aportaciones.push({
          puntosRival: suizo ? (ajustados.get(s.rival) ?? 0) : (filas.get(s.rival)?.puntos ?? 0),
          puntosSacados: s.puntos,
          vur: false,
        });
      } else if (s.tipo === "incomparecencia") {
        const sacados = s.gana ? 1 : 0;
        if (suizo) {
          // 16.4.1: rival ficticio con sus mismos puntos, con tope en los puntos
          // ajustados del rival que le tocaba.
          const ficticio = Math.min(fila.puntos, ajustados.get(s.rival) ?? 0);
          aportaciones.push({ puntosRival: ficticio, puntosSacados: sacados, vur: !s.gana });
        } else {
          // Liguilla (15.2): cuenta como jugada contra el rival que le tocaba.
          aportaciones.push({ puntosRival: filas.get(s.rival)?.puntos ?? 0, puntosSacados: sacados, vur: false });
        }
      } else if (suizo && (s.tipo === "descanso" || s.tipo === "pedido" || s.tipo === "fuera")) {
        // 16.4.2: rival ficticio con sus mismos puntos, con tope de ½ × rondas.
        aportaciones.push({
          puntosRival: Math.min(fila.puntos, topeFicticio),
          puntosSacados: puntosDeSituacion(s, PUNTOS_POR_DESCANSO),
          vur: esVUR(s),
        });
      }
    }
    fila.sb = aportaciones.reduce((suma, a) => suma + a.puntosRival * a.puntosSacados, 0);
    if (suizo && aportaciones.length > 0) {
      fila.bh = aportaciones.reduce((suma, a) => suma + a.puntosRival, 0);
      // 16.5.1: con rondas no jugadas voluntarias, se corta la aportación más baja de
      // ESAS rondas; si no hay ninguna, la más baja de todas (14.1.1).
      const deVUR = aportaciones.filter((a) => a.vur).map((a) => a.puntosRival);
      const corte = deVUR.length > 0 ? Math.min(...deVUR) : Math.min(...aportaciones.map((a) => a.puntosRival));
      fila.bhC1 = fila.bh - corte;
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
/**
 * LOS INSCRITOS COMO ESTABAN AL ACABAR LA RONDA `n`, para la clasificación tras una ronda
 * pasada (auditoría del 2026-12-07). Fuera quien entró más tarde (`entraEnRonda > n`: en
 * esa tabla salía con 0 puntos sin haber jugado aún) y sin retirada quien se retiró
 * después (`retiradoDesde > n`: salía con la chapa de retirado antes de tiempo). Los
 * puntos y desempates no cambian: `situaciones` solo mira las rondas que se le pasan.
 */
export function inscritosTrasRonda<T extends Participacion>(inscritos: T[], n: number): T[] {
  return inscritos
    .filter((i) => (i.entraEnRonda ?? 1) <= n)
    .map((i) => (i.retiradoDesde != null && i.retiradoDesde > n ? { ...i, retiradoDesde: null } : i));
}

export function rondaCompleta(ronda: RondaJugada): boolean {
  return ronda.emparejamientos.every((e) => e.resultado !== null);
}
