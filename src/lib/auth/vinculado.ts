import type { Sesion } from "@/lib/auth/sesion";

/**
 * true si la sesión puede entrar en lo que exige ficha del club aprobada: tiene ficha
 * o es admin (un admin sin ficha administra el club sin ser jugador).
 *
 * Es LA regla del layout de `/club/(vinculado)`, y la repiten las páginas de ese grupo
 * que leen con la clave de servicio: en Next 16 un layout no impide que la página se
 * ejecute ni que salga en el payload RSC (docs/decisiones.md, "Las páginas de admin
 * comprueban admin ellas mismas"). Con el cliente de usuario no hace falta repetirla,
 * porque ahí la barrera es la RLS de la 0009.
 */
export function entraEnElClub(
  sesion: Pick<Sesion, "playerId" | "esAdmin"> | null
): boolean {
  if (!sesion) return false;
  return sesion.playerId != null || sesion.esAdmin;
}
