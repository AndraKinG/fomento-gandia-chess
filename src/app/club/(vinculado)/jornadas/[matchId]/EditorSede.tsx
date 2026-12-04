"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Tarjeta } from "@/components/ui/Tarjeta";
import { Boton } from "@/components/ui/Boton";
import { Banner } from "@/components/ui/Banner";
import { SEDE_MAX } from "@/lib/jornadas/sede";
import { guardarSede } from "./actions";

/**
 * La sede de la jornada, editable por el capitán o un admin (la pantalla solo lo enseña
 * a ellos; la acción lo vuelve a comprobar). Cerrado por defecto: es un dato que se
 * escribe una vez por jornada, no algo del día a día.
 */
export function EditorSede({ matchId, sede }: { matchId: string; sede: string | null }) {
  const [abierto, setAbierto] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendiente, startTransition] = useTransition();
  const router = useRouter();

  function guardar(texto: string) {
    setError(null);
    startTransition(async () => {
      const r = await guardarSede(matchId, texto);
      if (r.error) {
        setError(r.error);
        return;
      }
      setAbierto(false);
      router.refresh();
    });
  }

  if (!abierto) {
    return (
      <Boton
        variante="secundario"
        className="w-full px-3 py-1.5 text-sm"
        onClick={() => setAbierto(true)}
      >
        {sede ? "Cambiar la sede" : "Añadir la sede"}
      </Boton>
    );
  }

  return (
    <Tarjeta>
      <form
        className="flex flex-col gap-3"
        action={(formData) => guardar(String(formData.get("sede") ?? ""))}
      >
        <div className="flex flex-col gap-1">
          <label htmlFor="sede" className="text-sm text-tinta">
            Dónde se juega (local y dirección)
          </label>
          <input
            id="sede"
            name="sede"
            type="text"
            maxLength={SEDE_MAX}
            defaultValue={sede ?? ""}
            placeholder="Casa de Cultura, C/ Mayor 3, Alzira"
            autoComplete="off"
            className="rounded-xl border border-borde bg-tarjeta p-3 text-tinta placeholder:text-tinta-suave"
          />
          <p className="text-xs text-tinta-suave">
            Sale en la jornada con un enlace al mapa. Déjalo vacío para quitarla.
          </p>
        </div>
        {error && <Banner tipo="error">{error}</Banner>}
        <div className="flex gap-2">
          <Boton variante="solido" type="submit" disabled={pendiente} className="flex-1">
            {pendiente ? "Guardando…" : "Guardar la sede"}
          </Boton>
          <Boton
            variante="secundario"
            onClick={() => {
              setError(null);
              setAbierto(false);
            }}
            disabled={pendiente}
          >
            Cancelar
          </Boton>
        </div>
      </form>
    </Tarjeta>
  );
}
