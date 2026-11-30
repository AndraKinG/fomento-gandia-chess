/**
 * El puente del club, pieza a pieza: la animación de la portada en escritorio.
 *
 * QUÉ DIBUJA: el logo del club, que es el Puente del Fomento hecho de ajedrez —un puente
 * atirantado cuya torre es un REY gigante, con los cables bajando hasta el tablero,
 * piezas grandes al fondo y una fila de peones debajo—. Al bajar por la página se
 * construye en el orden en que se levanta un puente de verdad: la torre, el tablero, los
 * cables de dentro hacia fuera, y al final el nombre del club sobre los cables, como en
 * el logo.
 *
 * MÓDULO PURO: dado cuánto se ha bajado (`p`, de 0 a 1), dice dónde está y cuánto se ve
 * cada pieza. Ni DOM ni scroll ni tiempo: así se puede probar que el final es EXACTO
 * (es el dibujo quieto que ve quien pide reducir movimiento) y que nada retrocede al
 * bajar. Quien lo pinta es `src/components/inicio/Puente.tsx`.
 *
 * Las medidas son del `viewBox` del SVG (1200 × 620), no píxeles: el dibujo escala solo.
 */

import type { Silueta } from "./siluetas";

export type Ventana = { inicio: number; duracion: number };

type Pieza = { x: number; y: number; lado: number; pieza: Silueta };

export const ESCENA = {
  ancho: 1200,
  alto: 620,
  /** El rey que hace de torre, ESTIRADO a lo alto: en el logo es una torre esbelta, y la
   *  pieza tal cual (cuadrada) parecía un icono plantado en una raya. El pie sobresale por
   *  debajo del tablero, como en el logo. */
  torre: { x: 255, y: 30, ancho: 150, alto: 480, pieza: "rey" as Silueta },
  /** Donde se atan los cables: la base de la corona del rey. */
  ancla: { x: 330, y: 175 },
  tablero: { y: 400, desde: 40, hasta: 1160, grosor: 9 },
  /** Dónde toca cada cable el tablero: pocos a la izquierda, más a la derecha (el vano largo). */
  cables: [70, 140, 210, 270, 470, 590, 710, 830, 950, 1070].map((x) => ({ x })),
  /** Las piezas grandes de pie sobre el tablero, detrás de los cables. El caballo, negro,
   *  como el caballo verdoso del logo que es lo único con color entre tanta pieza blanca. */
  fondo: [
    { x: 600, y: 214, lado: 190, pieza: "dama" },
    { x: 740, y: 214, lado: 190, pieza: "torre" },
    { x: 880, y: 214, lado: 190, pieza: "alfil" },
    { x: 1000, y: 214, lado: 190, pieza: "caballo" },
  ] satisfies Pieza[],
  /** La fila de peones bajo el tablero. */
  peones: Array.from({ length: 8 }, (_, i) => ({
    x: 470 + i * 84,
    y: 424,
    lado: 100,
    pieza: "peon" as Silueta,
  })) satisfies Pieza[],
};

/** Cuánto sube cada cosa hasta su sitio, en unidades del dibujo. */
const SUBIDA = { rey: 360, fondo: 80, peones: 70 };

/**
 * EL ORDEN DE LA OBRA. Cada cosa tiene su ventana dentro del recorrido, y todas acaban
 * antes de llegar a 1: así el último trozo de bajada enseña el puente terminado, en vez
 * de terminarlo justo cuando se va de la pantalla.
 */
const VENTANAS = {
  rey: { inicio: 0, duracion: 0.2 },
  tablero: { inicio: 0.14, duracion: 0.2 },
  cables: { inicio: 0.3, duracion: 0.12, escalon: 0.03 },
  fondo: { inicio: 0.52, duracion: 0.14, escalon: 0.05 },
  peones: { inicio: 0.62, duracion: 0.12, escalon: 0.03 },
  nombre: { inicio: 0.86, duracion: 0.12 },
};

/**
 * Cuánto ha avanzado algo dentro de su ventana, de 0 a 1, con frenada al final.
 *
 * Frena al llegar (curva cúbica de salida) en vez de ir a velocidad constante: es como
 * se mueve algo pesado que se coloca en su sitio, y en 1 vale exactamente 1.
 */
export function avance(p: number, v: Ventana): number {
  const t = Math.min(1, Math.max(0, (p - v.inicio) / v.duracion));
  return 1 - (1 - t) ** 3;
}

/** LOS CABLES SE TIENDEN DESDE LA TORRE HACIA FUERA: el turno de cada uno sale de su
 *  distancia al ancla, no de su posición en la lista. */
const TURNO_CABLE = (() => {
  const porDistancia = ESCENA.cables
    .map((c, i) => ({ i, d: Math.abs(c.x - ESCENA.ancla.x) }))
    .sort((a, b) => a.d - b.d);
  const turno = new Array<number>(ESCENA.cables.length);
  porDistancia.forEach(({ i }, orden) => (turno[i] = orden));
  return turno;
})();

export type Fotograma = {
  rey: { y: number; opacidad: number };
  /** Cuánto del tablero se ha extendido desde la torre (escala horizontal). */
  tablero: number;
  /** Cuánto se ha tendido cada cable, en el orden de `ESCENA.cables`. */
  cables: number[];
  fondo: { y: number; opacidad: number }[];
  peones: { y: number; opacidad: number }[];
  /** Opacidad del nombre del club sobre los cables. */
  nombre: number;
};

function subida(a: number, distancia: number) {
  return { y: distancia * (1 - a), opacidad: a };
}

/** Cómo está el puente cuando se ha bajado `p` (de 0 a 1) del recorrido. */
export function fotograma(p: number): Fotograma {
  const q = Math.min(1, Math.max(0, p));
  const enCascada = (v: { inicio: number; duracion: number; escalon: number }, turno: number) =>
    avance(q, { inicio: v.inicio + turno * v.escalon, duracion: v.duracion });

  return {
    rey: subida(avance(q, VENTANAS.rey), SUBIDA.rey),
    tablero: avance(q, VENTANAS.tablero),
    cables: ESCENA.cables.map((_, i) => enCascada(VENTANAS.cables, TURNO_CABLE[i])),
    fondo: ESCENA.fondo.map((_, i) => subida(enCascada(VENTANAS.fondo, i), SUBIDA.fondo)),
    peones: ESCENA.peones.map((_, i) => subida(enCascada(VENTANAS.peones, i), SUBIDA.peones)),
    nombre: avance(q, VENTANAS.nombre),
  };
}
