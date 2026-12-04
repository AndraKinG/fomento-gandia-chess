/**
 * La ronda entera del holandés (FIDE C.04.3, vigente desde 1-feb-2026).
 * Módulo puro: sin base de datos, sin fecha, sin azar (el sorteo de color de
 * 5.1 llega ya hecho en `colorInicial`).
 *
 * Qué hace, por orden:
 *  1. Ordena a los jugadores (Art. 1.2) y los agrupa por puntos (1.3.1).
 *  2. Empareja grupo a grupo, del de más puntos al de menos (1.9.2), con
 *     `emparejarGrupo`; los que bajan de un grupo son los MDP del siguiente.
 *  3. Del último grupo baja como mucho uno: ese descansa (1.9.1). Con número
 *     impar, antes de empezar se calcula la puntuación más baja con la que
 *     alguien puede descansar (C5) y todos los grupos la respetan (solo sin
 *     relajar C3).
 *  4. Colores pareja a pareja (Art. 5.2) y mesas por C.04.2 3.6.
 *  5. Si en algún grupo no hay candidato legal, se repite la ronda ENTERA
 *     relajando C3 (decisión del propietario, la que 1.9.3 deja al árbitro):
 *     cada grupo minimiza primero cuántas parejas rompen C3, así que se rompe
 *     lo mínimo. Si ni así sale, `ok: false`.
 */

import { asignarColores } from "./colores";
import { emparejarGrupo, PresupuestoAgotado } from "./grupo";
import { puntosDelDescanso } from "./legalidad";
import type {
  Color,
  EntradaHolandes,
  JugadorHolandes,
  Par,
  SalidaHolandes,
  ViolacionColor,
} from "./tipos";

export type { EntradaHolandes, JugadorHolandes, Par, SalidaHolandes, ViolacionColor } from "./tipos";

/** Art. 1.2: más puntos primero; a igualdad, menor TPN. */
const porClasificacion = (a: JugadorHolandes, b: JugadorHolandes) => b.puntos - a.puntos || a.tpn - b.tpn;

/** Una pasada completa por los grupos; null si algún grupo no tiene candidato legal. */
type Pasada = { pares: Par[]; descansa: string | null; aproximado: boolean };

/**
 * Empareja la ronda `e.ronda`. Nunca repite rival (C1) ni da un segundo
 * descanso (C2): si no hay forma, lo dice con `ok: false` en vez de inventar.
 */
export function emparejarHolandes(e: EntradaHolandes): SalidaHolandes {
  let estricta: Pasada | null;
  try {
    estricta = pasada(e, false);
  } catch (x) {
    // Sin presupuesto en modo estricto NO se prueba relajando: no está
    // demostrado que falte un candidato legal, y relajar podría romper un
    // color que la pasada estricta habría respetado.
    if (x instanceof PresupuestoAgotado) return { ok: false, motivo: "presupuesto" };
    throw x;
  }
  if (estricta) return salida(e, estricta, false);

  // Con C3 relajado, el mínimo de colores rotos se busca GRUPO A GRUPO, de
  // arriba abajo: cada grupo pone primero sus propios rotos (grupo.ts) y los
  // de más puntos mandan, como en todo el holandés. No es el mínimo de la
  // ronda entera: un grupo alto puede evitar un roto a cambio de varios más
  // abajo. Sacar ese mínimo pediría un emparejamiento de coste mínimo global
  // que el procedimiento FIDE no contempla (spec, "Rondas", precisión del
  // 2026-12-04; caso fijado en holandes.test.ts).
  //
  // Entrada nueva (objetos nuevos) para el reintento: grupo.ts guarda cálculos
  // en una caché indexada por la entrada, y así no se mezclan las pasadas.
  const relajada: EntradaHolandes = { ...e, jugadores: [...e.jugadores] };
  let conC3Relajado: Pasada | null;
  try {
    conC3Relajado = pasada(relajada, true);
  } catch (x) {
    if (x instanceof PresupuestoAgotado) return { ok: false, motivo: "presupuesto" };
    throw x;
  }
  if (!conC3Relajado) return { ok: false, motivo: "sin_emparejamiento" };
  return salida(e, conC3Relajado, true);
}

/** Recorre los grupos de puntuación de arriba abajo (1.9.2). */
function pasada(e: EntradaHolandes, relajarC3: boolean): Pasada | null {
  const ordenados = [...e.jugadores].sort(porClasificacion);

  // 1.3.1: un grupo por cada puntuación, ya en orden de 1.2.
  const grupos: JugadorHolandes[][] = [];
  for (const j of ordenados) {
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo[0].puntos === j.puntos) ultimo.push(j);
    else grupos.push([j]);
  }

  // C5 con C4: con número impar, quién puede acabar descansando se sabe ya
  // aquí, y todos los grupos lo respetan al elegir descendentes. Solo en la
  // pasada estricta: con C3 relajado manda romper el mínimo de colores
  // (decisión del propietario), y el tope podría obligar a un grupo de arriba
  // a romper uno más para que el descanso caiga más abajo. Ahí C5 queda como
  // antes: en el último grupo y, en el vector de calidad, detrás de C3 (caso
  // fijado en holandes.test.ts).
  const topeBye = relajarC3 ? undefined : puntosDelDescanso(e.jugadores, e, false);
  if (topeBye === null) return null;

  const pares: Par[] = [];
  let mdps: JugadorHolandes[] = [];
  let aproximado = false;
  for (let i = 0; i < grupos.length; i++) {
    const r = emparejarGrupo({
      entrada: e,
      residentes: grupos[i],
      mdps,
      resto: grupos.slice(i + 1).flat(),
      esUltimo: i === grupos.length - 1,
      relajarC3,
      topeBye,
    });
    if (!r) return null;
    if (r.aproximado) aproximado = true;
    for (const [a, b] of r.pares) pares.push(asignarColores(a, b, e.colorInicial));
    mdps = r.bajan;
  }

  // Lo que baja del último grupo es como mucho uno (grupo.ts lo garantiza y
  // comprueba C2): es el descanso de 1.9.1. Si no, sería un fallo del motor,
  // y callarlo dejaría a alguien sin jugar ni descansar.
  if (mdps.length > 1) throw new Error("emparejarHolandes: del último grupo baja más de un jugador");
  return { pares, descansa: mdps[0]?.ficha ?? null, aproximado };
}

function salida(e: EntradaHolandes, p: Pasada, relajoC3: boolean): SalidaHolandes {
  const pares = ordenDeMesas(p.pares, e.jugadores);
  return {
    ok: true,
    pares,
    descansa: p.descansa,
    // Incluye también los cruces LEGALES de topscorers en la última ronda: el
    // "era eso o repetir rival" del aviso solo vale si `relajoC3`.
    violacionesColor: violacionesDeColor(pares, e.jugadores),
    relajoC3,
    aproximado: p.aproximado,
  };
}

/**
 * Quien, con el color que le toca, acaba con tres iguales seguidos o con una
 * diferencia de color mayor que 2 (lo que prohíbe C3). Solo cuentan las
 * partidas jugadas (C.04.2 3.4). Puede pasar con C3 relajado o entre
 * topscorers en la última ronda (Art. 1.8); la app lo dice en el aviso.
 * Un mismo jugador puede salir dos veces, una por motivo. `pares` llega ya
 * en orden de mesa, así que el aviso sale siempre igual.
 */
function violacionesDeColor(pares: Par[], jugadores: JugadorHolandes[]): ViolacionColor[] {
  const porFicha = new Map(jugadores.map((j) => [j.ficha, j]));
  const fuera: ViolacionColor[] = [];
  for (const par of pares) {
    for (const [ficha, color] of [
      [par.blancas, "blancas"],
      [par.negras, "negras"],
    ] as [string, Color][]) {
      const colores = [...porFicha.get(ficha)!.colores, color];
      const n = colores.length;
      if (n >= 3 && colores[n - 2] === color && colores[n - 3] === color) {
        fuera.push({ ficha, color, motivo: "tercera_seguida" });
      }
      const diferencia = colores.reduce((d, c) => d + (c === "blancas" ? 1 : -1), 0);
      if (Math.abs(diferencia) > 2) fuera.push({ ficha, color, motivo: "diferencia_mayor_que_dos" });
    }
  }
  return fuera;
}

/**
 * Orden de publicación de las parejas, que da el número de mesa (C.04.2 3.6),
 * por prioridad: más puntos del mejor clasificado de la pareja, más suma de
 * puntos de los dos y menor TPN del mejor clasificado. "Mejor clasificado" es
 * el del Art. 1.2 (puntos y luego TPN), no el de menor TPN. Devuelve una
 * lista nueva. Cada ficha de `pares` tiene que estar en `jugadores`.
 */
export function ordenDeMesas(pares: Par[], jugadores: JugadorHolandes[]): Par[] {
  const porFicha = new Map(jugadores.map((j) => [j.ficha, j]));
  const datos = pares.map((par) => {
    const b = porFicha.get(par.blancas);
    const n = porFicha.get(par.negras);
    if (!b || !n) throw new Error(`ordenDeMesas: falta el jugador de la pareja ${par.blancas}-${par.negras}`);
    const mejor = porClasificacion(b, n) <= 0 ? b : n;
    return { par, puntos: mejor.puntos, suma: b.puntos + n.puntos, tpn: mejor.tpn };
  });
  datos.sort((x, y) => y.puntos - x.puntos || y.suma - x.suma || x.tpn - y.tpn);
  return datos.map((d) => d.par);
}
