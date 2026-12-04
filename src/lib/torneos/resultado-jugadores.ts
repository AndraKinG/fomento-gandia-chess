/**
 * Reglas de "los jugadores apuntan su resultado" en los torneos del club.
 *
 * PURO a propósito (sin Supabase ni "server-only"): lo usan las acciones de
 * servidor para decidir y la pantalla para pintar, y así las dos dicen lo mismo.
 * El resultado se guarda SIEMPRE desde las blancas ("1" = ganan blancas), pero
 * cada jugador piensa en "gané / tablas / perdí": aquí se traduce en los dos
 * sentidos para que nadie apunte al revés por confundir el color.
 */

export type Valor = "1" | "0.5" | "0";
export type Desenlace = "gane" | "tablas" | "perdi";
export type Color = "blancas" | "negras";
export type Firma = "rival" | "solo" | "junta" | "app";

export function esValor(x: unknown): x is Valor {
  return x === "1" || x === "0.5" || x === "0";
}

export function esDesenlace(x: unknown): x is Desenlace {
  return x === "gane" || x === "tablas" || x === "perdi";
}

/** Gané/Tablas/Perdí de quien juega con `color` → valor desde blancas. */
export function valorDesde(desenlace: Desenlace, color: Color): Valor {
  if (desenlace === "tablas") return "0.5";
  const gananBlancas = (desenlace === "gane") === (color === "blancas");
  return gananBlancas ? "1" : "0";
}

/** Al revés: lo que significa `valor` para quien juega con `color`. */
export function desenlaceDe(valor: Valor, color: Color): Desenlace {
  if (valor === "0.5") return "tablas";
  const gananBlancas = valor === "1";
  return gananBlancas === (color === "blancas") ? "gane" : "perdi";
}

/** "1-0" | "½-½" | "0-1" */
export function marcador(valor: Valor): string {
  return valor === "1" ? "1-0" : valor === "0" ? "0-1" : "½-½";
}

export type ParaDecidir = {
  organizadoEn: "app" | "chesspairings";
  estadoTorneo: "inscripcion" | "en_curso" | "terminado";
  blancasId: string;
  negrasId: string;
  resultado: Valor | null;
  resultadoPropuesto: Valor | null;
  propuestoPor: string | null;
  /** Hay partida en vivo sin terminar y con al menos una jugada. */
  enVivoConJugadas: boolean;
};

export type QuePuede =
  | { tipo: "proponer"; color: Color; rivalId: string }
  | { tipo: "esperando"; color: Color; rivalId: string; propuesto: Valor }
  | { tipo: "responder"; color: Color; rivalId: string; propuesto: Valor }
  | { tipo: "nada"; motivo: string };

/**
 * Qué puede hacer `miFicha` con esta partida. El orden de los motivos importa:
 * primero "no es tuya", para no darle a un ajeno pistas del estado del torneo.
 */
export function quePuede(par: ParaDecidir, miFicha: string | null): QuePuede {
  const soyBlancas = miFicha !== null && miFicha === par.blancasId;
  const soyNegras = miFicha !== null && miFicha === par.negrasId;
  if (!soyBlancas && !soyNegras) return { tipo: "nada", motivo: "Esa partida no es tuya." };
  if (par.organizadoEn !== "app") return { tipo: "nada", motivo: "Este torneo se lleva en ChessPairings." };
  if (par.estadoTorneo !== "en_curso") return { tipo: "nada", motivo: "El torneo no está en curso." };
  if (par.resultado !== null) return { tipo: "nada", motivo: "Esa partida ya tiene resultado." };
  if (par.enVivoConJugadas) {
    return { tipo: "nada", motivo: "Esta partida se está jugando en la app: el resultado se apunta solo." };
  }

  const color: Color = soyBlancas ? "blancas" : "negras";
  const rivalId = soyBlancas ? par.negrasId : par.blancasId;

  if (par.resultadoPropuesto === null || par.propuestoPor === null) return { tipo: "proponer", color, rivalId };
  if (par.propuestoPor === miFicha) return { tipo: "esperando", color, rivalId, propuesto: par.resultadoPropuesto };
  if (par.propuestoPor === rivalId) return { tipo: "responder", color, rivalId, propuesto: par.resultadoPropuesto };
  // Una propuesta de alguien que no juega esta partida hoy no puede existir: solo
  // las acciones escriben `propuesto_por` y siempre con uno de los dos jugadores.
  // Si algún día pasara, aquí se enseña "proponer" pero las acciones no la pisan
  // (solo reescriben la propia o una vacía): la resolvería la junta desde la gestión.
  return { tipo: "proponer", color, rivalId };
}

/** Qué significa un valor para quien lee, en frase corta. */
function fraseDe(propuesto: Valor, colorDeQuienLee: Color): string {
  const d = desenlaceDe(propuesto, colorDeQuienLee);
  return d === "perdi" ? "ganó él" : d === "tablas" ? "hicisteis tablas" : "ganaste tú";
}

/** "Joan dice que ganó él" / "… que ganaste tú" / "… que hicisteis tablas". */
export function loQueDice(nombreProponente: string, propuesto: Valor, colorDeQuienLee: Color): string {
  return `${nombreProponente} dice que ${fraseDe(propuesto, colorDeQuienLee)}`;
}

export function textoFirma(
  f: { firma: Firma | null; firmadoPor: string | null; blancasId: string; negrasId: string },
  nombre: (ficha: string) => string
): string | null {
  switch (f.firma) {
    case "rival":
      return f.firmadoPor ? `lo ha confirmado ${nombre(f.firmadoPor)}` : "lo ha confirmado el rival";
    case "solo": {
      if (!f.firmadoPor) return "lo ha puesto un jugador";
      const elOtro = f.firmadoPor === f.blancasId ? f.negrasId : f.blancasId;
      return `lo ha puesto ${nombre(f.firmadoPor)} (${nombre(elOtro)} no usa la app)`;
    }
    case "junta":
      return f.firmadoPor ? `lo ha puesto la junta (${nombre(f.firmadoPor)})` : "lo ha puesto la junta";
    case "app":
      return "jugada en la app";
    default:
      return null;
  }
}

export function avisoPropuesta(a: {
  proponente: string;
  mesa: number;
  propuesto: Valor;
  colorDelRival: Color;
  torneo: string;
}): { titulo: string; cuerpo: string } {
  return {
    titulo: "Confirma el resultado",
    cuerpo: `${a.proponente} ha apuntado que ${fraseDe(a.propuesto, a.colorDelRival)} en la mesa ${a.mesa} (${a.torneo}). ¿Es así?`,
  };
}

export function avisoRechazo(a: { quienRechaza: string; mesa: number; torneo: string }): {
  titulo: string;
  cuerpo: string;
} {
  return {
    titulo: "Resultado rechazado",
    cuerpo: `${a.quienRechaza} no está de acuerdo con el resultado de la mesa ${a.mesa} (${a.torneo}). Volved a apuntarlo o que lo ponga la junta.`,
  };
}

/**
 * Perfiles a avisar de un rechazo: proponente y creador, sin repetir y sin quien
 * rechaza (no se avisa a uno mismo). `tambienJunta` si no hay creador a quien
 * avisar, para que el rechazo no caiga en saco roto.
 */
export function destinatariosRechazo(a: {
  proponente: string | null;
  creador: string | null;
  quienRechaza: string;
}): { ids: string[]; tambienJunta: boolean } {
  const ids: string[] = [];
  for (const id of [a.proponente, a.creador]) {
    if (id && id !== a.quienRechaza && !ids.includes(id)) ids.push(id);
  }
  return { ids, tambienJunta: a.creador === null };
}

/** Cuántos emparejamientos tienen propuesta y no resultado. */
export function propuestasPendientes(pares: { resultado: Valor | null; resultadoPropuesto: Valor | null }[]): number {
  return pares.filter((p) => p.resultadoPropuesto !== null && p.resultado === null).length;
}
