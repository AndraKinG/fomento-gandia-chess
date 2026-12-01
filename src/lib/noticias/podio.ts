import { nombrePublico } from "./texto";
import type { DatosTorneo } from "./cronica";

type PuestoPodio = DatosTorneo["podio"][number];

/** Tres primeros de la tabla de un torneo de la app. Los puestos van por posición (i + 1),
 *  igual que la pantalla del torneo: los empates no comparten puesto. */
export function podioDeTabla(
  tabla: { ficha: string; puntos: number }[],
  nombres: Map<string, { nombre: string; anonimo: boolean }>
): PuestoPodio[] {
  return tabla.slice(0, 3).map((f, i) => {
    const p = nombres.get(f.ficha);
    // Una ficha de prueba o de baja NO se quita (correría los puestos): se queda sin nombre.
    const nombre = !p || p.anonimo ? "Un jugador del club" : nombrePublico(p.nombre);
    return { puesto: i + 1, nombre, puntos: f.puntos };
  });
}

/** Tres primeros de la clasificación pública de ChessPairings (nombres "Apellidos, Nombre"). */
export function podioDeChessPairings(
  filas: { posicion: number; nombre: string; puntos: number }[]
): PuestoPodio[] {
  return filas
    .slice(0, 3)
    .map((f, i) => ({ puesto: f.posicion > 0 ? f.posicion : i + 1, nombre: nombrePublico(f.nombre), puntos: f.puntos }));
}
