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

/**
 * Qué equipos son de prueba, tal como se leyó de la base: sus ids o `null` si NO SE
 * SABE (la lectura falló por otra cosa). Se lee con `leerEquiposDePrueba`
 * (`equipos-de-prueba-bd.ts`).
 *
 * POR QUÉ UN CONJUNTO APARTE Y NO `teams(de_prueba)` EN CADA CONSULTA: hasta que se
 * aplique la 0055 la columna no existe, y pedirla dentro de la consulta de jornadas
 * hace fallar LA CONSULTA ENTERA (Inicio se quedaba sin jornadas). Leída aparte, si
 * falla solo se pierde este dato, y se decide con cuidado qué significa ese fallo.
 */
export type EquiposDePrueba = ReadonlySet<string> | null;

type ErrorDeLectura = { code?: string | null; message?: string | null } | null | undefined;

/**
 * Si el error es "la columna `de_prueba` no existe" (la 0055 sin aplicar). `42703` es el
 * código de Postgres para una columna que no existe; `PGRST204`, el de PostgREST cuando
 * no está en su caché del esquema. El texto se mira por si un día llega sin código.
 *
 * EL MENSAJE TIENE QUE NOMBRAR `de_prueba`, también con el código: un 42703 por OTRA
 * columna (un error nuestro en la consulta) no dice nada de si hay equipos de prueba, y
 * tratarlo como "ninguno" enseñaría el ensayo a todo el club.
 */
export function faltaLaColumna(error: ErrorDeLectura): boolean {
  if (!error) return false;
  const texto = error.message ?? "";
  if (!/de_prueba/.test(texto)) return false;
  if (error.code === "42703" || error.code === "PGRST204") return true;
  return /does not exist|schema cache|could not find/i.test(texto);
}

/**
 * Pura: el resultado de `select id from teams where de_prueba` convertido en
 * `EquiposDePrueba`.
 * - Bien → los ids que vengan.
 * - Falta la columna (antes de la 0055) → ninguno: sin la columna NO PUEDE haber
 *   equipos de prueba, así que "todos de verdad" es la verdad, no una suposición.
 * - Cualquier otro error → `null` ("no se sabe"). NO se convierte en "ninguno": un
 *   corte de red no puede enseñar a un socio el equipo del ensayo.
 */
export function equiposDePruebaDeLectura(
  filas: readonly { id: string }[] | null | undefined,
  error: ErrorDeLectura
): EquiposDePrueba {
  if (error) return faltaLaColumna(error) ? new Set<string>() : null;
  return new Set((filas ?? []).map((f) => f.id));
}

/**
 * Si se le enseña a quien mira un equipo (o una jornada de ese equipo) por su id.
 * Quien ve las pruebas lo ve todo. A los demás, si no se sabe qué equipos son de
 * prueba (`null`) o no hay id, NO se les enseña: es el lado seguro (spec 2026-12-03,
 * punto 18: ningún socio ve nada del ensayo).
 */
export function equipoVisiblePorId(
  teamId: string | null | undefined,
  prueba: EquiposDePrueba,
  veDePrueba: boolean
): boolean {
  if (veDePrueba) return true;
  if (prueba === null || !teamId) return false;
  return !prueba.has(teamId);
}

/**
 * Si una ficha embebida (`players(de_prueba)`, objeto o lista según PostgREST) es de
 * prueba. Sin dato, de verdad: `players.de_prueba` existe desde la 0040 y es
 * `not null default false`.
 */
export function fichaEsDePrueba(players: unknown): boolean {
  const ficha = Array.isArray(players) ? players[0] : players;
  return (ficha as { de_prueba?: boolean | null } | null | undefined)?.de_prueba === true;
}

/**
 * EL ENSAYO Y LO DE VERDAD NO SE MEZCLAN (validador, plantilla). Un equipo de verdad
 * cuenta solo con los equipos de verdad de su temporada: si "ENSAYO" entrara en la
 * lista, por orden alfabético se pondría DELANTE de "Fomento de Gandia" y movería los
 * bloques A/B/C de todos. Y un equipo de prueba cuenta solo con los de prueba.
 */
export function equiposDelMismoMundo<E extends { id: string }>(
  equipos: readonly E[],
  prueba: ReadonlySet<string>,
  equipoEsDePrueba: boolean
): E[] {
  return equipos.filter((e) => prueba.has(e.id) === equipoEsDePrueba);
}

/**
 * Lo mismo con el orden de fuerza (uno por temporada para todo el club): un equipo de
 * verdad no ve las fichas de prueba (ni se pueden convocar, ni ocupan sitio en los
 * bloques) y uno de prueba solo ve las de prueba. Así el capitán del ensayo no puede
 * convocar —ni mandar un aviso— a un socio de verdad, ni al revés.
 */
export function ordenDelMismoMundo<F extends { players?: unknown }>(
  filas: readonly F[],
  equipoEsDePrueba: boolean
): F[] {
  return filas.filter((f) => fichaEsDePrueba(f.players) === equipoEsDePrueba);
}
