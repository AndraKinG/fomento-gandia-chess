/**
 * ¿Puede un socio apuntarse (o desapuntarse) SOLO a un torneo del club?
 *
 * Lo usan la pantalla (para decidir si enseña el botón) y la acción `apuntarme` (para
 * negar): si dijeran cosas distintas saldría un botón que el servidor rechaza. Diseño en
 * `docs/superpowers/specs/2026-12-05-autoinscripcion-design.md`.
 *
 * La junta NO pasa por aquí: su lista de casillas (`cambiarInscripcion`) apunta a
 * cualquiera, también a socios sin cuenta.
 */

export type ParaApuntarse = {
  /** La ficha vinculada a la cuenta de quien pide; null si no tiene. */
  miFicha: string | null;
  /** Dónde se lleva: solo los de la app admiten apuntarse aquí. */
  organizadoEn: "app" | "chesspairings";
  /** `club_tournaments.estado`. */
  estadoTorneo: string;
  /** Si el torneo tiene ya alguna ronda generada. */
  hayRondas: boolean;
  /** `players.activo` de su ficha: false = dado de baja. */
  fichaActiva: boolean;
  /** true para apuntarse, false para desapuntarse. */
  apuntar: boolean;
  /** Torneo por parejas (0062): se apunta la pareja, y eso lo hace la junta. */
  porParejas?: boolean;
};

export const NO_TIENE_FICHA =
  "Para apuntarte necesitas tener tu ficha del club vinculada a tu cuenta.";
export const YA_CERRADO =
  "El torneo ya ha empezado: la lista de inscritos está cerrada. Si hace falta un cambio, habla con la junta.";
export const SOLO_APP =
  "Este torneo se lleva en ChessPairings: las inscripciones van como digan sus bases (normalmente, por el WhatsApp del club).";
export const POR_PAREJAS_SOLO_JUNTA =
  "Este torneo es por parejas: las parejas las forma la junta. Díselo si quieres jugar.";
export const DE_BAJA =
  "Tu ficha está dada de baja en el club. Habla con la junta si quieres apuntarte.";

/** El motivo por el que NO puede, o null si puede. */
export function motivoParaNoApuntarse(d: ParaApuntarse): string | null {
  if (!d.miFicha) return NO_TIENE_FICHA;
  // En los de ChessPairings las inscripciones NO son de la app (decisión del propietario,
  // 2026-10-07): la lista de inscritos ni se enseña, y apuntarse aquí sería escribir en
  // una lista que nadie mira.
  if (d.organizadoEn !== "app") return SOLO_APP;
  if (d.porParejas) return POR_PAREJAS_SOLO_JUNTA;
  if (d.estadoTorneo !== "inscripcion" || d.hayRondas) return YA_CERRADO;
  // Desapuntarse se deja siempre mientras la lista esté abierta: alguien de baja que
  // seguía inscrito no tiene por qué quedarse dentro.
  if (d.apuntar && !d.fichaActiva) return DE_BAJA;
  return null;
}

/**
 * Si la pantalla enseña el bloque de "Apuntarme" a quien mira. Fuera de inscripción o
 * sin ficha no se enseña nada (la lista cerrada ya lo dice la junta con su texto); de
 * baja sí, con el motivo en vez del botón, para que sepa por qué no puede.
 */
export function mostrarApuntarme(
  d: Pick<ParaApuntarse, "miFicha" | "organizadoEn" | "estadoTorneo" | "hayRondas" | "porParejas">
): boolean {
  return (
    Boolean(d.miFicha) &&
    d.organizadoEn === "app" &&
    !d.porParejas &&
    d.estadoTorneo === "inscripcion" &&
    !d.hayRondas
  );
}

/** Si dos listas de fichas tienen las mismas, sin mirar el orden ni repetidas. */
export function mismasFichas(a: readonly string[], b: readonly string[]): boolean {
  const sa = new Set(a);
  const sb = new Set(b);
  return sa.size === sb.size && [...sa].every((f) => sb.has(f));
}

/**
 * Lo que se ve del torneo justo después de apuntarse o desapuntarse, si en ese instante
 * la junta estaba generando la ronda 1 (ver `apuntarme`).
 */
export type VistaTrasEmpezar = {
  estadoTorneo: string;
  /** La ronda 1 si ya existe; null si aún no. */
  ronda: { descansa: string | null } | null;
  /** Las partidas de esa ronda. Se escriben todas de una vez: o están todas o ninguna. */
  pares: readonly { blancas: string; negras: string }[];
};

/**
 * Qué ha pasado con quien se apuntaba o desapuntaba mientras empezaba el torneo:
 * - "abierto": el torneo sigue (o ha vuelto) en inscripción sin ronda: lo hecho vale.
 * - "dentro": la ronda 1 ya está y SALE en ella (mesa o descanso): está emparejado.
 * - "fuera": la ronda 1 ya está y NO sale en ella, o el torneo se ha cerrado sin rondas.
 * - "esperar": aún se está escribiendo; hay que volver a mirar.
 *
 * Se decide por la ronda escrita y no por el estado porque solo ella dice a quién se
 * emparejó de verdad: la junta pudo leer la lista antes o después del cambio.
 */
export function desenlaceTrasEmpezar(
  v: VistaTrasEmpezar,
  miFicha: string
): "abierto" | "dentro" | "fuera" | "esperar" {
  if (v.estadoTorneo === "inscripcion" && v.ronda === null) return "abierto";
  if (v.estadoTorneo === "terminado" && v.ronda === null) return "fuera";
  if (v.ronda === null || v.pares.length === 0) return "esperar";
  const sale =
    v.ronda.descansa === miFicha ||
    v.pares.some((p) => p.blancas === miFicha || p.negras === miFicha);
  return sale ? "dentro" : "fuera";
}
