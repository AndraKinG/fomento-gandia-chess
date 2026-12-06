/**
 * Cambiar un emparejamiento a mano (la junta, como árbitro): qué se comprueba y de qué se
 * avisa. Módulo PURO (spec 2026-12-06-ausencias-retiradas-incomparecencias).
 *
 * FIDE C.04.2 4.4: el árbitro solo cambia emparejamientos publicados en casos tasados
 * (revancha accidental, un tardío, imprevistos). La app lo PERMITE y AVISA; no limita los
 * casos, porque los imprevistos de un club no caben en una lista.
 *
 * Lo que sí es un error (no se guarda): que la ronda nueva no tenga exactamente a los
 * mismos jugadores que la de antes (nadie entra, nadie sale, nadie dos veces), o una mesa
 * con alguien contra sí mismo. Para sacar o meter a alguien están los descansos pedidos,
 * la retirada y la incorporación tardía.
 */

import type { RondaJugada } from "./clasificacion";
import type { Emparejamiento } from "./emparejar";
import { repiteEnfrentamiento } from "./emparejar";
import { derivarEstado } from "./holandes/estado";
import type { DescansoPedido, Participacion, ReglaDescansos } from "./situacion";

export type RondaPropuesta = { emparejamientos: Emparejamiento[]; descansa: string | null };

/** null si vale; si no, el motivo para no guardarla. */
export function errorDeCambio(antes: RondaPropuesta, despues: RondaPropuesta): string | null {
  if (despues.emparejamientos.length === 0) return "La ronda tiene que tener al menos una mesa.";
  if (despues.emparejamientos.some((e) => e.blancas === e.negras)) {
    return "Un jugador no puede jugar contra sí mismo.";
  }
  const lista = (r: RondaPropuesta) =>
    [...r.emparejamientos.flatMap((e) => [e.blancas, e.negras]), ...(r.descansa ? [r.descansa] : [])].sort();
  const a = lista(antes);
  const d = lista(despues);
  if (new Set(d).size !== d.length) return "Hay un jugador en dos sitios a la vez.";
  if (a.length !== d.length || a.some((f, i) => f !== d[i])) {
    return "La ronda tiene que tener a los mismos jugadores que antes. Para sacar a alguien, usa su descanso o su retirada.";
  }
  return null;
}

/**
 * Avisos de un cambio que se guarda igual: revanchas, colores que rompen las reglas
 * absolutas (tercera vez seguida con el mismo color, o tres más de uno que del otro:
 * C.04.1 c y d) y un descanso para quien ya lo tuvo (C.04.1 regla 4).
 *
 * `previas` son las rondas de ANTES de la que se cambia. `nombre` traduce ficha a nombre.
 */
export function avisosDeCambio(
  previas: RondaJugada[],
  inscritos: ({ ficha: string; tpn: number } & Participacion)[],
  propuesta: RondaPropuesta,
  nombre: (ficha: string) => string,
  extra: { pedidos?: DescansoPedido[]; regla?: ReglaDescansos; puntosBye: number }
): string[] {
  const avisos: string[] = [];
  const estado = new Map(
    derivarEstado(previas, inscritos, extra.puntosBye, { pedidos: extra.pedidos, regla: extra.regla }).map((j) => [
      j.ficha,
      j,
    ])
  );

  // Todas las revanchas, no solo la primera.
  for (const e of propuesta.emparejamientos) {
    if (repiteEnfrentamiento(previas, [e])) {
      avisos.push(`${nombre(e.blancas)} y ${nombre(e.negras)} ya han jugado entre ellos.`);
    }
  }

  for (const e of propuesta.emparejamientos) {
    for (const [ficha, color] of [
      [e.blancas, "blancas"],
      [e.negras, "negras"],
    ] as const) {
      const colores = estado.get(ficha)?.colores ?? [];
      const n = colores.length;
      if (n >= 2 && colores[n - 1] === color && colores[n - 2] === color) {
        avisos.push(`${nombre(ficha)} llevaría ${color} por tercera vez seguida.`);
        continue;
      }
      const mismos = colores.filter((c) => c === color).length + 1;
      const otros = colores.length - (mismos - 1);
      if (mismos - otros > 2) avisos.push(`${nombre(ficha)} llevaría tres ${color} más que del otro color.`);
    }
  }

  if (propuesta.descansa && estado.get(propuesta.descansa)?.haTenidoBye) {
    avisos.push(`${nombre(propuesta.descansa)} ya ha descansado (o ganado sin jugar) antes en este torneo.`);
  }
  return avisos;
}
