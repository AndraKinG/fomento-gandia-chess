// Módulo PURO (sin Supabase ni React): a quién avisar cuando cambia una convocatoria y
// con qué texto. Lo usan las acciones de `equipos/[id]/convocatoria/actions.ts`.
//
// CÓMO SE AVISA HOY (decisión del 2026-12-03, Interclubs 2027):
//  - Publicar avisa a TODOS los que están en los tableros publicados.
//  - Despublicar avisa a TODOS los que estaban: "La convocatoria de <jornada> se ha
//    retirado; el capitán publicará otra."
//  - Volver a publicar pasa SIEMPRE por despublicar → borrador → publicar: una
//    convocatoria publicada no se edita en sitio (el editor la deja en solo lectura y la
//    0055 rechaza tocar sus tableros fuera del servidor). Así, "lo de antes" no hace falta
//    guardarlo en ningún sitio: quien sale ya recibió la retirada al despublicar, y al
//    publicar de nuevo todos reciben su convocatoria (los que siguen igual también,
//    porque se les dijo que la anterior se había retirado).
//  Por qué no se guarda la versión publicada para comparar: el borrador se edita y se
//  guarda varias veces entre despublicar y publicar, así que los tableros que quedan en
//  la base al despublicar no sobreviven; guardarla exigiría una columna o tabla nueva.
//  Y publicar ENCIMA de una publicada (cambiar tableros de una convocatoria visible para
//  los socios) dejaría, si algo falla a mitad, una convocatoria publicada a medias y sin
//  validar; el borrador intermedio no lo ven los socios.
//
// `cambiosDeConvocatoria` es la regla de a quién afecta un cambio. Hoy las acciones la
// usan con `antes = null` (publicar: todos nuevos) o `ahora = []` (despublicar: todos
// quitados), y para comprobar que lo que quedó en la base es lo que se validó. Si algún
// día se publica encima de una publicada, basta con pasarle la versión anterior: a
// `nuevos` y `cambiados`, su convocatoria; a `quitados`, `textoYaNoConvocado`; a
// `iguales`, nada.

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
