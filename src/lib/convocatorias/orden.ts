import { fuerza } from "@/lib/elo/fuerza";
import { nombreVisible } from "@/lib/club/nombre-socio";
import type { JugadorOrden } from "@/lib/validador/tipos";

// Módulo PURO: convierte las filas de `force_order` (con su ficha embebida) en el orden
// que usa el validador. Separado de `contexto-bd.ts` para poder probarlo sin base.

/** Fila de `force_order` con `players(...)` embebido, tal como la pide `contexto-bd.ts`. */
export type FilaOrden = {
  player_id: string;
  numero: number;
  bis_index: number;
  elo_oficial: number | null;
  players: {
    nombre: string;
    apodo: string | null;
    elo_fide: number | null;
    elo_feda: number | null;
    elo_otro: number | null;
    excepcion_tecnificacion: boolean;
    excepcion_veterano: boolean;
    activo: boolean | null;
  } | null;
};

/**
 * El orden de fuerza COMPLETO, bajas incluidas (marcadas con `deBaja`).
 *
 * LAS BAJAS SE QUEDAN EN LA LISTA (Interclubs 2027): los bloques de titulares A/B/C
 * (arts. 51.1/51.4) y los topes del 51.5.c se cuentan por posición en el documento de
 * la FACV, que no cambia porque alguien se dé de baja en el club. Antes se quitaban
 * aquí y todos los que iban detrás subían una posición: con el nº5 de baja, el nº9
 * pasaba a ser titular del A y el validador le impedía jugar en el B. Ahora la baja
 * ocupa su sitio y solo deja de ser elegible: el núcleo del validador da error si se la
 * alinea ("<Nombre> está de baja en el club") y el editor no la ofrece.
 *
 * `activo` null o ausente cuenta como activo: solo `false` es baja (mismo criterio que
 * el resto de la app).
 */
export function ordenDesdeFilas(filas: FilaOrden[]): JugadorOrden[] {
  return filas.flatMap((f) => {
    const jugador = f.players;
    // Con la clave de servicio y la FK de `force_order.player_id`, no hay fila sin
    // ficha; si llegara, no hay nombre ni ELO que enseñar.
    if (!jugador) return [];
    return [
      {
        playerId: f.player_id,
        // El mote del club: el capitán reconoce a los suyos por él, no por el nombre
        // con el que la FACV los publica.
        nombre: nombreVisible(jugador),
        numero: f.numero,
        bisIndex: f.bis_index,
        // fuerza = elo_oficial (FACV) si está disponible; si no, se recurre al cálculo
        // interno (fuerza(), Task 5 de Fase 1) a partir de los ELOs propios del jugador.
        fuerza:
          f.elo_oficial ??
          fuerza({ eloFide: jugador.elo_fide, eloFeda: jugador.elo_feda, eloOtro: jugador.elo_otro }),
        excepcionMargen: jugador.excepcion_tecnificacion || jugador.excepcion_veterano,
        ...(jugador.activo === false ? { deBaja: true } : {}),
      },
    ];
  });
}
