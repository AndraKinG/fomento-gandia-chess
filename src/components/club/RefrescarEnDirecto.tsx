"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { clienteEnVivo } from "@/lib/supabase/vivo";

/** Varios avisos seguidos (una tanda de resultados) hacen UNA sola recarga. */
const ESPERA_MS = 1000;

/**
 * Rehace la pantalla cuando el servidor difunde un cambio en `canal`.
 *
 * Canal PÚBLICO y sin datos, como el del torneo (`difundirTorneo`): el mensaje solo
 * dice "mira otra vez", y quien lo recibe vuelve a pedir la página con su sesión y su
 * RLS. No pinta nada.
 */
export function RefrescarEnDirecto({ canal, evento }: { canal: string; evento: string }) {
  const router = useRouter();
  useEffect(() => {
    let cerrar: (() => void) | null = null;
    let cancelado = false;
    let pendiente: ReturnType<typeof setTimeout> | null = null;
    const recargar = () => {
      if (pendiente) return;
      pendiente = setTimeout(() => {
        pendiente = null;
        router.refresh();
      }, ESPERA_MS);
    };
    void clienteEnVivo().then(({ supabase }) => {
      if (cancelado) return;
      const suscripcion = supabase
        .channel(canal)
        .on("broadcast", { event: evento }, recargar)
        .subscribe();
      cerrar = () => void supabase.removeChannel(suscripcion);
    });
    return () => {
      cancelado = true;
      if (pendiente) clearTimeout(pendiente);
      cerrar?.();
    };
  }, [canal, evento, router]);
  return null;
}
