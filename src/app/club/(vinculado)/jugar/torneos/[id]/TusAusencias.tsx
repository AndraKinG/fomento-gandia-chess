"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Tarjeta } from "@/components/ui/Tarjeta";
import { Boton } from "@/components/ui/Boton";
import { Banner } from "@/components/ui/Banner";
import { pedirDescanso, quitarDescanso, retirarJugador } from "../ausencias-actions";

/** Una ronda aún sin emparejar, vista por quien juega. */
export type RondaFutura = {
  numero: number;
  /** null = no ha pedido descanso; si no, lo que vale el que tiene pedido. */
  pedido: number | null;
};

/**
 * TUS AUSENCIAS (migración 0060): el jugador pide descanso para una ronda que aún no se ha
 * emparejado ("no vengo") o se retira del torneo. Solo en los suizos de la app. Lo que
 * vale cada descanso lo dice la regla del torneo; el servidor lo vuelve a comprobar todo.
 */
export function TusAusencias({
  tournamentId,
  rondas,
  retiradoDesde,
  puedeRetirarse,
  regla,
}: {
  tournamentId: string;
  rondas: RondaFutura[];
  /** Desde qué ronda está retirado, o null. */
  retiradoDesde: number | null;
  /** Solo con el torneo empezado: antes basta con desapuntarse. */
  puedeRetirarse: boolean;
  /** "Hasta 2 descansos de medio punto; en la última ronda no puntúan." */
  regla: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [pendiente, startTransition] = useTransition();
  const router = useRouter();

  function ejecutar(accion: () => Promise<{ error?: string; aviso?: string }>) {
    setError(null);
    setAviso(null);
    startTransition(async () => {
      try {
        const r = await accion();
        if (r.error) setError(r.error);
        if (r.aviso) setAviso(r.aviso);
        router.refresh();
      } catch {
        setError("No se ha podido hacer. Prueba otra vez o recarga la pantalla.");
      }
    });
  }

  if (retiradoDesde !== null) {
    return (
      <Tarjeta compacta>
        <p className="text-sm text-tinta">
          Te has retirado: desde la ronda {retiradoDesde} ya no se te empareja. Lo que jugaste cuenta.
        </p>
      </Tarjeta>
    );
  }
  if (rondas.length === 0 && !puedeRetirarse) return null;

  return (
    <Tarjeta compacta>
      <p className="text-sm font-semibold text-tinta">¿No puedes venir a alguna ronda?</p>
      <p className="mt-1 text-xs text-tinta-suave">
        Pide descanso antes de que se empareje. {regla}
      </p>
      {rondas.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-2">
          {rondas.map((r) => (
            <li key={r.numero}>
              <button
                type="button"
                disabled={pendiente}
                aria-pressed={r.pedido !== null}
                onClick={() =>
                  ejecutar(() =>
                    r.pedido !== null
                      ? quitarDescanso(tournamentId, r.numero)
                      : pedirDescanso(tournamentId, r.numero)
                  )
                }
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition duration-100 active:scale-[0.97] disabled:opacity-50 ${
                  r.pedido !== null
                    ? "bg-acento-fuerte text-sobre-acento"
                    : "border border-borde bg-tarjeta text-tinta-suave hover:bg-tarjeta-suave"
                }`}
              >
                Ronda {r.numero}
                {r.pedido !== null ? ` · no vengo (${r.pedido > 0 ? "+½" : "0"})` : ""}
              </button>
            </li>
          ))}
        </ul>
      )}
      {rondas.some((r) => r.pedido !== null) && (
        <p className="mt-1 text-xs text-tinta-suave">Pulsa una ronda marcada para quitar el descanso.</p>
      )}

      {puedeRetirarse && (
        <div className="mt-3 border-t border-borde pt-3">
          {confirmando ? (
            <div className="flex flex-wrap items-center gap-2">
              <p className="min-w-0 flex-1 text-sm text-tinta">
                ¿Te retiras del torneo? Ya no se te emparejará más. Solo la junta lo puede deshacer.
              </p>
              <Boton
                variante="secundario"
                className="text-sm"
                disabled={pendiente}
                onClick={() => {
                  setConfirmando(false);
                  ejecutar(() => retirarJugador(tournamentId));
                }}
              >
                Sí, me retiro
              </Boton>
              <Boton variante="secundario" className="text-sm" disabled={pendiente} onClick={() => setConfirmando(false)}>
                No
              </Boton>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmando(true)} className="text-xs text-tinta-suave underline">
              Me retiro del torneo
            </button>
          )}
        </div>
      )}

      {error && (
        <div className="mt-3">
          <Banner tipo="error">{error}</Banner>
        </div>
      )}
      {aviso && (
        <div className="mt-3">
          <Banner tipo="aviso">{aviso}</Banner>
        </div>
      )}
    </Tarjeta>
  );
}
