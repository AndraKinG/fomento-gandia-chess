/**
 * Orden inicial de un torneo del club: a cada inscrito, su TPN (número de emparejamiento,
 * C.04.2 art. 2). El 1 es el de más fuerza.
 *
 * Criterios, en este orden:
 *  1. ELO (el que decida quien llama, normalmente `eloParaOrdenar`), de mayor a menor.
 *     Sin ELO van al final.
 *  2. Nombre OFICIAL (`players.nombre`), no el mote: el mote se puede cambiar y el TPN
 *     tiene que ser estable, o el mismo torneo se podría emparejar distinto según cuándo
 *     se mire.
 *
 * No hay criterio de título FIDE: no lo tenemos guardado (C.04.2 art. 2.2). Si algún día
 * se guarda, entra entre el ELO y el nombre.
 *
 * Es una función pura y no depende del orden en que lleguen los jugadores: la base no
 * garantiza ninguno, y el resultado tiene que ser el mismo siempre.
 */
/**
 * Si los TPN guardados valen tal cual: exactamente 1..N, uno por inscrito. Con alguno a
 * null (torneos de antes de la 0058) o con un hueco (alguien se desapuntó después de un
 * intento de ronda 1 que ya los había escrito) hay que recalcularlos TODOS: los colores
 * de la ronda 1 salen de la paridad del TPN, y con 1,3,4,5 las mesas 1 y 2 llevarían el
 * mismo color.
 */
export function tpnsCompletos(tpns: readonly (number | null)[]): boolean {
  const vistos = new Set<number>();
  for (const t of tpns) {
    if (t === null || !Number.isInteger(t) || t < 1 || t > tpns.length || vistos.has(t)) return false;
    vistos.add(t);
  }
  return true;
}

export function ordenInicial(
  jugadores: { ficha: string; nombreOficial: string; elo: number | null }[]
): { ficha: string; tpn: number; eloSiembra: number | null }[] {
  return [...jugadores]
    .sort(
      (a, b) =>
        (b.elo ?? -1) - (a.elo ?? -1) ||
        a.nombreOficial.localeCompare(b.nombreOficial, "es") ||
        // Último desempate por ficha: dos homónimos exactos siguen dando un orden fijo.
        a.ficha.localeCompare(b.ficha)
    )
    .map((j, i) => ({ ficha: j.ficha, tpn: i + 1, eloSiembra: j.elo }));
}
