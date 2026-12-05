"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Tarjeta } from "@/components/ui/Tarjeta";
import { Boton } from "@/components/ui/Boton";
import { Banner } from "@/components/ui/Banner";
import { apuntarme } from "../actions";

/**
 * APUNTARME: el socio se apunta (o se desapunta) él solo mientras la lista está abierta.
 * Cuándo sale lo decide la página con `mostrarApuntarme`; si está de baja, llega el
 * motivo en `bloqueado` y se enseña en vez del botón. El servidor vuelve a comprobarlo
 * todo (`motivoParaNoApuntarse`), así que esto no decide nada por su cuenta.
 */
export function BotonApuntarme({
  tournamentId,
  inscrito,
  bloqueado,
}: {
  tournamentId: string;
  inscrito: boolean;
  /** Por qué no puede apuntarse (de baja), o null. */
  bloqueado: string | null;
}) {
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [pendiente, startTransition] = useTransition();
  const router = useRouter();

  function cambiar() {
    setError(null);
    setAviso(null);
    startTransition(async () => {
      try {
        const r = await apuntarme(tournamentId, !inscrito);
        if (r.error) setError(r.error);
        if (r.aviso) setAviso(r.aviso);
        // También con error: si el torneo ha empezado, la pantalla tiene que dejar de
        // ofrecer el botón.
        router.refresh();
      } catch {
        setError("No se ha podido hacer. Prueba otra vez o recarga la pantalla.");
      }
    });
  }

  return (
    <Tarjeta compacta>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-tinta">
          {inscrito ? "Estás apuntado a este torneo." : "¿Juegas? Apúntate tú mismo."}
        </p>
        {inscrito ? (
          <Boton variante="secundario" onClick={cambiar} disabled={pendiente}>
            {pendiente ? "Un momento…" : "Desapuntarme"}
          </Boton>
        ) : bloqueado ? null : (
          <Boton variante="solido" onClick={cambiar} disabled={pendiente}>
            {pendiente ? "Un momento…" : "Apuntarme"}
          </Boton>
        )}
      </div>
      {!inscrito && bloqueado && <p className="mt-2 text-sm text-tinta-suave">{bloqueado}</p>}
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
