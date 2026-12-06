"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { vincularCuentaDirecto } from "./actions";

/**
 * Una cuenta sin ficha: elegir su ficha y darle acceso (2026-12-06). La lista son las
 * fichas libres de socio (sin cuenta, ni de baja, ni de prueba, ni de invitado); el
 * servidor lo vuelve a comprobar todo.
 */
export function VincularCuenta({
  profileId,
  email,
  fecha,
  fichas,
}: {
  profileId: string;
  email: string;
  fecha: string;
  fichas: { id: string; nombre: string }[];
}) {
  const [elegida, setElegida] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pendiente, empezar] = useTransition();
  const router = useRouter();
  const idSelect = `ficha-${profileId}`;

  return (
    <div className="space-y-2">
      <p className="text-sm text-tinta">
        <b className="font-semibold">{email}</b>
        <span className="text-tinta-suave"> · registrada el {fecha}</span>
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={idSelect} className="sr-only">
          Ficha de {email}
        </label>
        <select
          id={idSelect}
          value={elegida}
          disabled={pendiente}
          onChange={(e) => setElegida(e.target.value)}
          className="min-w-0 flex-1 rounded-xl border border-borde bg-tarjeta px-3 py-1.5 text-sm text-tinta disabled:opacity-60"
        >
          <option value="">Elige su ficha…</option>
          {fichas.map((f) => (
            <option key={f.id} value={f.id}>
              {f.nombre}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={pendiente || !elegida}
          onClick={() => {
            setError(null);
            empezar(async () => {
              const r = await vincularCuentaDirecto(profileId, elegida);
              if (r.error) {
                setError(r.error);
                return;
              }
              router.refresh();
            });
          }}
          className="rounded-xl bg-acento-fuerte px-3 py-1.5 text-sm font-semibold text-sobre-acento transition duration-100 hover:brightness-110 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50"
        >
          {pendiente ? "Dando acceso…" : "Darle acceso"}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-peligro-texto">
          {error}
        </p>
      )}
    </div>
  );
}
