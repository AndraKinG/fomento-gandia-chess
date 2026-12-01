import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { cortes } from "./plazos";

export type ResultadoLimpieza = {
  intentos: number | null;
  uso: number | null;
  solicitudes: number | null;
};

type Borrado = { error: { message: string } | null; count: number | null };

/** Cada borrado va aislado: si uno falla se registra y los demás se hacen igual. */
async function aislar(nombre: string, hacer: () => PromiseLike<Borrado>): Promise<number | null> {
  try {
    const { error, count } = await hacer();
    if (error) {
      console.error(`[limpieza] ${nombre}`, error.message);
      return null;
    }
    return count ?? 0;
  } catch (e) {
    console.error(`[limpieza] ${nombre}`, e);
    return null;
  }
}

/**
 * Borra los datos personales que han pasado su plazo (ver `plazos.ts`):
 * - `registro_intentos` (IP) con más de 30 días;
 * - `uso_socios_dia` con más de 12 meses (`uso_diario`, agregado, no es personal);
 * - `membership_requests` pendientes o rechazadas con más de 12 meses. Las
 *   `aceptada` NUNCA se tocan: son el historial de altas del club.
 *
 * NUNCA LANZA: la llama el cron director y no puede tumbar la tarea del día.
 */
export async function limpiarDatosViejos(ahora: Date = new Date()): Promise<ResultadoLimpieza> {
  const corte = cortes(ahora);
  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch (e) {
    console.error("[limpieza] cliente admin", e);
    return { intentos: null, uso: null, solicitudes: null };
  }

  const intentos = await aislar("registro_intentos", () =>
    admin
      .from("registro_intentos")
      .delete({ count: "exact" })
      .lt("created_at", corte.intentos)
  );
  const uso = await aislar("uso_socios_dia", () =>
    admin.from("uso_socios_dia").delete({ count: "exact" }).lt("dia", corte.uso)
  );
  const solicitudes = await aislar("membership_requests", () =>
    admin
      .from("membership_requests")
      .delete({ count: "exact" })
      .lt("created_at", corte.solicitudes)
      .in("estado", ["pendiente", "rechazada"])
  );
  return { intentos, uso, solicitudes };
}
