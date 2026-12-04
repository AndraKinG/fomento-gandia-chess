import type { SupabaseClient } from "@supabase/supabase-js";
import { equiposDePruebaDeLectura, type EquiposDePrueba } from "./equipos-de-prueba";

/**
 * Lee de la base qué equipos son de prueba (`teams.de_prueba`, migración 0055). Vale
 * con el cliente de la sesión (la RLS deja leer `teams` a cualquier socio) y con el de
 * servicio. Qué significa cada fallo, en `equiposDePruebaDeLectura`: antes de la 0055,
 * ninguno; cualquier otro error, `null` (no se sabe). No escribe nada en el registro:
 * antes de la 0055 fallaría en cada visita y no hay nada que arreglar.
 */
export async function leerEquiposDePrueba(db: SupabaseClient): Promise<EquiposDePrueba> {
  try {
    const { data, error } = await db.from("teams").select("id").eq("de_prueba", true);
    return equiposDePruebaDeLectura(data as { id: string }[] | null, error);
  } catch {
    return null;
  }
}

/**
 * Para las pantallas: quien ve las pruebas (admin o ficha de prueba) no necesita saber
 * cuáles son, así que ni se pregunta (una consulta menos). Para los demás, se leen.
 */
export async function equiposDePruebaPara(
  db: SupabaseClient,
  veDePrueba: boolean
): Promise<EquiposDePrueba> {
  return veDePrueba ? new Set<string>() : leerEquiposDePrueba(db);
}
