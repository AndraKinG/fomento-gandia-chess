"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

/**
 * Desplegable para cambiar de año (torneos del club, 2026-12-06). Mismo patrón que
 * `SelectorTemporada`: sin `useSearchParams()` (el `select` no se hidrataba en
 * producción sin un `Suspense`), y la ruta llega del servidor.
 *
 * En el año actual NO se escribe el parámetro: el enlace se queda limpio. No se pinta
 * si solo hay un año.
 */
export function SelectorAnio({
  anios,
  actual,
  elegido,
  ruta,
}: {
  anios: number[];
  /** El año de hoy. */
  actual: number;
  /** El que se está viendo. */
  elegido: number;
  /** Ruta a la que volver, sin parámetros. */
  ruta: string;
}) {
  const router = useRouter();
  const [pendiente, empezar] = useTransition();

  if (anios.length < 2) return null;

  function cambiar(valor: string) {
    const anio = Number(valor);
    empezar(() => router.push(anio === actual ? ruta : `${ruta}?anio=${anio}`));
  }

  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="sr-only">Año</span>
      <select
        value={elegido}
        disabled={pendiente}
        onChange={(e) => cambiar(e.target.value)}
        className="rounded-xl border border-borde bg-tarjeta px-3 py-1.5 text-sm text-tinta disabled:opacity-60"
      >
        {anios.map((a) => (
          <option key={a} value={a}>
            {a}
          </option>
        ))}
      </select>
    </label>
  );
}
