/**
 * Las partidas en vivo de unas mesas de torneo que se van a borrar (una ronda, un torneo o
 * las mesas que la junta rehace a mano). Auditoría del 2026-12-07.
 *
 * LA CARRERA QUE CIERRA: borrar comprobaba que no hubiera partidas jugándose y DESPUÉS
 * borraba. Si un socio aceptaba "Jugar aquí" justo entre medias, la partida se abría y el
 * borrado la dejaba sin mesa (`on delete set null`): una partida sin torneo, que el cron
 * cerraba o anulaba una hora después.
 *
 * DESDE LA 0064 LO IMPIDE LA BASE: `live_games.club_pairing_id` es `on delete restrict`.
 * Abrir la partida y borrar su mesa se bloquean el uno al otro (la clave foránea), así que
 * o se borra antes y la partida no se abre, o se abre antes y el borrado falla entero con
 * 23503. Nunca las dos.
 *
 * LAS YA TERMINADAS se sueltan antes de borrar (`club_pairing_id = null`), como hacía el
 * `set null` de antes: quedan como partidas sueltas, con su PGN. Si el borrado falla, se
 * vuelven a atar a su mesa (`volverAAtar`) para que su enlace siga en la ronda.
 *
 * Fichero sin "use server": se usa desde varias acciones (una exportación de un fichero
 * de acciones sería llamable desde el navegador).
 */
import type { createAdminClient } from "@/lib/supabase/admin";

type Admin = ReturnType<typeof createAdminClient>;

export const MENSAJE_PARTIDA_ABIERTA = {
  ronda:
    "Alguien acaba de empezar una partida de esta ronda en la app: no se ha borrado nada. Espera a que acabe.",
  torneo:
    "Alguien acaba de empezar una partida de este torneo en la app: no se ha borrado nada. Espera a que acabe.",
  mesas: "Alguna mesa de esta ronda se acaba de abrir en la app: no se ha cambiado nada.",
} as const;

/** El borrado ha chocado con una partida abierta (la clave de la 0064). */
export function seAbrioUnaPartida(error: { code?: string; message?: string } | null | undefined): boolean {
  return error?.code === "23503";
}

export type Soltadas = { id: string; club_pairing_id: string }[];

/** Suelta de sus mesas las partidas en vivo YA TERMINADAS. Devuelve cuáles, para volver. */
export async function soltarTerminadas(
  db: Admin,
  idsMesas: string[]
): Promise<{ soltadas: Soltadas } | { error: string }> {
  if (idsMesas.length === 0) return { soltadas: [] };
  const { data: terminadas, error: errorLeer } = await db
    .from("live_games")
    .select("id, club_pairing_id")
    .in("club_pairing_id", idsMesas)
    .not("resultado", "is", null);
  if (errorLeer) return { error: errorLeer.message };
  const soltadas = (terminadas ?? []) as Soltadas;
  if (soltadas.length === 0) return { soltadas };
  const { error } = await db
    .from("live_games")
    .update({ club_pairing_id: null })
    .in(
      "id",
      soltadas.map((s) => s.id)
    );
  if (error) return { error: error.message };
  return { soltadas };
}

/** Si el borrado no se hizo, cada partida soltada vuelve a su mesa. */
export async function volverAAtar(db: Admin, soltadas: Soltadas): Promise<void> {
  await Promise.all(
    soltadas.map((s) =>
      db.from("live_games").update({ club_pairing_id: s.club_pairing_id }).eq("id", s.id).is("club_pairing_id", null)
    )
  );
}
