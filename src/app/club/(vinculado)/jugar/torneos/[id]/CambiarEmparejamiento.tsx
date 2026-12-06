"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Boton } from "@/components/ui/Boton";
import { Banner } from "@/components/ui/Banner";
import { cambiarEmparejamiento } from "../ausencias-actions";

/**
 * CAMBIAR EMPAREJAMIENTOS A MANO (junta, 0060): la última ronda, antes de que se juegue.
 *
 * Cada hueco (blancas y negras de cada mesa, y el descanso) es un desplegable con los
 * jugadores de la ronda. Elegir a alguien que está en otro hueco los INTERCAMBIA: así
 * nunca hay nadie dos veces ni falta nadie, y "intercambiar dos jugadores" es elegir uno.
 * "⇄" invierte los colores de una mesa. El servidor avisa de revanchas y colores rotos
 * (no los impide: el árbitro manda, FIDE C.04.2 4.4).
 */
export function CambiarEmparejamiento({
  tournamentId,
  roundId,
  numero,
  mesas,
  descansa,
  nombres,
}: {
  tournamentId: string;
  roundId: string;
  numero: number;
  mesas: { blancas: string; negras: string }[];
  descansa: string | null;
  nombres: Record<string, string>;
}) {
  const inicial = [...mesas.flatMap((m) => [m.blancas, m.negras]), ...(descansa ? [descansa] : [])];
  const [huecos, setHuecos] = useState(inicial);
  const [abierto, setAbierto] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [pendiente, startTransition] = useTransition();
  const router = useRouter();

  const jugadores = [...inicial].sort((a, b) => (nombres[a] ?? "").localeCompare(nombres[b] ?? "", "es"));
  const cambiado = huecos.some((f, i) => f !== inicial[i]);

  const poner = (i: number, ficha: string) =>
    setHuecos((h) => {
      const j = h.indexOf(ficha);
      const nuevos = [...h];
      if (j >= 0) nuevos[j] = h[i];
      nuevos[i] = ficha;
      return nuevos;
    });
  const invertir = (mesa: number) =>
    setHuecos((h) => {
      const nuevos = [...h];
      [nuevos[2 * mesa], nuevos[2 * mesa + 1]] = [h[2 * mesa + 1], h[2 * mesa]];
      return nuevos;
    });

  function guardar() {
    setError(null);
    setAviso(null);
    const nuevasMesas = mesas.map((_, k) => ({ blancas: huecos[2 * k], negras: huecos[2 * k + 1] }));
    const nuevoDescanso = descansa ? huecos[huecos.length - 1] : null;
    startTransition(async () => {
      try {
        const r = await cambiarEmparejamiento(tournamentId, roundId, nuevasMesas, nuevoDescanso);
        if (r.error) {
          setError(r.error);
          return;
        }
        if (r.aviso) setAviso(r.aviso);
        setAbierto(false);
        router.refresh();
      } catch {
        setError("No se ha podido hacer. Prueba otra vez o recarga la pantalla.");
      }
    });
  }

  const desplegable = (i: number, etiqueta: string) => (
    <select
      aria-label={etiqueta}
      value={huecos[i]}
      onChange={(e) => poner(i, e.target.value)}
      disabled={pendiente}
      className="min-w-0 flex-1 rounded-lg border border-borde bg-tarjeta px-2 py-1 text-sm text-tinta"
    >
      {jugadores.map((f) => (
        <option key={f} value={f}>
          {nombres[f] ?? "Socio"}
        </option>
      ))}
    </select>
  );

  if (!abierto) {
    return (
      <div className="space-y-2">
        {aviso && <Banner tipo="aviso">{aviso}</Banner>}
        <button
          type="button"
          onClick={() => {
            setHuecos(inicial);
            setAbierto(true);
          }}
          className="px-1 text-xs text-tinta-suave underline"
        >
          Cambiar emparejamientos de la ronda {numero}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2 rounded-2xl border border-borde bg-tarjeta p-3">
      <p className="text-sm font-semibold text-tinta">Cambiar emparejamientos de la ronda {numero}</p>
      <p className="text-xs text-tinta-suave">
        Elige a alguien que está en otra mesa y se intercambian. ⇄ invierte los colores.
      </p>
      <ul className="space-y-2">
        {mesas.map((_, k) => (
          <li key={k} className="flex items-center gap-2">
            <span className="w-4 shrink-0 text-xs tabular-nums text-tinta-suave">{k + 1}</span>
            {desplegable(2 * k, `Blancas de la mesa ${k + 1}`)}
            <button
              type="button"
              onClick={() => invertir(k)}
              disabled={pendiente}
              aria-label={`Invertir colores de la mesa ${k + 1}`}
              className="rounded-lg border border-borde px-2 py-1 text-xs text-tinta-suave disabled:opacity-50"
            >
              ⇄
            </button>
            {desplegable(2 * k + 1, `Negras de la mesa ${k + 1}`)}
          </li>
        ))}
        {descansa && (
          <li className="flex items-center gap-2">
            <span className="shrink-0 text-xs text-tinta-suave">Descansa</span>
            {desplegable(huecos.length - 1, "Quién descansa")}
          </li>
        )}
      </ul>
      {error && <Banner tipo="error">{error}</Banner>}
      <div className="flex flex-wrap gap-2">
        <Boton variante="secundario" className="text-sm" disabled={pendiente || !cambiado} onClick={guardar}>
          {pendiente ? "Guardando…" : "Guardar cambios"}
        </Boton>
        <Boton variante="secundario" className="text-sm" disabled={pendiente} onClick={() => setAbierto(false)}>
          Cancelar
        </Boton>
      </div>
    </div>
  );
}
