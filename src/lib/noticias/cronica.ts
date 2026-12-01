import { formatearPunto } from "@/lib/marcador";
import { LIMITES, nombrePublico, type Redaccion } from "./texto";

/**
 * Plantillas de las crónicas automáticas (Interclubs y torneos del club).
 * Módulo puro: frases sobrias, sin adjetivos, y siempre dentro de `LIMITES`
 * para que el resultado pase `validarRedaccion`.
 */

export type TableroCronica = {
  tablero: number;
  nuestro: string;
  rival: string;
  resultado: "1" | "0.5" | "0" | null;
  incomparecencia: boolean;
};
export type EquipoCronica = {
  equipo: string;
  categoria: string;
  rival: string;
  enCasa: boolean;
  /** Texto de `marcadorPreferido`, p. ej. "3½ – 2½"; null = sin resultado todavía. */
  marcador: string | null;
  parcial: boolean;
  tableros: TableroCronica[];
  posicion: number | null;
};
/** `fecha`: YYYY-MM-DD en hora de Madrid. */
export type DatosInterclubs = { fecha: string; equipos: EquipoCronica[] };
export type DatosTorneo = {
  nombre: string;
  jugadores: number;
  rondas: number;
  podio: { puesto: number; nombre: string; puntos: number }[];
  conResultados: boolean;
};

export function claveInterclubs(fecha: string): string {
  return `interclubs:${fecha}`;
}

export function claveTorneo(id: string): string {
  return `torneo_club:${id}`;
}

/** Hay crónica si al menos un equipo ya tiene marcador. */
export function hayAlgoQueContar(d: DatosInterclubs): boolean {
  return d.equipos.some((e) => e.marcador !== null);
}

const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

function fechaLarga(fecha: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fecha);
  if (!m) return fecha;
  const mes = MESES[Number(m[2]) - 1];
  return mes ? `${Number(m[3])} de ${mes}` : fecha;
}

/** "1 punto", "½ punto", "4½ puntos": singular solo para 1 y ½. */
function puntosEnLetra(n: number): string {
  const f = formatearPunto(n);
  return `${f} ${f === "1" || f === "½" ? "punto" : "puntos"}`;
}

function recortar(texto: string, max: number): string {
  return texto.length <= max ? texto : `${texto.slice(0, max - 1).trimEnd()}…`;
}

function lineaTablero(t: TableroCronica): string {
  const nuestro = nombrePublico(t.nuestro);
  const rival = nombrePublico(t.rival);
  if (t.incomparecencia) {
    if (t.resultado === "1") return `Tablero ${t.tablero}: punto por incomparecencia para ${nuestro}.`;
    if (t.resultado === "0") return `Tablero ${t.tablero}: punto por incomparecencia para el rival.`;
    return `Tablero ${t.tablero}: sin jugar, sin resultado.`;
  }
  switch (t.resultado) {
    case "1": return `Tablero ${t.tablero}: ${nuestro} ganó a ${rival}.`;
    case "0": return `Tablero ${t.tablero}: ${nuestro} perdió ante ${rival}.`;
    case "0.5": return `Tablero ${t.tablero}: ${nuestro} y ${rival} firmaron tablas.`;
    default: return `Tablero ${t.tablero}: ${nuestro} y ${rival}, sin resultado.`;
  }
}

function parrafoEquipo(e: EquipoCronica, conTableros: boolean): string {
  const lugar = e.enCasa ? "en casa" : "fuera";
  const cabecera = `${e.equipo} (${e.categoria}), ${lugar} ante ${e.rival}`;
  if (e.marcador === null) return `${cabecera}: sin resultado todavía.`;
  const parcial = e.parcial ? " (resultado parcial)" : "";
  const puesto = e.posicion !== null ? ` Ocupa el puesto ${e.posicion} de la clasificación.` : "";
  const lineas = [`${cabecera}: ${e.marcador}${parcial}.${puesto}`];
  if (conTableros) lineas.push(...e.tableros.map(lineaTablero));
  return lineas.join("\n");
}

export function plantillaInterclubs(d: DatosInterclubs): Redaccion {
  const dia = fechaLarga(d.fecha);
  const titulo = recortar(`Interclubs: jornada del ${dia}`, LIMITES.titulo);
  const conResultado = d.equipos.filter((e) => e.marcador !== null).length;
  const entradilla = recortar(
    `Resultados de la jornada del ${dia}: ${conResultado} de ${d.equipos.length} ${d.equipos.length === 1 ? "equipo" : "equipos"} del club con resultado.`,
    LIMITES.entradilla
  );
  // Si con el detalle de tableros no cabe, se quita; es lo más prescindible.
  let cuerpo = d.equipos.map((e) => parrafoEquipo(e, true)).join("\n\n");
  if (cuerpo.length > LIMITES.cuerpo) {
    cuerpo = d.equipos.map((e) => parrafoEquipo(e, false)).join("\n\n");
  }
  if (cuerpo.length > LIMITES.cuerpo) {
    // Último recurso: cortar por párrafos enteros.
    const trozos: string[] = [];
    let largo = 0;
    for (const e of d.equipos) {
      const p = parrafoEquipo(e, false);
      const nuevo = largo + p.length + (trozos.length ? 2 : 0);
      if (nuevo > LIMITES.cuerpo) break;
      trozos.push(p);
      largo = nuevo;
    }
    cuerpo = trozos.join("\n\n") || recortar(cuerpo, LIMITES.cuerpo);
  }
  return { titulo, entradilla, cuerpo };
}

/** Un torneo se redacta si tuvo al menos dos jugadores y ya hay resultados. */
export function debeRedactarTorneo(d: DatosTorneo): boolean {
  return d.jugadores >= 2 && d.conResultados;
}

export function plantillaTorneo(d: DatosTorneo): Redaccion {
  const titulo = recortar(`${d.nombre}: resultados`, LIMITES.titulo);
  const entradilla = recortar(
    `${d.nombre} reunió a ${d.jugadores} jugadores en ${d.rondas} ${d.rondas === 1 ? "ronda" : "rondas"}.`,
    LIMITES.entradilla
  );
  const lineas = [entradilla];
  if (d.podio.length > 0) {
    lineas.push(
      "Clasificación:\n" +
        d.podio
          .map((p) => `${p.puesto}. ${nombrePublico(p.nombre)}, ${puntosEnLetra(p.puntos)}`)
          .join("\n")
    );
  }
  return { titulo, entradilla, cuerpo: recortar(lineas.join("\n\n"), LIMITES.cuerpo) };
}
