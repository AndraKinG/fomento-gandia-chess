/**
 * LOS TORNEOS DEL CLUB SE ORDENAN POR AÑOS (2026-12-06, decisión del propietario: "hay
 * que pensar a futuro"). No se guarda nada nuevo: el año sale de la fecha de inicio y,
 * si el torneo aún no la tiene, del día en que se creó (hora de Madrid).
 *
 * El año que se ve por defecto es el actual, y en él salen TAMBIÉN los torneos de otros
 * años que siguen vivos (en inscripción o en juego): uno empezado en diciembre no puede
 * desaparecer de la lista el 1 de enero, ni esconderse el de enero cuya inscripción se
 * abre en diciembre.
 */

export type TorneoConFecha = {
  fecha_inicio: string | null;
  created_at: string;
  estado: string;
};

const ANIO_MADRID = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric" });

/** Año del torneo: el de su fecha de inicio o, sin ella, el de su creación en Madrid. */
export function anioDeTorneo(t: Pick<TorneoConFecha, "fecha_inicio" | "created_at">): number {
  if (t.fecha_inicio) return Number(t.fecha_inicio.slice(0, 4));
  return Number(ANIO_MADRID.format(new Date(t.created_at)));
}

/** Los años con algún torneo, del más nuevo al más viejo; el actual siempre está. */
export function aniosConTorneos(torneos: Pick<TorneoConFecha, "fecha_inicio" | "created_at">[], actual: number): number[] {
  const anios = new Set<number>([actual]);
  for (const t of torneos) anios.add(anioDeTorneo(t));
  return [...anios].sort((a, b) => b - a);
}

/** El año pedido en la dirección si es uno de la lista; si no, el actual. */
export function elegirAnio(pedido: string | undefined, anios: number[], actual: number): number {
  const n = Number(pedido);
  return Number.isInteger(n) && anios.includes(n) ? n : actual;
}

/**
 * Los torneos que se ven en un año: los suyos y, en el actual, TODOS los vivos, sean de
 * antes o del año que viene. Lo del año que viene es de la auditoría del 2026-12-07: en
 * diciembre se abre la inscripción del torneo de enero, y con fecha de 2027 no salía en la
 * vista por defecto, justo cuando hay que apuntarse.
 */
export function torneosDelAnio<T extends TorneoConFecha>(torneos: T[], anio: number, actual: number): T[] {
  return torneos.filter(
    (t) => anioDeTorneo(t) === anio || (anio === actual && t.estado !== "terminado"),
  );
}
