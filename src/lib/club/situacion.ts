/**
 * Qué le pasó a cada inscrito en cada ronda de un torneo del club.
 *
 * Módulo PURO (spec 2026-12-06-ausencias-retiradas-incomparecencias). Es la ÚNICA fuente
 * de los puntos de las rondas que no se jugaron: de aquí leen la clasificación
 * (`clasificacion.ts`) y el emparejador (`holandes/estado.ts`), para que nunca puedan
 * contar cosas distintas.
 *
 * Reglas de la FIDE en que se apoya (leídas en handbook.fide.com el 2026-12-06):
 * - C.04.2 3.3: quien se sabe que no juega una ronda no se empareja y puntúa 0, salvo que
 *   el reglamento del torneo diga otra cosa. El reglamento del club es el CUPO de
 *   descansos de medio punto que fija la junta en cada torneo.
 * - C.04.2 2.4: el que llega tarde no puntúa las rondas que no jugó.
 * - C.07 16.1.1: toda ronda tras retirarse es un descanso de cero.
 */

import type { RondaJugada } from "./clasificacion";

export type Color = "blancas" | "negras";

/** Quién NO se presentó a una mesa (migración 0060). */
export type Incomparecencia = "blancas" | "negras" | "ambas";

/** Cuándo juega cada inscrito: desde qué ronda entra y desde cuál ya no (0060). */
export type Participacion = {
  ficha: string;
  /** Primera ronda en la que se le empareja. 1 salvo incorporación tardía. */
  entraEnRonda?: number;
  /** Primera ronda en la que ya NO se le empareja. null/undefined = sigue. */
  retiradoDesde?: number | null;
};

/** La regla del club para los descansos pedidos, por torneo (0060). */
export type ReglaDescansos = {
  /** Cuántos descansos pedidos de medio punto tiene cada jugador. */
  medioPunto: number;
  /** En las últimas N rondas un descanso pedido vale 0. */
  finalesSinBye: number;
  /** Rondas del torneo. null = no se sabe: entonces ninguna ronda es "final". */
  rondasTotales: number | null;
};

/** Sin regla (torneos de antes de la 0060, o liguillas): un descanso pedido vale 0. */
export const SIN_REGLA: ReglaDescansos = { medioPunto: 0, finalesSinBye: 0, rondasTotales: null };

export type DescansoPedido = { ficha: string; ronda: number };

/**
 * La regla de los descansos pedidos de un torneo. Solo el SUIZO los tiene: en una
 * liguilla el calendario es fijo desde la ronda 1 (spec, "No objetivos").
 */
export function reglaDelTorneo(t: {
  sistema: "liguilla" | "suizo";
  byesMedioPunto: number;
  rondasFinalesSinBye: number;
  rondasTotales: number | null;
}): ReglaDescansos {
  if (t.sistema !== "suizo") return SIN_REGLA;
  return { medioPunto: t.byesMedioPunto, finalesSinBye: t.rondasFinalesSinBye, rondasTotales: t.rondasTotales };
}

export type Situacion =
  /** Partida jugada con resultado. */
  | { tipo: "partida"; rival: string; color: Color; puntos: number }
  /** Mesa con incomparecencia: `gana` si el que no vino fue el rival. "ambas": pierden los dos. */
  | { tipo: "incomparecencia"; rival: string; color: Color; gana: boolean }
  /** Mesa sin resultado todavía. */
  | { tipo: "pendiente"; rival: string; color: Color }
  /** El descanso del impar (bye asignado por el emparejamiento). */
  | { tipo: "descanso" }
  /** Descanso pedido ("no vengo"): ½ o 0 según el cupo. */
  | { tipo: "pedido"; puntos: number }
  /**
   * Sin jugar y sin descanso pedido: antes de entrar (tardío), tras retirarse, o sin mesa
   * y sin motivo (la junta lo sacó a mano). Puntúa 0.
   */
  | { tipo: "fuera"; motivo: "antes" | "retirado" | "sin_mesa" };

/** Puntos que da una situación. El descanso del impar vale lo que diga `puntosBye`. */
export function puntosDeSituacion(s: Situacion, puntosBye: number): number {
  switch (s.tipo) {
    case "partida":
      return s.puntos;
    case "incomparecencia":
      return s.gana ? 1 : 0;
    case "descanso":
      return puntosBye;
    case "pedido":
      return s.puntos;
    default:
      return 0;
  }
}

/**
 * ¿Es una ronda no jugada VOLUNTARIA (VUR, C.07 16.1.2)? "Un descanso pedido o una
 * derrota por incomparecencia". Las rondas antes de entrar, tras retirarse o sin mesa
 * cuentan como descanso pedido de cero (16.1.1 y C.04.2 3.3).
 */
export function esVUR(s: Situacion): boolean {
  return s.tipo === "pedido" || s.tipo === "fuera" || (s.tipo === "incomparecencia" && !s.gana);
}

/**
 * Lo que vale cada descanso pedido de un jugador, ronda a ronda: medio punto mientras le
 * quede cupo y la ronda no esté entre las finales; si no, 0. Se recorren en orden de
 * ronda, así que pedir uno más adelante nunca cambia lo que valen los de antes.
 */
export function valoresDeDescansos(rondasPedidas: number[], regla: ReglaDescansos): Map<number, number> {
  const valores = new Map<number, number>();
  let usados = 0;
  const ultimaConMedio =
    regla.rondasTotales === null ? Infinity : regla.rondasTotales - regla.finalesSinBye;
  for (const ronda of [...new Set(rondasPedidas)].sort((a, b) => a - b)) {
    if (ronda <= ultimaConMedio && usados < regla.medioPunto) {
      valores.set(ronda, 0.5);
      usados += 1;
    } else {
      valores.set(ronda, 0);
    }
  }
  return valores;
}

/**
 * Situación de cada inscrito en cada ronda GENERADA: `mapa.get(ficha).get(numeroRonda)`.
 *
 * Prioridad cuando hay más de un dato (la junta puede tocar a mano): la mesa manda; luego
 * el descanso del impar; luego la retirada; luego el descanso pedido (también ANTES de
 * entrar: así cuentan las rondas perdidas de un tardío si la junta las da como descansos
 * pedidos, C.04.2 2.4 "salvo que el reglamento diga otra cosa"); luego "antes de
 * entrar"; si no hay nada, "sin mesa".
 */
export function situaciones(
  rondas: RondaJugada[],
  inscritos: Participacion[],
  pedidos: DescansoPedido[] = [],
  regla: ReglaDescansos = SIN_REGLA
): Map<string, Map<number, Situacion>> {
  const valorPedido = new Map<string, Map<number, number>>();
  for (const i of inscritos) {
    valorPedido.set(
      i.ficha,
      valoresDeDescansos(
        pedidos.filter((p) => p.ficha === i.ficha).map((p) => p.ronda),
        regla
      )
    );
  }

  const mapa = new Map<string, Map<number, Situacion>>(inscritos.map((i) => [i.ficha, new Map()]));
  for (const ronda of rondas) {
    // UNA RONDA SIN MESAS NO ESTÁ JUGADA (se está guardando o se quedó a medias, ver
    // `rondaVacia`): no da a nadie ronda no jugada, o una ronda a medias cambiaría los
    // desempates de todos. Solo cuenta su descanso del impar, si lo tiene, como antes de
    // la 0060.
    if (ronda.emparejamientos.length === 0) {
      if (ronda.descansa && mapa.has(ronda.descansa)) mapa.get(ronda.descansa)!.set(ronda.numero, { tipo: "descanso" });
      continue;
    }
    const enMesa = new Map<string, Situacion>();
    for (const e of ronda.emparejamientos) {
      const inc = e.incomparecencia ?? null;
      const lados: [string, string, Color][] = [
        [e.blancas, e.negras, "blancas"],
        [e.negras, e.blancas, "negras"],
      ];
      for (const [yo, rival, color] of lados) {
        if (e.resultado === null) {
          enMesa.set(yo, { tipo: "pendiente", rival, color });
        } else if (inc) {
          const noVine = inc === "ambas" || inc === color;
          enMesa.set(yo, { tipo: "incomparecencia", rival, color, gana: !noVine });
        } else {
          const deBlancas = e.resultado === "1" ? 1 : e.resultado === "0.5" ? 0.5 : 0;
          enMesa.set(yo, {
            tipo: "partida",
            rival,
            color,
            puntos: color === "blancas" ? deBlancas : 1 - deBlancas,
          });
        }
      }
    }

    for (const i of inscritos) {
      const propia = mapa.get(i.ficha)!;
      const mesa = enMesa.get(i.ficha);
      if (mesa) propia.set(ronda.numero, mesa);
      else if (ronda.descansa === i.ficha) propia.set(ronda.numero, { tipo: "descanso" });
      else if (i.retiradoDesde != null && ronda.numero >= i.retiradoDesde)
        propia.set(ronda.numero, { tipo: "fuera", motivo: "retirado" });
      else if (valorPedido.get(i.ficha)!.has(ronda.numero))
        propia.set(ronda.numero, { tipo: "pedido", puntos: valorPedido.get(i.ficha)!.get(ronda.numero)! });
      else if (ronda.numero < (i.entraEnRonda ?? 1))
        propia.set(ronda.numero, { tipo: "fuera", motivo: "antes" });
      else propia.set(ronda.numero, { tipo: "fuera", motivo: "sin_mesa" });
    }
  }
  return mapa;
}

/**
 * ¿Juega este inscrito la ronda `numero`? Es decir: ya ha entrado, no se ha retirado y no
 * ha pedido descanso para ella. Solo a estos se les empareja (C.04.2 3.2 y 3.3).
 */
export function juegaLaRonda(
  i: Participacion,
  numero: number,
  pedidos: DescansoPedido[]
): boolean {
  if (numero < (i.entraEnRonda ?? 1)) return false;
  if (i.retiradoDesde != null && numero >= i.retiradoDesde) return false;
  return !pedidos.some((p) => p.ficha === i.ficha && p.ronda === numero);
}
