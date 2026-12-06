"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ponerFideId } from "@/app/club/(vinculado)/admin/orden-fuerza/actions";

/**
 * El ID FIDE de un socio, editable por junta y admin (2026-12-06). Mismo gesto que el
 * ELO estimado y el mote: se guarda al salir del campo y solo si ha cambiado.
 */
export function EditorFideId({
  playerId,
  fideId,
  nombreOficial,
}: {
  playerId: string;
  fideId: string | null;
  nombreOficial: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pendiente, startTransition] = useTransition();
  const router = useRouter();

  return (
    <span className="flex flex-col gap-0.5">
      <input
        key={`${playerId}-${fideId ?? ""}`}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        defaultValue={fideId ?? ""}
        placeholder="Sin ID FIDE"
        aria-label={`ID FIDE de ${nombreOficial}`}
        disabled={pendiente}
        onBlur={(e) => {
          const nuevo = e.target.value.trim();
          if (nuevo === (fideId ?? "")) return;
          setError(null);
          startTransition(async () => {
            const r = await ponerFideId(playerId, nuevo);
            if (r.error) {
              setError(r.error);
              return;
            }
            router.refresh();
          });
        }}
        className="w-full rounded-lg border border-borde bg-tarjeta px-2 py-1 text-sm text-tinta placeholder:text-tinta-suave disabled:opacity-50"
      />
      {error && (
        <span role="alert" className="text-xs text-peligro-texto">
          {error}
        </span>
      )}
    </span>
  );
}
