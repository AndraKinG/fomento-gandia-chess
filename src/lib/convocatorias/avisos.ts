// Módulo PURO (sin Supabase ni React): a quién avisar cuando cambia una convocatoria y
// con qué texto. Lo usan las acciones de `equipos/[id]/convocatoria/actions.ts`.
//
// CÓMO SE AVISA HOY (decisión del 2026-12-03, Interclubs 2027; "ya no" desde la 0056):
//  - Publicar avisa a TODOS los que están en los tableros publicados.
//  - Despublicar avisa a TODOS los que estaban: "La convocatoria de <jornada> se ha
//    retirado; el capitán publicará otra."
//  - Volver a publicar pasa SIEMPRE por despublicar → borrador → publicar: una
//    convocatoria publicada no se edita en sitio (el editor la deja en solo lectura y la
//    0055 rechaza tocar sus tableros fuera del servidor). Al publicar de nuevo, todos los
//    de la versión nueva reciben su convocatoria (los que siguen igual también, porque se
//    les dijo que la anterior se había retirado).
//  - Quien estaba en la versión publicada anterior y ya no está recibe además "Ya no estás
//    convocado" (`textoYaNoConvocado`). Para saberlo, despublicar guarda los convocados de
//    ese momento en `lineups.convocados_anteriores` (0056) — los tableros que quedan en la
//    base no sirven, porque el borrador se edita y se guarda varias veces entre medias —,
//    y publicar calcula `quitadosAlRepublicar` y la vuelve a dejar a `null`. Sin la
//    columna (0056 sin aplicar), se salta en silencio (`faltaColumnaConvocadosAnteriores`).
//  Por qué no se publica ENCIMA de una publicada: dejaría, si algo falla a mitad, una
//  convocatoria publicada a medias y sin validar; el borrador intermedio no lo ven los
//  socios.
//
// `cambiosDeConvocatoria` es la regla de a quién afecta un cambio. Las acciones la usan
// con `antes = null` (publicar: todos nuevos) o `ahora = []` (despublicar: todos
// quitados), y para comprobar que lo que quedó en la base es lo que se validó.

/** Un tablero de la convocatoria: quién juega en cuál. */
export type Tablero = { tablero: number; playerId: string };

export type CambiosConvocatoria = {
  /** Están ahora y no estaban. */
  nuevos: string[];
  /** Estaban y siguen, pero en otro tablero (y por tanto, quizá, con otro color). */
  cambiados: string[];
  /** Estaban y ya no están. */
  quitados: string[];
  /** Siguen en el mismo tablero. */
  iguales: string[];
};

/**
 * Compara dos versiones de una convocatoria por `playerId`. "Cambiado" es estar en otro
 * tablero: el color se deduce del tablero y de si se juega en casa (art. 59,
 * `colorDeTablero`), y dentro de la misma jornada eso no cambia, así que otro color
 * implica siempre otro tablero. `antes = null` es "no había versión anterior".
 * Las listas salen en el orden de `ahora` (y `quitados` en el de `antes`).
 */
export function cambiosDeConvocatoria(antes: Tablero[] | null, ahora: Tablero[]): CambiosConvocatoria {
  const tableroAntes = new Map((antes ?? []).map((t) => [t.playerId, t.tablero]));
  const estanAhora = new Set(ahora.map((t) => t.playerId));
  const cambios: CambiosConvocatoria = { nuevos: [], cambiados: [], quitados: [], iguales: [] };

  for (const { playerId, tablero } of ahora) {
    const previo = tableroAntes.get(playerId);
    if (previo === undefined) cambios.nuevos.push(playerId);
    else if (previo !== tablero) cambios.cambiados.push(playerId);
    else cambios.iguales.push(playerId);
  }
  for (const { playerId } of antes ?? []) {
    if (!estanAhora.has(playerId)) cambios.quitados.push(playerId);
  }
  return cambios;
}

/** ¿Son la misma convocatoria (mismos jugadores en los mismos tableros)? */
export function mismaConvocatoria(a: Tablero[], b: Tablero[]): boolean {
  const c = cambiosDeConvocatoria(a, b);
  return c.nuevos.length === 0 && c.cambiados.length === 0 && c.quitados.length === 0;
}

/** Cómo se nombra una jornada en los avisos: "Fomento de Gandia B @ Alzira (09 de enero)". */
export function etiquetaJornada(j: {
  equipoNombre: string;
  esLocal: boolean;
  rival: string;
  fechaTexto: string | null;
}): string {
  const base = `${j.equipoNombre} ${j.esLocal ? "vs" : "@"} ${j.rival}`;
  return j.fechaTexto ? `${base} (${j.fechaTexto})` : base;
}

export function textoRetirada(jornada: string): string {
  return `La convocatoria de ${jornada} se ha retirado; el capitán publicará otra.`;
}

export function textoYaNoConvocado(jornada: string): string {
  return `Ya no estás convocado para ${jornada}.`;
}

/**
 * Los `player_id` de unos tableros, sin vacíos ni repetidos, en orden de aparición: lo
 * que despublicar guarda en `lineups.convocados_anteriores`.
 */
export function convocadosDeTableros(
  tableros: readonly { player_id?: string | null }[] | null | undefined
): string[] {
  const ids = (tableros ?? [])
    .map((t) => t.player_id)
    .filter((id): id is string => typeof id === "string" && id.length > 0);
  return Array.from(new Set(ids));
}

/**
 * A quién avisar "Ya no estás convocado" al volver a publicar: los que estaban en la
 * versión publicada anterior (`anteriores`, de `lineups.convocados_anteriores`) y no
 * están en la nueva. `null` = no hay versión anterior (primera publicación): nadie. Sin
 * repetidos, en el orden de `anteriores`.
 */
export function quitadosAlRepublicar(anteriores: readonly string[] | null | undefined, ahora: Tablero[]): string[] {
  if (!anteriores) return [];
  const estanAhora = new Set(ahora.map((t) => t.playerId));
  return Array.from(new Set(anteriores.filter((id) => typeof id === "string" && id && !estanAhora.has(id))));
}

/**
 * Si el error es "la columna `convocados_anteriores` no existe" (código desplegado antes
 * de aplicar la 0056). `42703`, columna que no existe en Postgres; `PGRST204`, PostgREST
 * no la tiene en su caché del esquema. Como `faltaLaColumna` de
 * `src/lib/club/equipos-de-prueba.ts`: el mensaje TIENE QUE NOMBRAR la columna, para no
 * tragarse un 42703 por otra cosa.
 */
export function faltaColumnaConvocadosAnteriores(
  error: { code?: string | null; message?: string | null } | null | undefined
): boolean {
  if (!error) return false;
  const texto = error.message ?? "";
  if (!/convocados_anteriores/.test(texto)) return false;
  if (error.code === "42703" || error.code === "PGRST204") return true;
  return /does not exist|schema cache|could not find/i.test(texto);
}
