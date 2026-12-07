/**
 * Coches para las jornadas de Interclubs que se juegan FUERA (Interclubs 2027, punto 17).
 *
 * Módulo PURO: decide quién puede usar los coches de una jornada, qué pasa con los
 * coches cuando cambia la convocatoria y a quién se avisa. Las acciones solo leen la
 * base, llaman aquí y aplican lo que sale.
 *
 * QUIÉN (decisión de la spec, corregible): los convocados de la convocatoria PUBLICADA
 * y los capitanes del equipo. No todo el club: a una jornada van los que juegan, y el
 * capitán, que a veces lleva coche sin jugar.
 *
 * SIN CONVOCATORIA PUBLICADA NO HAY COCHES, tampoco para el capitán (decisión de Claude,
 * para el propietario): el aviso "hay coche" va a los convocados, y antes de publicar no
 * hay convocados a los que avisar. Despublicar para corregir deja los coches como están
 * (ver `limpiezaTrasPublicar`) pero nadie ofrece ni se apunta hasta volver a publicar.
 *
 * Las jornadas no tienen "¿vas?" como los torneos: ir es estar convocado. Para reutilizar
 * las reglas de `src/lib/torneos/coches.ts` tal cual, todos los participantes cuentan
 * como `voy` (`asistenciasDeJornada`), y así esas reglas nunca piden escribir una
 * asistencia de jornada (que no existe en la base).
 */

import type { Asiento, Asistencias, Aviso, Cambio, Coche, Estado } from "@/lib/torneos/coches";
import { resumenTransporte } from "@/lib/torneos/coches";

export type JornadaParaCoches = {
  esLocal: boolean;
  estado: string;
  /** Fichas de la convocatoria PUBLICADA; `null` si no hay ninguna publicada. */
  convocados: string[] | null;
  /** Fichas de los capitanes del equipo de la jornada (`team_captains`). */
  capitanes: string[];
};

export type MotivoSinCocheJornada = "en_casa" | "jugada" | "sin_convocatoria" | "no_convocado";

/** Quiénes pueden ofrecer coche o coger plaza: convocados + capitanes, sin repetir. */
export function participantesDeJornada(j: JornadaParaCoches): string[] {
  if (j.convocados === null) return [];
  return [...new Set([...j.convocados, ...j.capitanes])];
}

/**
 * ¿Puede este socio ofrecer coche o coger plaza en esta jornada? Bajarse de un coche o
 * quitar el propio NO pasa por aquí: salir de un coche se puede siempre.
 */
export function puedeUsarCochesDeJornada(
  playerId: string | null,
  j: JornadaParaCoches
): { puede: true } | { puede: false; motivo: MotivoSinCocheJornada } {
  if (j.esLocal) return { puede: false, motivo: "en_casa" };
  if (j.estado === "jugado") return { puede: false, motivo: "jugada" };
  if (j.convocados === null) return { puede: false, motivo: "sin_convocatoria" };
  if (!playerId || !participantesDeJornada(j).includes(playerId)) {
    return { puede: false, motivo: "no_convocado" };
  }
  return { puede: true };
}

/** Todos los participantes "van": ver la cabecera. */
export function asistenciasDeJornada(participantes: string[]): Asistencias {
  return Object.fromEntries(participantes.map((p) => [p, "voy" as const]));
}

/**
 * Qué hacer con los coches de una jornada cuando se PUBLICA una convocatoria (también al
 * volver a publicar tras corregirla). "Quién sale" se calcula contra los propios coches:
 * quien va en uno o lo conduce y ya no es participante (ni convocado ni capitán).
 * Para los coches no hace falta la versión anterior de la convocatoria: los coches SON
 * lo de antes. (La 0056 sí guarda la lista anterior, `lineups.convocados_anteriores`,
 * pero solo para el aviso "Ya no estás convocado"; los coches no la usan.)
 *
 * - Pasajero que sale: se le libera la plaza y se avisa al conductor.
 * - Conductor que sale (decisión de Claude, para el propietario): si su coche va VACÍO
 *   (o se queda vacío porque salen también todos sus pasajeros) se quita; si lleva gente,
 *   el coche SE QUEDA y se le avisa a él para que decida. Es la misma línea que
 *   `efectosDeCambiarAsistencia`/`puedeCambiarAsistencia` en los torneos: quitarle el
 *   transporte a varias personas como efecto secundario de otro gesto (aquí, el del
 *   capitán) es demasiada consecuencia; y quizá lleva el coche igual aunque no juegue.
 *   Al conductor que sale no se le manda además "se ha liberado una plaza": un solo aviso.
 */
export function limpiezaTrasPublicar(
  estado: Estado,
  participantes: string[]
): { cambios: Cambio[]; avisos: Aviso[] } {
  const siguen = new Set(participantes);
  const cambios: Cambio[] = [];
  const avisos: Aviso[] = [];

  const asientosFuera = estado.asientos.filter((a) => !siguen.has(a.playerId));
  for (const a of asientosFuera) {
    cambios.push({ tipo: "liberar_plaza", cocheId: a.cocheId, playerId: a.playerId });
    const coche = estado.coches.find((c) => c.id === a.cocheId);
    if (coche && siguen.has(coche.conductorId)) {
      avisos.push({
        tipo: "plaza_liberada",
        destinatarioId: coche.conductorId,
        pasajeroId: a.playerId,
        motivo: "no_convocado",
      });
    }
  }

  for (const coche of estado.coches) {
    if (siguen.has(coche.conductorId)) continue;
    const quedan = estado.asientos.filter(
      (a) => a.cocheId === coche.id && siguen.has(a.playerId)
    ).length;
    if (quedan === 0) cambios.push({ tipo: "borrar_coche", cocheId: coche.id });
    avisos.push({
      tipo: "conductor_fuera",
      destinatarioId: coche.conductorId,
      cocheId: coche.id,
      pasajeros: quedan,
      cocheQuitado: quedan === 0,
    });
  }

  return { cambios, avisos };
}

/** Una cuenta con su ficha, tal como se lee de `profiles` + `players`. */
export type CuentaConFicha = {
  userId: string;
  playerId: string;
  activo: boolean | null;
  dePrueba: boolean | null;
};

/**
 * A quién se avisa de "X lleva coche a <jornada>": a los CONVOCADOS (no al capitán que
 * no juega, no al conductor) con cuenta y ficha activa — una baja no va.
 *
 * Fichas de prueba: en un equipo de verdad, fuera (como `fichasQueReciben` de la
 * disponibilidad); en un equipo de PRUEBA, SOLO ellas, para que el ensayo se pueda
 * probar de punta a punta sin que ningún socio real reciba nada.
 */
export function destinatariosCocheNuevo(
  cuentas: readonly CuentaConFicha[],
  datos: { convocados: string[]; conductorId: string; equipoDePrueba: boolean }
): string[] {
  const convocados = new Set(datos.convocados);
  return cuentas
    .filter(
      (c) =>
        convocados.has(c.playerId) &&
        c.playerId !== datos.conductorId &&
        c.activo === true &&
        (c.dePrueba === true) === datos.equipoDePrueba
    )
    .map((c) => c.userId);
}

/**
 * ¿Faltan coches para esta jornada? (2026-12-07, pedido del propietario). En los torneos
 * de fuera ya salía "Hace falta otro coche"; en las jornadas, un coche lleno dejaba a los
 * demás sin "Me apunto" y nadie se enteraba de que se habían quedado fuera.
 *
 * - CUENTAN SOLO LOS CONVOCADOS: el capitán que no juega puede no viajar. Si conduce, sus
 *   plazas sí cuentan.
 * - SIN NINGÚN COCHE NO SE DICE NADA: en la jornada no se pregunta "¿cómo vas?", y un
 *   convocado sin coche puede ir por su cuenta. El aviso salta cuando ya se está
 *   organizando (hay algún coche) y los que quedan no caben en las plazas libres.
 *
 * `null` = no hay que avisar. Si no, quiénes no tienen sitio y cuántas plazas quedan.
 */
export function faltanCochesEnJornada(
  j: JornadaParaCoches,
  transporte: { coches: Coche[]; asientos: Asiento[] }
): { sinCoche: string[]; plazasLibres: number } | null {
  if (j.esLocal || j.estado === "jugado" || j.convocados === null) return null;
  if (transporte.coches.length === 0) return null;
  const r = resumenTransporte({
    ...transporte,
    asistencias: asistenciasDeJornada(j.convocados),
  });
  return r.faltanPlazas ? { sinCoche: r.sinPlaza, plazasLibres: r.plazasLibres } : null;
}
