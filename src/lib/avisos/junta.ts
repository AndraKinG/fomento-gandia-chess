import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * A quién avisar cuando algo es "de la junta": admins y junta, sin repetidos.
 *
 * Las DOS fuentes de rango, igual que `is_admin()` en Postgres: la columna
 * vieja `profiles.is_admin` y el rol en `member_roles`. Mirar solo una dejaría
 * fuera a quien fue nombrado por la otra vía. `excluir` quita a quien disparó
 * la acción (no tiene sentido avisarte de lo que acabas de hacer tú).
 */
export async function destinatariosJunta(excluir?: string): Promise<string[]> {
  const admin = createAdminClient();
  const [{ data: porColumna }, { data: porRol }] = await Promise.all([
    admin.from("profiles").select("id").eq("is_admin", true),
    admin.from("member_roles").select("profile_id").in("rol", ["admin", "junta"]),
  ]);
  const ids = new Set<string>([
    ...(porColumna ?? []).map((a) => a.id as string),
    ...(porRol ?? []).map((r) => r.profile_id as string),
  ]);
  if (excluir) ids.delete(excluir);
  return [...ids];
}
