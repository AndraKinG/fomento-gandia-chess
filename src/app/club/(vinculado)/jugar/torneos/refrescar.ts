import "server-only";
import { revalidatePath } from "next/cache";
import { difundirTorneo } from "@/lib/vivo/difundir";

/**
 * Lo último que hace TODA acción que cambia un torneo del club.
 *
 * Vive fuera de `actions.ts` porque lo usan también las acciones de ausencias
 * (`ausencias-actions.ts`), y de un fichero "use server" no se exporta nada que no sea
 * una acción (lo exportado se puede llamar desde el navegador).
 */
export async function refrescar(id?: string): Promise<void> {
  revalidatePath("/club/jugar/torneos");
  revalidatePath("/club/jugar/torneos/ranking");
  if (id) revalidatePath(`/club/jugar/torneos/${id}`);
  // TODO EN TIEMPO REAL (2026-12-06): `revalidatePath` solo sirve a quien navega
  // después; quien ya tiene abierta la pantalla del torneo (o la lista) se entera por
  // la difusión, y la pantalla se rehace sola. Por eso va aquí y no acción por acción:
  // así ninguna acción que cambie el torneo se puede olvidar de avisar.
  await difundirTorneo(id ?? null);
}
