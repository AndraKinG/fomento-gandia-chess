/**
 * Equipos de prueba del Interclubs (`teams.de_prueba`, migración 0055).
 *
 * POR QUÉ: el ensayo general del Interclubs 2027 se hace EN LA APP REAL, con un equipo
 * de prueba (spec 2026-12-03, punto 18). Sus jornadas solo las ven las fichas de prueba
 * y los admins: un socio de verdad no debe ver en Inicio ni en Disponibilidad nada de
 * ese equipo, ni recibir sus avisos.
 *
 * Punto ÚNICO donde se decide quién los ve, para que todas las listas (Inicio,
 * Disponibilidad y las que vengan) digan lo mismo. Puro: recibe lo que ya trae la
 * sesión (`esAdmin` y `fichaDePrueba`, este último leído de `players.de_prueba`).
 */
export function veEquiposDePrueba(
  sesion: { esAdmin: boolean; fichaDePrueba: boolean } | null | undefined
): boolean {
  if (!sesion) return false;
  return sesion.esAdmin || sesion.fichaDePrueba;
}

/**
 * Si un equipo se enseña a quien mira. Sin dato del equipo (embed vacío) o con
 * `de_prueba` nulo se trata como un equipo de verdad: es lo que eran todos antes de la
 * 0055, y esconder una jornada real por un dato que falta sería peor que lo contrario.
 */
export function equipoVisible(
  equipo: { de_prueba?: boolean | null } | null | undefined,
  veDePrueba: boolean
): boolean {
  return veDePrueba || equipo?.de_prueba !== true;
}
