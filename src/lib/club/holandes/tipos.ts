/**
 * Tipos del emparejador holandés (FIDE C.04.3, vigente desde 1-feb-2026).
 * Módulo puro: sin base de datos, sin fecha, sin azar.
 */

export type Color = "blancas" | "negras";

/** Art. 1.4: "abajo" = recibió flotación hacia abajo, "arriba" = hacia arriba. */
export type Flotante = "abajo" | "arriba" | null;

export type JugadorHolandes = {
  ficha: string;
  /** Número de orden inicial; menor = mejor a igualdad de puntos (Art. 1.2). */
  tpn: number;
  puntos: number;
  /** Rivales ya jugados (C1). Solo partidas con resultado. */
  rivales: string[];
  /** Solo partidas JUGADAS, en orden (C.04.2 3.4): un bye no es color. */
  colores: Color[];
  /**
   * C2: ya tuvo un descanso. C2 también veta a quien sumó una victoria sin
   * jugar (incomparecencia del rival); la app hoy no lo modela.
   */
  haTenidoBye: boolean;
  /** Índice = ronda − 1, una entrada por ronda anterior. */
  flotantes: Flotante[];
};

export type Par = { blancas: string; negras: string };

export type ViolacionColor = {
  ficha: string;
  color: Color;
  motivo: "tercera_seguida" | "diferencia_mayor_que_dos";
};

export type EntradaHolandes = {
  jugadores: JugadorHolandes[];
  /** La ronda que se empareja, desde 1. */
  ronda: number;
  rondasTotales: number;
  /** Sorteo de 5.1. */
  colorInicial: Color;
  puntosBye: number;
};

export type SalidaHolandes =
  | {
      ok: true;
      pares: Par[];
      descansa: string | null;
      violacionesColor: ViolacionColor[];
      /** true si la ronda tuvo que emparejarse relajando C3. */
      relajoC3: boolean;
      /**
       * true si algún grupo agotó su presupuesto de trabajo: la ronda cumple
       * C1–C4, pero no está demostrado que sea la del reglamento.
       */
      aproximado: boolean;
    }
  | {
      ok: false;
      /**
       * "sin_emparejamiento": no hay ronda legal ni relajando C3 (1.9.3:
       * decide el árbitro). "presupuesto": no se pudo averiguar a tiempo.
       */
      motivo: "sin_emparejamiento" | "presupuesto";
    };
