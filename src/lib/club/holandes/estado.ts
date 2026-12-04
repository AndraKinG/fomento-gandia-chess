import type { RondaJugada } from "../clasificacion";
import type { Color, Flotante, JugadorHolandes } from "./tipos";

const PUNTOS_BLANCAS = { "1": 1, "0.5": 0.5, "0": 0 } as const;

/**
 * Estado de cada jugador para emparejar la ronda siguiente.
 *
 * Una partida sin resultado no cuenta como rival, color ni puntos. Los
 * resultados son siempre desde las blancas ("1" = ganan blancas).
 *
 * Flotantes (Art. 1.4): en una partida entre jugadores con distinta puntuación
 * AL EMPEZAR esa ronda, el de más puntos recibe flotación "abajo" y el otro
 * "arriba"; el descanso cuenta como "abajo". Con los mismos puntos, null. El
 * índice es numero − 1 y se rellena con null donde un jugador no hizo nada.
 */
export function derivarEstado(
  rondas: RondaJugada[],
  inscritos: { ficha: string; tpn: number }[],
  puntosBye: number
): JugadorHolandes[] {
  const jugadores = new Map<string, JugadorHolandes>(
    inscritos.map((i) => [
      i.ficha,
      {
        ficha: i.ficha,
        tpn: i.tpn,
        puntos: 0,
        rivales: [],
        colores: [],
        haTenidoBye: false,
        flotantes: [],
      },
    ])
  );

  const ordenadas = [...rondas].sort((x, y) => x.numero - y.numero);
  const rondasTotales = ordenadas.length ? ordenadas[ordenadas.length - 1].numero : 0;
  for (const j of jugadores.values()) j.flotantes = Array<Flotante>(rondasTotales).fill(null);

  for (const ronda of ordenadas) {
    const idx = ronda.numero - 1;
    // Puntos al empezar la ronda: foto antes de sumar esta.
    const antes = new Map<string, number>();
    for (const [f, j] of jugadores) antes.set(f, j.puntos);

    for (const e of ronda.emparejamientos) {
      if (e.resultado === null) continue;
      const blancas = jugadores.get(e.blancas);
      const negras = jugadores.get(e.negras);
      if (!blancas || !negras) continue;
      const pb = PUNTOS_BLANCAS[e.resultado];
      blancas.puntos += pb;
      negras.puntos += 1 - pb;
      blancas.rivales.push(e.negras);
      negras.rivales.push(e.blancas);
      blancas.colores.push("blancas" satisfies Color);
      negras.colores.push("negras" satisfies Color);

      const pbAntes = antes.get(e.blancas)!;
      const pnAntes = antes.get(e.negras)!;
      if (pbAntes !== pnAntes) {
        const blancasAlto = pbAntes > pnAntes;
        blancas.flotantes[idx] = blancasAlto ? "abajo" : "arriba";
        negras.flotantes[idx] = blancasAlto ? "arriba" : "abajo";
      }
    }

    if (ronda.descansa) {
      const j = jugadores.get(ronda.descansa);
      if (j) {
        j.puntos += puntosBye;
        j.haTenidoBye = true;
        j.flotantes[idx] = "abajo";
      }
    }
  }

  return [...jugadores.values()];
}
