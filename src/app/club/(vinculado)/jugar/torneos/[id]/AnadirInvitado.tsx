"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Boton } from "@/components/ui/Boton";
import { Banner } from "@/components/ui/Banner";
import { crearInvitado } from "../actions";

/**
 * La junta añade a alguien que NO es del club (0061): nombre y, si se sabe, ELO. Va
 * plegado bajo la lista de inscripción (o junto a "Incorporar" con el torneo empezado):
 * es lo raro, lo normal es marcar a un socio. El servidor lo comprueba todo otra vez.
 */
export function AnadirInvitado({ tournamentId }: { tournamentId: string }) {
  const [nombre, setNombre] = useState("");
  const [elo, setElo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [pendiente, startTransition] = useTransition();
  const router = useRouter();
  const idNombre = useId();
  const idElo = useId();

  return (
    <details className="rounded-xl border border-borde">
      <summary className="cursor-pointer px-3 py-2 text-sm text-tinta">
        Añadir un invitado (no es del club)
      </summary>
      <form
        className="space-y-2 border-t border-borde px-3 py-3"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          setAviso(null);
          startTransition(async () => {
            try {
              const r = await crearInvitado(tournamentId, nombre, elo);
              if (r.error) {
                setError(r.error);
                return;
              }
              setNombre("");
              setElo("");
              if (r.aviso) setAviso(r.aviso);
              router.refresh();
            } catch {
              setError("No se ha podido añadir. Prueba otra vez o recarga la pantalla.");
            }
          });
        }}
      >
        {error && <Banner tipo="error">{error}</Banner>}
        {aviso && <Banner tipo="aviso">{aviso}</Banner>}
        <p className="text-xs text-tinta-suave">
          No tiene cuenta: sus resultados los apunta su rival o la junta. No sale en los socios ni en el
          Interclubs. Si ya jugó otro torneo como invitado, se usa la misma ficha.
        </p>
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1">
            <label htmlFor={idNombre} className="block text-xs font-medium text-tinta">
              Nombre y apellidos
            </label>
            <input
              id={idNombre}
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              disabled={pendiente}
              maxLength={80}
              autoComplete="off"
              className="w-full rounded-lg border border-borde bg-tarjeta px-2 py-1.5 text-sm text-tinta"
            />
          </div>
          <div className="w-24">
            <label htmlFor={idElo} className="block text-xs font-medium text-tinta">
              ELO (opcional)
            </label>
            <input
              id={idElo}
              value={elo}
              onChange={(e) => setElo(e.target.value)}
              disabled={pendiente}
              inputMode="numeric"
              maxLength={4}
              autoComplete="off"
              className="w-full rounded-lg border border-borde bg-tarjeta px-2 py-1.5 text-sm text-tinta"
            />
          </div>
          <Boton variante="secundario" type="submit" className="text-sm" disabled={pendiente || nombre.trim() === ""}>
            {pendiente ? "Añadiendo…" : "Añadir"}
          </Boton>
        </div>
      </form>
    </details>
  );
}
