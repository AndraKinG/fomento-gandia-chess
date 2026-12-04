/**
 * A qué va un coche: un torneo de fuera o una jornada de Interclubs fuera de casa.
 *
 * La tabla `cars` (migración 0010) ya guarda las dos cosas en dos columnas
 * (`tournament_id` / `match_id`, exactamente una rellena). Este módulo es el ÚNICO
 * sitio que traduce "evento" a columna, para que las acciones, la pantalla y los
 * avisos no lo decidan cada uno a su manera.
 *
 * Módulo PURO: se usa también desde el navegador (`BloqueCoches`).
 */

export type TipoEvento = "torneo" | "jornada";

export type Evento = { tipo: TipoEvento; id: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Valida lo que llega del navegador. Una server action es llamable desde fuera con
 * cualquier argumento, así que el evento no se da por bueno solo porque TypeScript
 * diga que tiene esa forma. Devuelve un objeto NUEVO con solo los dos campos.
 */
export function leerEvento(valor: unknown): Evento | null {
  if (typeof valor !== "object" || valor === null) return null;
  const { tipo, id } = valor as { tipo?: unknown; id?: unknown };
  if (tipo !== "torneo" && tipo !== "jornada") return null;
  if (typeof id !== "string" || !UUID.test(id)) return null;
  return { tipo, id };
}

/** Columna de `cars` / `car_seats` donde vive el evento. */
export function columnaDeEvento(evento: Evento): "tournament_id" | "match_id" {
  return evento.tipo === "torneo" ? "tournament_id" : "match_id";
}

/**
 * Las dos columnas para insertar un coche: una con el id y la otra a null, que es lo
 * que exige el check de la 0010. Explícitas las dos para que nadie pueda mandar la
 * otra rellena.
 */
export function filaDeEvento(evento: Evento): {
  tournament_id: string | null;
  match_id: string | null;
} {
  return evento.tipo === "torneo"
    ? { tournament_id: evento.id, match_id: null }
    : { tournament_id: null, match_id: evento.id };
}

/** Pantalla del evento: a donde llevan los avisos de coches. */
export function urlDeEvento(evento: Evento): string {
  return evento.tipo === "torneo"
    ? `/club/torneos/facv/${evento.id}`
    : `/club/jornadas/${evento.id}`;
}

/** "este torneo" / "esta jornada", para los textos. */
export function esteEvento(tipo: TipoEvento): string {
  return tipo === "torneo" ? "este torneo" : "esta jornada";
}

/**
 * Mensaje de "ya tienes coche". El mismo para la comprobación previa y para el choque
 * 23505 del índice único de la 0055 (doble clic): el socio no tiene por qué saber cuál
 * de las dos lo ha parado.
 */
export function yaTienesCoche(tipo: TipoEvento): string {
  return `Ya tienes un coche ofrecido para ${esteEvento(tipo)}.`;
}
