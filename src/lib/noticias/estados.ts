/**
 * Estados y reglas de las noticias del club. Módulo puro, sin base de datos.
 */

export type EstadoNoticia = "borrador" | "publicada" | "descartada";
export type Origen = "interclubs" | "torneo_club" | "propuesta";
export type AccionNoticia = "publicar" | "descartar" | "retirar";

/** Siguiente estado, o `null` si la acción no se permite desde el actual. */
export function siguienteEstado(
  actual: EstadoNoticia,
  accion: AccionNoticia
): EstadoNoticia | null {
  if (actual === "borrador" && accion === "publicar") return "publicada";
  if (actual === "borrador" && accion === "descartar") return "descartada";
  if (actual === "publicada" && accion === "retirar") return "borrador";
  return null;
}

/**
 * Qué hace el generador automático si ya hay una noticia con esa clave.
 * La de una jornada no se rehace nunca (el borrador puede estar editado a
 * mano); la de un torneo se rehace solo mientras siga en borrador, porque los
 * resultados pueden haber cambiado. Publicada o descartada, no se toca.
 */
export function queHacerConExistente(
  existente: { estado: EstadoNoticia } | null,
  origen: "interclubs" | "torneo_club"
): "crear" | "rehacer" | "nada" {
  if (!existente) return "crear";
  if (origen === "torneo_club" && existente.estado === "borrador") return "rehacer";
  return "nada";
}

/**
 * Decisión del propietario: un socio propone como mucho una noticia al día.
 * Si se sube, cambiar o quitar el índice `noticias_una_propuesta_al_dia` (migración 0054),
 * que lo fija en 1 dentro de la base.
 */
export const PROPUESTAS_POR_DIA = 1;

export function puedeProponer(propuestasHoy: number): boolean {
  return propuestasHoy < PROPUESTAS_POR_DIA;
}
