import type { Color, JugadorHolandes, Par } from "./tipos";

/** Art. 1.6: partidas con blancas menos partidas con negras. */
function diferencia(colores: Color[]): number {
  let d = 0;
  for (const c of colores) d += c === "blancas" ? 1 : -1;
  return d;
}

const contrario = (c: Color): Color => (c === "blancas" ? "negras" : "blancas");

type Preferencia = {
  color: Color | null;
  fuerza: "absoluta" | "fuerte" | "suave" | null;
};

/**
 * Preferencia de color (Art. 1.7). Sin partidas jugadas no hay preferencia:
 * el rival ve concedida la suya.
 *
 * - Absoluta: diferencia fuera de ±1, o dos veces seguidas el mismo color.
 * - Fuerte: diferencia de exactamente ±1.
 * - Suave: diferencia 0; toca alternar desde el último color.
 */
export function preferencia(j: JugadorHolandes): Preferencia {
  const c = j.colores;
  if (c.length === 0) return { color: null, fuerza: null };
  const d = diferencia(c);
  const ultimo = c[c.length - 1];
  const dosIguales = c.length >= 2 && c[c.length - 2] === ultimo;

  // Si |d| > 1 y los dos últimos colores apuntan al revés, manda la diferencia
  // (la FIDE no lo dice; no se da en un sorteo holandés normal).
  if (d > 1) return { color: "negras", fuerza: "absoluta" };
  if (d < -1) return { color: "blancas", fuerza: "absoluta" };
  if (dosIguales) return { color: contrario(ultimo), fuerza: "absoluta" };
  if (d === 1) return { color: "negras", fuerza: "fuerte" };
  if (d === -1) return { color: "blancas", fuerza: "fuerte" };
  return { color: contrario(ultimo), fuerza: "suave" };
}

const RANGO = { absoluta: 3, fuerte: 2, suave: 1 } as const;

/** Art. 1.2: más puntos primero; a igualdad, menor TPN. */
function mejorClasificado(a: JugadorHolandes, b: JugadorHolandes): JugadorHolandes {
  if (a.puntos !== b.puntos) return a.puntos > b.puntos ? a : b;
  return a.tpn < b.tpn ? a : b;
}

function par(conBlancas: JugadorHolandes, conNegras: JugadorHolandes): Par {
  return { blancas: conBlancas.ficha, negras: conNegras.ficha };
}

/**
 * Colores de una pareja (Art. 5.2), en orden de prioridad:
 * 5.2.1 contentar a los dos; 5.2.2 la preferencia más fuerte (entre dos
 * absolutas, la diferencia de color más ancha); 5.2.3 alternar desde la última
 * vez que llevaron colores distintos; 5.2.4 la preferencia del mejor
 * clasificado; 5.2.5 el mejor clasificado lleva el color inicial si su TPN es
 * impar y el contrario si es par.
 *
 * Los colores solo cuentan partidas jugadas y C.04.2 3.4 manda alinearlas por
 * el FINAL: las rondas no jugadas se tratan como si estuvieran al principio.
 * Por eso se compara la k-ésima partida contando desde la última de cada uno.
 */
export function asignarColores(
  a: JugadorHolandes,
  b: JugadorHolandes,
  colorInicial: Color
): Par {
  const pa = preferencia(a);
  const pb = preferencia(b);

  // 5.2.1: nadie choca (uno sin preferencia o preferencias contrarias).
  if (pa.color === null && pb.color === null) {
    // sin partidas ninguno: salta a 5.2.5 más abajo
  } else if (pb.color === null) {
    return pa.color === "blancas" ? par(a, b) : par(b, a);
  } else if (pa.color === null) {
    return pb.color === "blancas" ? par(b, a) : par(a, b);
  } else if (pa.color !== pb.color) {
    return pa.color === "blancas" ? par(a, b) : par(b, a);
  } else {
    // 5.2.2: misma preferencia; manda la más fuerte.
    const ra = RANGO[pa.fuerza!];
    const rb = RANGO[pb.fuerza!];
    if (ra !== rb) {
      const gana = ra > rb ? a : b;
      return pa.color === "blancas" ? par(gana, gana === a ? b : a) : par(gana === a ? b : a, gana);
    }
    // Dos absolutas: la diferencia de color más ancha.
    if (pa.fuerza === "absoluta") {
      const da = Math.abs(diferencia(a.colores));
      const db = Math.abs(diferencia(b.colores));
      if (da !== db) {
        const gana = da > db ? a : b;
        const otro = gana === a ? b : a;
        return pa.color === "blancas" ? par(gana, otro) : par(otro, gana);
      }
    }

    // 5.2.3: alternar desde la última partida con colores distintos.
    const la = a.colores.length;
    const lb = b.colores.length;
    for (let k = 0; k < Math.min(la, lb); k++) {
      const ca = a.colores[la - 1 - k];
      if (ca !== b.colores[lb - 1 - k]) {
        return ca === "blancas" ? par(b, a) : par(a, b);
      }
    }

    // 5.2.4: la preferencia del mejor clasificado.
    const mejor = mejorClasificado(a, b);
    const otro = mejor === a ? b : a;
    return pa.color === "blancas" ? par(mejor, otro) : par(otro, mejor);
  }

  // 5.2.5: sin preferencias, el mejor clasificado según la paridad de su TPN.
  const mejor = mejorClasificado(a, b);
  const otro = mejor === a ? b : a;
  const colorMejor = mejor.tpn % 2 === 1 ? colorInicial : contrario(colorInicial);
  return colorMejor === "blancas" ? par(mejor, otro) : par(otro, mejor);
}
