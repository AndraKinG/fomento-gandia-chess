import type { RondaJugada } from "../clasificacion";
import {
  puntosDeSituacion,
  situaciones,
  SIN_REGLA,
  type DescansoPedido,
  type Participacion,
  type ReglaDescansos,
} from "../situacion";
import type { Color, Flotante, JugadorHolandes } from "./tipos";

/**
 * Estado de cada jugador para emparejar la ronda siguiente.
 *
 * Sale de `situaciones` (`../situacion.ts`), la misma fuente que la clasificación:
 * - PUNTOS: de todo, también incomparecencias, descanso del impar y descansos pedidos.
 * - RIVALES y COLORES: solo partidas JUGADAS. Una incomparecencia no cuenta: los dos
 *   pueden volver a emparejarse y no gasta color (C.04.2 3.4 y 3.5).
 * - `haTenidoBye` (C2): el descanso del impar, o haber sumado SIN JUGAR los puntos de una
 *   victoria (victoria por incomparecencia, C.04.1 regla 4).
 * - FLOTANTES (C.04.3 1.4): en una partida entre jugadores con distinta puntuación AL
 *   EMPEZAR esa ronda, el de más puntos recibe "abajo" y el otro "arriba". Además
 *   reciben "abajo" el descanso del impar y quien, sin jugar, suma más que una derrota
 *   (victoria por incomparecencia, descanso pedido de ½) (1.4.3). Nadie más (1.4.4). El
 *   índice es numero − 1 y se rellena con null donde no hubo flotante.
 *
 * Una partida sin resultado no cuenta para nada. Los resultados van desde las blancas.
 */
export function derivarEstado(
  rondas: RondaJugada[],
  inscritos: ({ ficha: string; tpn: number } & Participacion)[],
  puntosBye: number,
  extra: { pedidos?: DescansoPedido[]; regla?: ReglaDescansos } = {}
): JugadorHolandes[] {
  const ordenadas = [...rondas].sort((x, y) => x.numero - y.numero);
  const ultimaRonda = ordenadas.length ? ordenadas[ordenadas.length - 1].numero : 0;
  const sits = situaciones(ordenadas, inscritos, extra.pedidos ?? [], extra.regla ?? SIN_REGLA);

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
        flotantes: Array<Flotante>(ultimaRonda).fill(null),
      },
    ])
  );

  for (const ronda of ordenadas) {
    const idx = ronda.numero - 1;
    // Puntos al empezar la ronda: foto antes de sumar esta.
    const antes = new Map<string, number>();
    for (const [f, j] of jugadores) antes.set(f, j.puntos);

    for (const [ficha, j] of jugadores) {
      const s = sits.get(ficha)?.get(ronda.numero);
      if (!s) continue;
      const puntos = puntosDeSituacion(s, puntosBye);
      j.puntos += puntos;
      if (s.tipo === "partida") {
        j.rivales.push(s.rival);
        j.colores.push(s.color satisfies Color);
        const mios = antes.get(ficha)!;
        const suyos = antes.get(s.rival);
        if (suyos !== undefined && mios !== suyos) j.flotantes[idx] = mios > suyos ? "abajo" : "arriba";
      } else if (s.tipo === "descanso") {
        j.haTenidoBye = true;
        j.flotantes[idx] = "abajo";
      } else if (s.tipo === "incomparecencia" && s.gana) {
        j.haTenidoBye = true;
        j.flotantes[idx] = "abajo";
      } else if (s.tipo === "pedido" && puntos > 0) {
        j.flotantes[idx] = "abajo";
      }
    }
  }

  return [...jugadores.values()];
}
