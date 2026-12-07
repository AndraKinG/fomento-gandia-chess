/**
 * BORRAR LA RONDA QUE SE CONFIRMÓ, NO "LA ÚLTIMA" (auditoría del 2026-12-07).
 *
 * La pantalla pregunta "¿Borrar la ronda 3?" y dice cuántos resultados se pierden. La
 * acción borraba la ronda de número más alto al llegar la petición: si dos de la junta (o
 * la misma persona en dos pestañas) confirmaban a la vez, la primera borraba la 3 y la
 * segunda... la 2, con sus resultados. Ahora la pantalla manda el número que enseñó y
 * solo se borra si sigue siendo la última.
 *
 * `ultima`: número de la última ronda que hay ahora (null si no hay ninguna).
 * `pedida`: el número que se confirmó en la pantalla.
 */
export function motivoParaNoBorrarRonda(ultima: number | null, pedida: number): string | null {
  if (!Number.isInteger(pedida) || pedida < 1) return "Esa ronda no existe.";
  if (ultima == null) return "No hay ninguna ronda que borrar.";
  if (ultima < pedida) return `La ronda ${pedida} ya se ha borrado. Recarga la página.`;
  if (ultima > pedida) {
    return `La ronda ${pedida} ya no es la última (ya hay ronda ${ultima}). Recarga la página.`;
  }
  return null;
}
