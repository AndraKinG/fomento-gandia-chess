import { equipoVisible } from "@/lib/club/equipos-de-prueba";

/**
 * Lo que Inicio cuenta del Interclubs a cada socio (spec 2026-12-03, punto 7).
 *
 * "MIS EQUIPOS" = los equipos de las temporadas en cuyo orden de fuerza está el socio.
 * El orden de fuerza es UNO por temporada para todo el club (A, B y C salen de la misma
 * lista), así que no se intenta adivinar a qué bloque pertenece: eso depende del
 * reglamento (Bloque 2 del diseño, sin tocar). Lo que sí cambia con esta regla es que
 * un socio que no está en el orden (o que solo está en el de una temporada vieja) ve la
 * próxima del club, y que lo de las temporadas en las que no juega no le cuenta.
 */

/**
 * Las jornadas que le tocan al socio: las de sus equipos si alguna lo es y, si no, las
 * del club entero. `jornadas` llega ya ordenada por fecha y sin los equipos de prueba
 * que no le toca ver.
 *
 * El "si ninguna es suya, todas" cubre también al socio que solo está en el orden de
 * una temporada vieja: sus equipos ya no juegan, y dejarle Inicio sin jornada mientras
 * el club sí juega diría algo falso.
 */
export function jornadasDelSocio<T extends { team_id: string }>(
  jornadas: readonly T[],
  misEquipos: ReadonlySet<string>
): T[] {
  const mias = jornadas.filter((j) => misEquipos.has(j.team_id));
  return mias.length > 0 ? mias : [...jornadas];
}

export type FilaConvocatoria = {
  matchId: string;
  fechaHora: string | null;
  tablero: number;
  equipo: string;
  de_prueba: boolean | null;
};

/**
 * La convocatoria publicada más cercana que aún no ha empezado, o null. Las de equipos
 * de prueba solo para quien puede verlos (`veEquiposDePrueba`).
 */
export function convocatoriaMasProxima(
  filas: readonly FilaConvocatoria[],
  ahoraISO: string,
  veDePrueba: boolean
): FilaConvocatoria | null {
  const ahora = new Date(ahoraISO).getTime();
  const futuras = filas
    .filter((f) => equipoVisible(f, veDePrueba))
    .filter((f): f is FilaConvocatoria & { fechaHora: string } => {
      if (!f.fechaHora) return false;
      const t = new Date(f.fechaHora).getTime();
      return !Number.isNaN(t) && t >= ahora;
    })
    .sort((a, b) => new Date(a.fechaHora).getTime() - new Date(b.fechaHora).getTime());
  return futuras[0] ?? null;
}

/** "Estás convocado: <equipo> · tablero N · <fecha hora Madrid>". */
export function textoConvocado(c: { equipo: string; tablero: number; fechaTexto: string }): string {
  return `Estás convocado: ${c.equipo} · tablero ${c.tablero} · ${c.fechaTexto}`;
}
