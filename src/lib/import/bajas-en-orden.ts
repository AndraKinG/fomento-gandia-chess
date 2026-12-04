/**
 * SOCIOS DE BAJA QUE VUELVEN EN EL ORDEN DE FUERZA (Interclubs 2027, punto 14).
 *
 * Quien se dio de baja (`players.activo = false`) y vuelve a salir en el orden de fuerza
 * de la FACV no se reactiva solo: puede ser un error de la FACV, o alguien que se
 * federó por el club pero ya no viene. Se le dice al admin al importar, para que lo
 * mire y lo reactive desde la ficha si sigue en el club.
 *
 * SOLO QUIEN ENTRA AHORA en el orden de la temporada (`yaEstaban` fuera): quien se dio
 * de baja a mitad de temporada sigue en el documento de la FACV (que no cambia), y
 * repetirlo en cada sincronización sería ruido. Al abrir una temporada nueva o importar
 * a mano no hay nadie de antes, así que salen todos.
 */

export function avisoBajaEnOrden(nombre: string): string {
  return `Está en el orden de fuerza pero de baja: ${nombre}. Reactívala desde su ficha si sigue en el club.`;
}

export function avisosBajasEnOrden(
  idsDelOrden: readonly string[],
  fichas: ReadonlyMap<string, { nombre: string; activo: boolean }>,
  yaEstaban: ReadonlySet<string> = new Set()
): string[] {
  const vistos = new Set<string>();
  const avisos: string[] = [];
  for (const id of idsDelOrden) {
    if (vistos.has(id) || yaEstaban.has(id)) continue;
    vistos.add(id);
    const ficha = fichas.get(id);
    if (ficha && ficha.activo === false) avisos.push(avisoBajaEnOrden(ficha.nombre));
  }
  return avisos;
}
