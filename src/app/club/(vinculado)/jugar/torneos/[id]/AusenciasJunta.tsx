"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Boton } from "@/components/ui/Boton";
import { Banner } from "@/components/ui/Banner";
import { AnadirInvitado } from "./AnadirInvitado";
import {
  deshacerRetirada,
  incorporarTarde,
  pedirDescanso,
  quitarDescanso,
  retirarJugador,
} from "../ausencias-actions";

export type InscritoJunta = {
  ficha: string;
  nombre: string;
  entraEnRonda: number;
  retiradoDesde: number | null;
  /** Sus descansos pedidos, con lo que vale cada uno. */
  pedidos: { ronda: number; vale: number }[];
};

/**
 * Lo que hace la junta, como árbitro, con quien no viene, se va o llega tarde (0060).
 * Solo en los suizos de la app. Va plegado: es trabajo de tarde de torneo, no algo que se
 * mire siempre. El servidor lo vuelve a comprobar todo.
 */
export function AusenciasJunta({
  tournamentId,
  empezado,
  inscritos,
  rondasFuturas,
  candidatos,
}: {
  tournamentId: string;
  /** En curso: hay retiradas e incorporaciones. En inscripción, solo descansos. */
  empezado: boolean;
  inscritos: InscritoJunta[];
  /** Rondas aún sin emparejar. */
  rondasFuturas: number[];
  /** Socios activos sin inscribir, para incorporar tarde. */
  candidatos: { ficha: string; nombre: string }[];
}) {
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [retirando, setRetirando] = useState<string | null>(null);
  const [nuevo, setNuevo] = useState("");
  const [comoDescansos, setComoDescansos] = useState(false);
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

  const futuras = new Set(rondasFuturas);

  return (
    <details className="rounded-2xl border border-borde bg-tarjeta">
      <summary className="cursor-pointer px-3 py-2 text-sm font-semibold text-tinta">
        Ausencias, retiradas{empezado ? " e incorporaciones" : ""} (junta)
      </summary>
      <div className="space-y-3 border-t border-borde px-3 py-3">
        {error && <Banner tipo="error">{error}</Banner>}
        {aviso && <Banner tipo="aviso">{aviso}</Banner>}

        <ul className="divide-y divide-borde">
          {inscritos.map((i) => {
            const retirado = i.retiradoDesde !== null;
            const libres = rondasFuturas.filter(
              (r) =>
                r >= i.entraEnRonda &&
                (i.retiradoDesde === null || r < i.retiradoDesde) &&
                !i.pedidos.some((p) => p.ronda === r)
            );
            return (
              <li key={i.ficha} className="space-y-1 py-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-sm text-tinta">{i.nombre}</span>
                  {retirado && (
                    <span className="rounded bg-tarjeta-suave px-1.5 py-0.5 text-xs text-tinta-suave">
                      retirado desde la ronda {i.retiradoDesde}
                    </span>
                  )}
                  {i.entraEnRonda > 1 && (
                    <span className="rounded bg-tarjeta-suave px-1.5 py-0.5 text-xs text-tinta-suave">
                      entra en la ronda {i.entraEnRonda}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {i.pedidos.map((p) =>
                    futuras.has(p.ronda) ? (
                      <button
                        key={p.ronda}
                        type="button"
                        disabled={pendiente}
                        onClick={() => ejecutar(() => quitarDescanso(tournamentId, p.ronda, i.ficha))}
                        title="Quitar este descanso"
                        className="rounded-lg bg-acento-fuerte px-2 py-0.5 text-xs font-semibold text-sobre-acento disabled:opacity-50"
                      >
                        Descansa R{p.ronda} ({p.vale > 0 ? "+½" : "0"}) ✕
                      </button>
                    ) : (
                      <span key={p.ronda} className="rounded bg-tarjeta-suave px-2 py-0.5 text-xs text-tinta-suave">
                        Descansó R{p.ronda} ({p.vale > 0 ? "+½" : "0"})
                      </span>
                    )
                  )}
                  {!retirado && libres.length > 0 && (
                    <select
                      aria-label={`Descanso pedido para ${i.nombre}`}
                      value=""
                      disabled={pendiente}
                      onChange={(e) => {
                        const r = Number(e.target.value);
                        if (r) ejecutar(() => pedirDescanso(tournamentId, r, i.ficha));
                      }}
                      className="rounded-lg border border-borde bg-tarjeta px-2 py-0.5 text-xs text-tinta"
                    >
                      <option value="">Descanso en…</option>
                      {libres.map((r) => (
                        <option key={r} value={r}>
                          ronda {r}
                        </option>
                      ))}
                    </select>
                  )}
                  {empezado &&
                    (retirado ? (
                      <button
                        type="button"
                        disabled={pendiente}
                        onClick={() => ejecutar(() => deshacerRetirada(tournamentId, i.ficha))}
                        className="text-xs text-acento-texto underline disabled:opacity-50"
                      >
                        Deshacer retirada
                      </button>
                    ) : retirando === i.ficha ? (
                      <span className="flex items-center gap-2 text-xs">
                        <span className="text-tinta">¿Retirarlo?</span>
                        <button
                          type="button"
                          disabled={pendiente}
                          onClick={() => {
                            setRetirando(null);
                            ejecutar(() => retirarJugador(tournamentId, i.ficha));
                          }}
                          className="font-semibold text-acento-texto underline disabled:opacity-50"
                        >
                          Sí
                        </button>
                        <button type="button" onClick={() => setRetirando(null)} className="text-tinta-suave underline">
                          No
                        </button>
                      </span>
                    ) : (
                      rondasFuturas.length > 0 && (
                        <button
                          type="button"
                          disabled={pendiente}
                          onClick={() => setRetirando(i.ficha)}
                          className="text-xs text-tinta-suave underline disabled:opacity-50"
                        >
                          Retirar
                        </button>
                      )
                    ))}
                </div>
              </li>
            );
          })}
        </ul>

        {empezado && rondasFuturas.length > 0 && candidatos.length > 0 && (
          <form
            className="space-y-2 border-t border-borde pt-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!nuevo) return;
              const ficha = nuevo;
              ejecutar(async () => {
                const r = await incorporarTarde(tournamentId, ficha, comoDescansos);
                if (!r.error) {
                  setNuevo("");
                  setComoDescansos(false);
                }
                return r;
              });
            }}
          >
            <label htmlFor="incorporar-tarde" className="block text-xs font-medium text-tinta">
              Incorporar con el torneo empezado (entra en la ronda {rondasFuturas[0]})
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <select
                id="incorporar-tarde"
                value={nuevo}
                onChange={(e) => setNuevo(e.target.value)}
                disabled={pendiente}
                className="min-w-0 flex-1 rounded-lg border border-borde bg-tarjeta px-2 py-1.5 text-sm text-tinta"
              >
                <option value="">Elige un socio…</option>
                {candidatos.map((c) => (
                  <option key={c.ficha} value={c.ficha}>
                    {c.nombre}
                  </option>
                ))}
              </select>
              <Boton variante="secundario" type="submit" className="text-sm" disabled={pendiente || !nuevo}>
                Incorporar
              </Boton>
            </div>
            {rondasFuturas[0] > 1 && (
              <label className="flex items-start gap-2 text-xs text-tinta-suave">
                <input
                  type="checkbox"
                  checked={comoDescansos}
                  onChange={(e) => setComoDescansos(e.target.checked)}
                  disabled={pendiente}
                  className="mt-0.5 h-4 w-4 accent-[#0369a1]"
                />
                Contar las rondas que se ha perdido como descansos pedidos (gastan su cupo de medio punto).
                Sin marcar, valen 0.
              </label>
            )}
          </form>
        )}

        {/* Un invitado (0061) se crea aquí y luego se elige arriba en "Incorporar". */}
        {empezado && rondasFuturas.length > 0 && <AnadirInvitado tournamentId={tournamentId} />}
      </div>
    </details>
  );
}
