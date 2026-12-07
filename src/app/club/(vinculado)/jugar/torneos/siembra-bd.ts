import type { SupabaseClient } from "@supabase/supabase-js";
import { eloParaSembrar, type Modalidad } from "@/lib/club/modalidad";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Cliente = SupabaseClient<any, "public", any>;

/**
 * Lee la fuerza real de cada ficha para sortear el orden inicial de un torneo.
 *
 * Solo lectura. Va en fichero aparte de `datos.ts` y sin prueba unitaria: es la capa de
 * base, como `datos.ts`; la lógica (el orden) vive en `ordenInicial`.
 *
 * El ELO es el de la MODALIDAD del torneo (`eloParaSembrar`, 2026-12-07): en uno de
 * rápidas, el FIDE de rápidas; si falta, el de siempre (FIDE de clásicas → estimado →
 * orden de fuerza). El del orden de fuerza se toma de la temporada activa y, si no hay
 * ninguna, de la de `nombre` mayor.
 */
export async function leerFuerzaParaSiembra(
  supabase: Cliente,
  fichas: string[],
  modalidad: Modalidad
): Promise<{ ficha: string; nombreOficial: string; elo: number | null }[]> {
  if (fichas.length === 0) return [];

  const [{ data: jugadores }, { data: orden }] = await Promise.all([
    supabase.from("players").select("id, nombre, elo_fide, elo_fide_rapidas, elo_fide_blitz, elo_otro").in("id", fichas),
    supabase
      .from("force_order")
      .select("player_id, elo_oficial, seasons(activa, nombre)")
      .in("player_id", fichas),
  ]);

  // Una fila de force_order por ficha y temporada: nos quedamos con la de la temporada
  // activa y, sin ella, con la de nombre mayor ("2026-27" > "2025-26").
  const elegida = new Map<string, { activa: boolean; nombre: string; elo: number | null }>();
  for (const f of orden ?? []) {
    const s = f.seasons as unknown as { activa: boolean; nombre: string } | null;
    const c = { activa: !!s?.activa, nombre: s?.nombre ?? "", elo: f.elo_oficial as number | null };
    const previa = elegida.get(f.player_id);
    const mejor =
      !previa ||
      (c.activa && !previa.activa) ||
      (c.activa === previa.activa && c.nombre.localeCompare(previa.nombre) > 0);
    if (mejor) elegida.set(f.player_id, c);
  }

  return (jugadores ?? []).map((p) => ({
    ficha: p.id as string,
    nombreOficial: p.nombre as string,
    elo: eloParaSembrar(
      {
        eloFide: p.elo_fide as number | null,
        eloFideRapidas: p.elo_fide_rapidas as number | null,
        eloFideBlitz: p.elo_fide_blitz as number | null,
        eloOtro: p.elo_otro as number | null,
        eloOficial: elegida.get(p.id)?.elo ?? null,
      },
      modalidad
    ),
  }));
}
