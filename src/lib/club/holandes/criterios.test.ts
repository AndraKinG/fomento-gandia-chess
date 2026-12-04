import { describe, expect, it } from "vitest";
import * as K from "./criterios";
import type { Color, EntradaHolandes, Flotante, JugadorHolandes, Par } from "./tipos";

function jug(ficha: string, extra: Partial<JugadorHolandes> = {}): JugadorHolandes {
  return { ficha, tpn: 1, puntos: 0, rivales: [], colores: [], haTenidoBye: false, flotantes: [], ...extra };
}

/** Ronda 4: los flotantes tienen 3 entradas; la anterior es la [2]. */
function entrada(ronda = 4, rondasTotales = 9): EntradaHolandes {
  return { jugadores: [], ronda, rondasTotales, colorInicial: "blancas", puntosBye: 1 };
}

const conBlancas = (a: JugadorHolandes, b: JugadorHolandes): Par => ({ blancas: a.ficha, negras: b.ficha });

describe("criterios de C.04.3 2.3–2.4", () => {
  it("flotanteDe: 1 = ronda anterior, 2 = hace dos", () => {
    const fl: Flotante[] = ["arriba", "abajo", null];
    const j = jug("a", { flotantes: fl });
    expect(K.flotanteDe(j, 1, entrada())).toBeNull();
    expect(K.flotanteDe(j, 2, entrada())).toBe("abajo");
    expect(K.flotanteDe(j, 3, entrada())).toBe("arriba");
    expect(K.flotanteDe(j, 4, entrada())).toBeNull();
  });

  it("C3: solo cuenta si los dos son no topscorers con la misma absoluta", () => {
    const ww: Color[] = ["blancas", "blancas"];
    const a = jug("a", { colores: ww, puntos: 1 });
    const b = jug("b", { colores: ww, puntos: 1 });
    expect(K.c3MismaPreferenciaAbsoluta(a, b, entrada(3, 9))).toBe(1);
    // Última ronda (3 de 3): 1,5 > (3−1)/2, topscorer → no cuenta.
    expect(K.c3MismaPreferenciaAbsoluta({ ...a, puntos: 1.5 }, b, entrada(3, 3))).toBe(0);
    expect(K.c3MismaPreferenciaAbsoluta(a, jug("c", { colores: ["negras", "negras"] }), entrada(3, 9))).toBe(0);
  });

  it("C5 y C9: solo en el último grupo y con un único descendente", () => {
    const j = jug("a", { puntos: 1.5, colores: ["blancas"] });
    expect(K.c5PuntosDelBye([j], true)).toBe(1.5);
    expect(K.c5PuntosDelBye([j], false)).toBe(0);
    expect(K.c5PuntosDelBye([], true)).toBe(0);
    // Ronda 4 con una sola partida jugada: dos rondas sin jugar.
    expect(K.c9PartidasNoJugadasDelBye([j], true, entrada())).toBe(2);
    expect(K.c9PartidasNoJugadasDelBye([j], false, entrada())).toBe(0);
  });

  it("C6 y C7: cuántos bajan y sus puntos de mayor a menor, con relleno", () => {
    const bajan = [jug("a", { puntos: 1 }), jug("b", { puntos: 2 })];
    expect(K.c6Descendentes(bajan)).toBe(2);
    expect(K.c7PuntosDeLosDescendentes(bajan, 4)).toEqual([2, 1, 0, 0]);
  });

  it("C10 y C11: topscorers y sus rivales, nadie más", () => {
    const ww: Color[] = ["blancas", "blancas"];
    const top = jug("t", { puntos: 2, colores: ww }); // 2 > (3−1)/2 en la última
    const otro = jug("o", { puntos: 1, colores: ["blancas", "blancas"] });
    const final = entrada(3, 3);
    // El rival del topscorer lleva blancas por tercera vez: diferencia +3.
    expect(K.c10DiferenciaMayorQueDos(top, otro, conBlancas(otro, top), final)).toBe(1);
    expect(K.c11TresVecesSeguidas(top, otro, conBlancas(otro, top), final)).toBe(1);
    // Sin topscorers (no es la última ronda) no cuenta.
    expect(K.c10DiferenciaMayorQueDos(top, otro, conBlancas(otro, top), entrada(3, 9))).toBe(0);
    expect(K.c11TresVecesSeguidas(top, otro, conBlancas(otro, top), entrada(3, 9))).toBe(0);
  });

  it("C12 cuenta cualquier preferencia; C13 solo la fuerte", () => {
    const suaveBlancas = jug("s", { colores: ["blancas", "negras"] });
    const fuerteBlancas = jug("f", { colores: ["negras"] });
    // Los dos quieren blancas; las lleva f.
    const par = conBlancas(fuerteBlancas, suaveBlancas);
    expect(K.c12NoRecibenPreferencia(fuerteBlancas, suaveBlancas, par)).toBe(1);
    expect(K.c13NoRecibenPreferenciaFuerte(fuerteBlancas, suaveBlancas, par)).toBe(0);
    const alReves = conBlancas(suaveBlancas, fuerteBlancas);
    expect(K.c13NoRecibenPreferenciaFuerte(fuerteBlancas, suaveBlancas, alReves)).toBe(1);
    // Sin partidas no hay preferencia y no cuenta.
    expect(K.c12NoRecibenPreferencia(jug("x"), jug("y"), conBlancas(jug("x"), jug("y")))).toBe(0);
  });

  it("C14 y C16: residentes que bajan con flotante hacia abajo hace 1 y 2 rondas", () => {
    const e = entrada();
    const ayer = jug("a", { flotantes: [null, null, "abajo"] });
    const anteayer = jug("b", { flotantes: [null, "abajo", null] });
    const subio = jug("c", { flotantes: [null, null, "arriba"] });
    expect(K.c14ResidentesQueBajanYBajaronLaAnterior([ayer, anteayer, subio], e)).toBe(1);
    expect(K.c16ResidentesQueBajanYBajaronHaceDos([ayer, anteayer, subio], e)).toBe(1);
  });

  it("C15 y C17: rival de MDP con flotante hacia arriba hace 1 y 2 rondas", () => {
    const e = entrada();
    expect(K.c15RivalDeMdpQueSubioLaAnterior(jug("a", { flotantes: [null, null, "arriba"] }), e)).toBe(1);
    expect(K.c15RivalDeMdpQueSubioLaAnterior(jug("a", { flotantes: [null, null, "abajo"] }), e)).toBe(0);
    expect(K.c17RivalDeMdpQueSubioHaceDos(jug("a", { flotantes: [null, "arriba", null] }), e)).toBe(1);
  });

  it("C18–C21: la diferencia de puntos de la pareja, solo si toca", () => {
    const e = entrada();
    const mdp = jug("m", { puntos: 2.5, flotantes: [null, "abajo", "abajo"] });
    const rival = jug("r", { puntos: 1, flotantes: [null, "arriba", null] });
    expect(K.c18DiferenciaMdpQueBajoLaAnterior(mdp, rival, e)).toBe(1.5);
    expect(K.c19DiferenciaRivalQueSubioLaAnterior(mdp, rival, e)).toBeNull();
    expect(K.c20DiferenciaMdpQueBajoHaceDos(mdp, rival, e)).toBe(1.5);
    expect(K.c21DiferenciaRivalQueSubioHaceDos(mdp, rival, e)).toBe(1.5);
  });
});
