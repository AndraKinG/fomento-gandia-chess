// Módulo PURO (sin I/O): cálculo del marcador de una jornada a partir de los
// resultados por tablero (`board_results.resultado`), que siempre se guardan
// desde el punto de vista de ESTE club (ver comentario en
// supabase/migrations/0005_convocatorias.sql, tabla board_results: 1 = gana
// nuestro jugador, 0.5 = tablas, 0 = pierde).
//
// Decisión de formato (Task 7): el marcador se muestra SIEMPRE como
// "nuestro – rival", con nuestro resultado primero, sin importar si el
// encuentro es en casa o fuera (`es_local`). Alternar el orden según
// es_local (como hace chess-results con "local – visitante") confundiría al
// capitán/jugador que consulta su propia jornada: su resultado estaría a
// veces a la izquierda, a veces a la derecha. `es_local` sigue controlando
// otras cosas en pantalla (p. ej. "vs" / "@", quién es local en el chip de
// color de cada tablero — ver `colores.ts`), pero no el orden del marcador.

export type Marcador = {
  nuestro: number;
  rival: number;
  completos: number; // nº de tableros con resultado ya guardado
  total: number; // nº de tableros de la convocatoria
  texto: string; // "4½ – 3½"
};

/** Formatea un resultado/suma en notación ajedrecística: "4½", "3", "½", "0". */
export function formatearPunto(n: number): string {
  const entero = Math.floor(n + 1e-9);
  const tieneMedio = Math.abs(n - entero - 0.5) < 1e-9;
  if (!tieneMedio) return String(entero);
  return entero === 0 ? "½" : `${entero}½`;
}

/**
 * `resultados`: SOLO los tableros que ya tienen resultado guardado (desde el
 * punto de vista de nuestro jugador). `total`: nº de tableros de la
 * convocatoria publicada, para poder mostrar un marcador parcial
 * ("completos/total") mientras el capitán sigue anotando.
 */
export function calcularMarcador(resultados: number[], total: number): Marcador {
  const nuestro = resultados.reduce((acc, r) => acc + r, 0);
  const completos = resultados.length;
  const rival = completos - nuestro;
  return {
    nuestro,
    rival,
    completos,
    total,
    texto: `${formatearPunto(nuestro)} – ${formatearPunto(rival)}`,
  };
}

export type MarcadorPreferidoInput = {
  /** Marcador calculado a partir de `board_results` (ver `calcularMarcador`),
   * si hay convocatoria publicada. `undefined`/`null` si no hay convocatoria
   * (nada que anotar por tablero todavía). */
  boardsMarcador?: Marcador | null;
  /** Marcador calculado del ACTA OFICIAL (`match_boards`, importada de
   * chess-results). Existe para toda jornada jugada. */
  actaMarcador?: Marcador | null;
  /** `matches.marcador_propio`/`marcador_rival`: solo los rellena la sync
   * FACV (Task 8, Fase 1C) cuando el capitán NO ha anotado nada por tablero. */
  marcadorPropio?: number | null;
  marcadorRival?: number | null;
};

export type MarcadorPreferidoResultado = {
  texto: string;
  /** true si el marcador viene de tableros pero AÚN quedan tableros sin
   * resultado (completos < total): quien lo muestre puede señalarlo. */
  parcial: boolean;
  fuente: "tableros" | "acta" | "facv";
};

/** Tiene algún resultado y todos los tableros anotados. */
function estaCompleto(m: Marcador | null | undefined): boolean {
  return !!m && m.completos > 0 && m.completos >= m.total;
}

/**
 * Revisión final 1C, item 3: precedencia ÚNICA del marcador de una jornada,
 * compartida por `/club/equipos/[id]` (lista de jornadas) y `/club/jornadas/[matchId]`
 * (detalle) — antes cada pantalla decidía por su cuenta y la de
 * `/club/equipos/[id]` tenía la precedencia INVERTIDA (mostraba el marcador de la
 * sync FACV con prioridad sobre los resultados por tablero del capitán,
 * pudiendo mostrar un marcador desactualizado si el capitán ya había
 * corregido algo por tablero).
 *
 * Regla de 1C ("boards del capitán primero", corregida en 2027, ver abajo): en
 * cuanto hubiera AL MENOS un resultado por tablero anotado, ese era el marcador
 * que se mostraba — es el dato más fino y más actual, y `decidirEncuentro`
 * (facv-resultados-apply.ts) nunca pisa estos datos.
 * EL ACTA OFICIAL SE METIÓ EN MEDIO (2026-08-06), entre los tableros del capitán y el
 * marcador global de la FACV. Dos razones:
 *
 * - Es MEJOR dato que el marcador global aunque venga de la misma federación: es el
 *   mismo resultado pero tablero a tablero, así que se puede decir si está completo.
 * - Sin ella había jornadas jugadas SIN NINGÚN marcador. La sync de la FACV no escribe
 *   `marcador_propio` cuando el capitán ya ha anotado por tablero, así que si esa
 *   convocatoria desaparece —pasó al borrar una de pruebas— la jornada se queda sin las
 *   dos fuentes y en la lista aparece sin marcador. Con el acta eso no puede pasar:
 *   existe para toda jornada jugada.
 *
 * Los tableros del capitán SIGUEN mandando CUANDO ESTÁN COMPLETOS: es lo que él ha
 * anotado en vivo y puede ir por delante de lo que publique la federación.
 *
 * INTERCLUBS 2027 (punto 11): A MEDIAS YA NO MANDAN SOBRE UN ACTA COMPLETA. Un capitán
 * que anota dos tableros y se olvida del resto dejaba la jornada en "1½ – ½" para
 * siempre aunque la FACV tuviera el acta entera. Orden ahora:
 *   1. tableros del capitán completos;
 *   2. acta oficial completa;
 *   3. marcador global de la FACV: desde 2027 solo se guarda si la jornada ya pasó y
 *      suma los tableros del equipo (`marcadorFACVCuenta` en facv-resultados-apply.ts),
 *      así que es un resultado COMPLETO y gana a lo que va a medias (no es parcial);
 *   4. tableros del capitán a medias, y 5. acta a medias, con `parcial: true`.
 * Lo completo gana a lo parcial, venga de donde venga. El global solo existe cuando el
 * capitán no había anotado nada al sincronizar (luego pudo anotar unos pocos).
 */
export function marcadorPreferido({
  boardsMarcador,
  actaMarcador,
  marcadorPropio,
  marcadorRival,
}: MarcadorPreferidoInput): MarcadorPreferidoResultado | null {
  // 1. Los tableros del capitán COMPLETOS mandan siempre, coincidan o no con la FACV
  //    (si no coinciden, la sync de resultados lo apunta en Admin → Errores).
  if (boardsMarcador && estaCompleto(boardsMarcador)) {
    return { texto: boardsMarcador.texto, parcial: false, fuente: "tableros" };
  }
  // 2. A medias (o sin anotar), manda el acta oficial si está completa.
  if (actaMarcador && estaCompleto(actaMarcador)) {
    return { texto: actaMarcador.texto, parcial: false, fuente: "acta" };
  }
  // 3. El marcador global de la FACV: solo se guarda si es válido (fecha pasada y suma
  //    los tableros), así que es completo y gana a lo que va a medias.
  if (marcadorPropio !== null && marcadorPropio !== undefined && marcadorRival !== null && marcadorRival !== undefined) {
    return {
      texto: `${formatearPunto(marcadorPropio)} – ${formatearPunto(marcadorRival)}`,
      parcial: false,
      fuente: "facv",
    };
  }
  // 4. Nada completo: lo que haya, marcado como parcial.
  if (boardsMarcador && boardsMarcador.completos > 0) {
    return {
      texto: boardsMarcador.texto,
      parcial: boardsMarcador.completos < boardsMarcador.total,
      fuente: "tableros",
    };
  }
  if (actaMarcador && actaMarcador.completos > 0) {
    return {
      texto: actaMarcador.texto,
      parcial: actaMarcador.completos < actaMarcador.total,
      fuente: "acta",
    };
  }
  return null;
}
