"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { limitesDiaMadrid } from "@/lib/fecha-madrid";
import { sesionVerificada } from "@/lib/auth/sesion";
import { equipoVisiblePorId, veEquiposDePrueba } from "@/lib/club/equipos-de-prueba";
import { equiposDePruebaPara } from "@/lib/club/equipos-de-prueba-bd";

type Resultado = { error?: string };

/**
 * Marca la disponibilidad del jugador autenticado para TODAS las jornadas
 * pendientes del club cuya `fecha_hora` caiga en `fecha` (YYYY-MM-DD, día de
 * calendario en Madrid) — un solo toque cubre A, B y C si juegan el mismo
 * sábado. Usa el cliente de usuario: la RLS de `availability` obliga a que
 * cada jugador solo pueda escribir su propia fila (vía `profiles.player_id`).
 */
export async function marcarDisponibilidad(
  fecha: string,
  estado: "disponible" | "no_disponible" | "duda"
): Promise<Resultado> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return { error: "Fecha no válida" };

  const supabase = await createServerSupabase();
  // `sesionVerificada()` pregunta a Supabase si la sesión sigue viva (esto escribe) y
  // trae la ficha y si puede ver los equipos de prueba.
  const sesion = await sesionVerificada();
  if (!sesion) return { error: "No autenticado" };
  const playerId = sesion.playerId;
  if (!playerId) return { error: "No tienes una ficha vinculada" };

  const { desde, hasta } = limitesDiaMadrid(fecha);
  // Lo mismo que enseña la pantalla: un socio de verdad no marca (sin saberlo) la
  // jornada de un equipo de prueba (0055) que caiga el mismo día que una real.
  const veDePrueba = veEquiposDePrueba(sesion);
  const [{ data: filasJornadas, error: jornadasError }, equiposDePrueba] = await Promise.all([
    supabase
      .from("matches")
      .select("id, team_id")
      .eq("estado", "pendiente")
      .gte("fecha_hora", desde)
      .lt("fecha_hora", hasta),
    equiposDePruebaPara(supabase, veDePrueba),
  ]);
  if (jornadasError) return { error: jornadasError.message };
  const jornadas = ((filasJornadas ?? []) as { id: string; team_id: string }[]).filter((j) =>
    equipoVisiblePorId(j.team_id, equiposDePrueba, veDePrueba)
  );
  if (jornadas.length === 0) {
    return { error: "No hay jornadas pendientes en esa fecha" };
  }

  const ahora = new Date().toISOString();
  const filas = jornadas.map((j) => ({
    match_id: j.id,
    player_id: playerId,
    estado,
    updated_at: ahora,
  }));

  const { error } = await supabase
    .from("availability")
    .upsert(filas, { onConflict: "match_id,player_id" });
  if (error) return { error: error.message };

  revalidatePath("/club/disponibilidad");
  return {};
}
