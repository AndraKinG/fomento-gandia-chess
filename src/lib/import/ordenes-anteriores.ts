import type { SupabaseClient } from "@supabase/supabase-js";
import { filasDeVerdad, type FilaOrdenFuerza } from "@/lib/temporada-nueva";

/** Cuántas temporadas anteriores se miran: de sobra para pillar la del año pasado. */
const TEMPORADAS_A_MIRAR = 3;

/**
 * Los órdenes de fuerza de las temporadas que NO son `idTemporada` (las más recientes),
 * sin las fichas de prueba, uno por temporada. Es con lo que se compara lo que enseña la
 * FACV (`esOrdenDeOtraTemporada`): la sincronización (botón y cron) y "Abrir temporada
 * nueva".
 *
 * Si no se puede leer, devuelve el error: quien llama NO importa nada en ese caso, porque
 * sin la comparación no se sabe si traería el orden viejo.
 */
export async function leerOrdenesAnteriores(
  admin: SupabaseClient,
  idTemporada: string
): Promise<{ ordenes: FilaOrdenFuerza[][] } | { error: string }> {
  const { data: temporadas, error: temporadasErr } = await admin
    .from("seasons")
    .select("id")
    .neq("id", idTemporada)
    .order("created_at", { ascending: false })
    .limit(TEMPORADAS_A_MIRAR);
  if (temporadasErr) return { error: temporadasErr.message };
  const ids = (temporadas ?? []).map((t) => t.id as string);
  if (ids.length === 0) return { ordenes: [] };

  const { data: filas, error: filasErr } = await admin
    .from("force_order")
    .select("season_id, player_id, numero, bis_index, players(de_prueba)")
    .in("season_id", ids);
  if (filasErr) return { error: filasErr.message };

  const porTemporada = new Map<string, (FilaOrdenFuerza & { de_prueba: boolean })[]>(
    ids.map((id) => [id, []])
  );
  for (const f of filas ?? []) {
    const ficha = f.players as unknown as { de_prueba?: boolean | null } | null;
    porTemporada.get(f.season_id as string)?.push({
      player_id: f.player_id as string,
      numero: f.numero as number,
      bis_index: f.bis_index as number,
      de_prueba: ficha?.de_prueba === true,
    });
  }
  return { ordenes: [...porTemporada.values()].map((o) => filasDeVerdad(o)) };
}
