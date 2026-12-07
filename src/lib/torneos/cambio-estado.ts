/**
 * CERRAR Y REABRIR UN TORNEO DEL CLUB, SOLO DESDE DONDE TOCA (auditoría del 2026-12-07).
 *
 * "Cerrar" lleva a terminado desde en curso, o desde inscripción (un torneo de
 * ChessPairings se cierra sin haber pasado nunca por "en curso": sus rondas son de allí y
 * la inscripción, nuestra). "Reabrir" lleva de terminado a en curso. Nada más: volver a
 * inscripción lo hace solo borrar la última ronda, y empezar lo hace solo `generarRonda`
 * (con su cerrojo). La acción escribe con la condición del estado de origen, así que un
 * doble toque o dos de la junta a la vez no hacen el cambio dos veces (ni sacan dos
 * borradores de crónica).
 *
 * Devuelve los estados desde los que se puede llegar, o null si el destino no vale.
 */
export function estadosDeLosQueSeViene(destino: unknown): ("inscripcion" | "en_curso" | "terminado")[] | null {
  if (destino === "terminado") return ["inscripcion", "en_curso"];
  if (destino === "en_curso") return ["terminado"];
  return null;
}
