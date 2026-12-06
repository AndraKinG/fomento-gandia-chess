"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Boton } from "@/components/ui/Boton";
import { Banner } from "@/components/ui/Banner";
import { borrarPareja, crearPareja } from "../actions";
import { AnadirInvitado } from "./AnadirInvitado";

export type ParejaVista = {
  id: string;
  nombre: string;
  /** Nombres de quien juega en el tablero 1 y en el 2. */
  tablero1: string;
  tablero2: string;
};

/**
 * La junta forma las parejas de un torneo por parejas (0062): nombre, quién juega en el
 * tablero 1 (normalmente el de más ELO) y quién en el 2. Fijo todo el torneo. Solo en
 * inscripción; el servidor lo vuelve a comprobar todo.
 */
export function GestionParejas({
  tournamentId,
  parejas,
  libres,
}: {
  tournamentId: string;
  parejas: ParejaVista[];
  /** Socios activos (e invitados) que aún no están en ninguna pareja. */
  libres: { ficha: string; nombre: string; invitado: boolean }[];
}) {
  const [nombre, setNombre] = useState("");
  const [t1, setT1] = useState("");
  const [t2, setT2] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [pendiente, startTransition] = useTransition();
  const router = useRouter();
  const idNombre = useId();
  const idT1 = useId();
  const idT2 = useId();

  function ejecutar(accion: () => Promise<{ error?: string; aviso?: string }>, alAcabar?: () => void) {
    setError(null);
    setAviso(null);
    startTransition(async () => {
      try {
        const r = await accion();
        if (r.error) setError(r.error);
        else {
          if (r.aviso) setAviso(r.aviso);
          alAcabar?.();
        }
        router.refresh();
      } catch {
        setError("No se ha podido hacer. Prueba otra vez o recarga la pantalla.");
      }
    });
  }

  const opcion = (l: { ficha: string; nombre: string; invitado: boolean }) => (
    <option key={l.ficha} value={l.ficha}>
      {l.nombre}
      {l.invitado ? " (invitado)" : ""}
    </option>
  );

  return (
    <div className="space-y-3">
      {error && <Banner tipo="error">{error}</Banner>}
      {aviso && <Banner tipo="aviso">{aviso}</Banner>}
      <p className="text-xs text-tinta-suave">
        Cada uno juega siempre en su tablero. La lista se cierra al generar la primera ronda.
      </p>

      {parejas.length > 0 && (
        <ul className="divide-y divide-borde rounded-xl border border-borde">
          {parejas.map((p) => (
            <li key={p.id} className="flex items-center gap-2 px-3 py-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-tinta">{p.nombre}</span>
                <span className="block truncate text-xs text-tinta-suave">
                  1: {p.tablero1} · 2: {p.tablero2}
                </span>
              </span>
              <button
                type="button"
                disabled={pendiente}
                onClick={() => ejecutar(() => borrarPareja(tournamentId, p.id))}
                className="shrink-0 text-xs text-tinta-suave underline disabled:opacity-50"
              >
                Deshacer
              </button>
            </li>
          ))}
        </ul>
      )}

      <form
        className="space-y-2 rounded-xl border border-borde px-3 py-3"
        onSubmit={(e) => {
          e.preventDefault();
          ejecutar(
            () => crearPareja(tournamentId, nombre, t1, t2),
            () => {
              setNombre("");
              setT1("");
              setT2("");
            }
          );
        }}
      >
        <p className="text-sm font-semibold text-tinta">Formar pareja</p>
        <div>
          <label htmlFor={idNombre} className="block text-xs font-medium text-tinta">
            Nombre de la pareja
          </label>
          <input
            id={idNombre}
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            disabled={pendiente}
            maxLength={60}
            autoComplete="off"
            className="w-full rounded-lg border border-borde bg-tarjeta px-2 py-1.5 text-sm text-tinta"
          />
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div>
            <label htmlFor={idT1} className="block text-xs font-medium text-tinta">
              Tablero 1
            </label>
            <select
              id={idT1}
              value={t1}
              onChange={(e) => setT1(e.target.value)}
              disabled={pendiente}
              className="w-full rounded-lg border border-borde bg-tarjeta px-2 py-1.5 text-sm text-tinta"
            >
              <option value="">Elige…</option>
              {libres.filter((l) => l.ficha !== t2).map(opcion)}
            </select>
          </div>
          <div>
            <label htmlFor={idT2} className="block text-xs font-medium text-tinta">
              Tablero 2
            </label>
            <select
              id={idT2}
              value={t2}
              onChange={(e) => setT2(e.target.value)}
              disabled={pendiente}
              className="w-full rounded-lg border border-borde bg-tarjeta px-2 py-1.5 text-sm text-tinta"
            >
              <option value="">Elige…</option>
              {libres.filter((l) => l.ficha !== t1).map(opcion)}
            </select>
          </div>
        </div>
        <Boton
          variante="secundario"
          type="submit"
          className="text-sm"
          disabled={pendiente || nombre.trim() === "" || !t1 || !t2}
        >
          {pendiente ? "Guardando…" : "Formar pareja"}
        </Boton>
      </form>

      <AnadirInvitado tournamentId={tournamentId} />
    </div>
  );
}
