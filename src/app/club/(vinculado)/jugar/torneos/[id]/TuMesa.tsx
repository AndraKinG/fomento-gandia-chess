"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Tarjeta } from "@/components/ui/Tarjeta";
import { Boton } from "@/components/ui/Boton";
import { Banner } from "@/components/ui/Banner";
import {
  desenlaceDe,
  type Color,
  type Desenlace,
  type QuePuede,
} from "@/lib/torneos/resultado-jugadores";
import { proponerResultado, responderPropuesta, retirarPropuesta } from "../actions";

export type TuMesaVista =
  | {
      tournamentId: string;
      ronda: number;
      mesa: number;
      pairingId: string;
      color: Color;
      rivalNombre: string;
      rivalSinCuenta: boolean;
      /** Lo que devuelve quePuede para quien mira. Nunca "nada" (entonces no hay tarjeta). */
      estado: Exclude<QuePuede, { tipo: "nada" }>;
      /** Para el "responder": "Joan dice que ganó él". */
      frase: string | null;
    }
  /** Esta ronda no juega: el descanso del impar o uno pedido (0060). */
  | { descansa: true; ronda: number; texto: string };

const BOTONES: { desenlace: Desenlace; texto: string }[] = [
  { desenlace: "gane", texto: "Gané" },
  { desenlace: "tablas", texto: "Tablas" },
  { desenlace: "perdi", texto: "Perdí" },
];

/** "Has dicho que …": el desenlace contado a quien lo apuntó. */
const LO_QUE_DIJISTE: Record<Desenlace, string> = {
  gane: "ganaste",
  tablas: "hicisteis tablas",
  perdi: "perdiste",
};

/**
 * TU MESA: lo que tiene que hacer quien juega la ronda en curso, sin buscar su fila.
 *
 * Los botones hablan en "Gané / Tablas / Perdí" y NO en "1-0 / 0-1" a propósito: el
 * resultado se guarda desde las blancas, y pedirle a cada jugador que lo traduzca él
 * es la forma más segura de que alguien con negras apunte al revés. La traducción la
 * hace el servidor con el color que tiene guardado, no con el que diga esta pantalla.
 *
 * Qué botones salen lo decide `quePuede` (el mismo que usan las acciones para negar),
 * así que aquí no se repite ninguna regla: la tarjeta solo pinta el estado.
 */
export function TuMesa({ vista }: { vista: TuMesaVista }) {
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [pendiente, startTransition] = useTransition();
  const router = useRouter();

  // Cuando llega un estado distinto (el rival contestó, se retiró la propuesta…) los
  // avisos de antes ya no hablan de esta tarjeta: "Esto ha cambiado, mira otra vez"
  // no debe quedarse encima de una tarjeta ya al día. Se ajusta durante el render (el
  // patrón de React para esto) y no en un efecto, que pintaría primero el aviso viejo.
  const firmaEstado =
    "descansa" in vista
      ? "descansa"
      : `${vista.estado.tipo}:${"propuesto" in vista.estado ? vista.estado.propuesto : ""}`;
  const [firmaVista, setFirmaVista] = useState(firmaEstado);
  if (firmaVista !== firmaEstado) {
    setFirmaVista(firmaEstado);
    setError(null);
    setAviso(null);
  }

  /**
   * Mismo patrón que `ejecutar` de GestionTorneo: el `try` está para que una acción
   * que LANZA (corte de red) diga algo en vez de dejar el botón mudo, que desde fuera
   * no se distingue de "no me deja".
   */
  function ejecutar(accion: () => Promise<{ error?: string; aviso?: string }>) {
    setError(null);
    setAviso(null);
    startTransition(async () => {
      try {
        const r = await accion();
        if (r.error) {
          // El error más normal aquí es "esto ha cambiado" (el rival ha contestado
          // entre medias). No hace falta refrescar a mano: la acción ya revalida la
          // página en ese caso y la tarjeta sale con el estado de ahora.
          setError(r.error);
          return;
        }
        if (r.aviso) setAviso(r.aviso);
        router.refresh();
      } catch {
        setError("No se ha podido hacer. Prueba otra vez o recarga la pantalla.");
      }
    });
  }

  if ("descansa" in vista) {
    return (
      <Tarjeta destacada>
        <p className="text-sm font-semibold text-tinta">Ronda {vista.ronda}</p>
        <p className="mt-1 text-sm text-tinta-suave">{vista.texto}</p>
      </Tarjeta>
    );
  }

  const { tournamentId, pairingId, estado, rivalNombre } = vista;
  // En "esperando", el botón que eligió va marcado: así se ve qué se dijo y que tocar
  // otro lo cambia, sin una pantalla aparte para "editar".
  const elegido = estado.tipo === "esperando" ? desenlaceDe(estado.propuesto, estado.color) : null;

  const proponer = (desenlace: Desenlace) =>
    ejecutar(() => proponerResultado(tournamentId, pairingId, desenlace));

  return (
    <Tarjeta destacada>
      <p className="text-sm font-semibold text-tinta">
        {`Ronda ${vista.ronda} · Tu mesa es la ${vista.mesa}`}
      </p>
      <p className="mt-0.5 text-sm text-tinta-suave">
        {`Llevas ${vista.color} contra ${rivalNombre}`}
      </p>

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

      {(estado.tipo === "proponer" || estado.tipo === "esperando") && (
        <div className="mt-3 space-y-2">
          <p className="text-sm text-tinta">
            {estado.tipo === "proponer"
              ? "¿Cómo ha ido?"
              : `Has dicho que ${LO_QUE_DIJISTE[elegido!]} · esperando a que ${rivalNombre} confirme`}
          </p>
          <div className="grid grid-cols-3 gap-2" role="group" aria-label="Resultado de tu partida">
            {BOTONES.map((b) => {
              const marcado = elegido === b.desenlace;
              return (
                <Boton
                  key={b.desenlace}
                  variante={marcado ? "solido" : "secundario"}
                  className="w-full text-sm"
                  disabled={pendiente}
                  // Volver a tocar el ya elegido no hace nada: repetir la misma
                  // propuesta no cambia nada y solo gastaría una llamada.
                  onClick={() => {
                    if (!marcado) proponer(b.desenlace);
                  }}
                  ariaLabel={marcado ? `${b.texto} (lo que has apuntado)` : undefined}
                >
                  {b.texto}
                </Boton>
              );
            })}
          </div>
          {estado.tipo === "proponer" && vista.rivalSinCuenta && (
            <p className="text-xs text-tinta-suave">
              {`${rivalNombre} no usa la app: tu resultado cuenta directamente.`}
            </p>
          )}
          {estado.tipo === "esperando" && (
            <button
              type="button"
              disabled={pendiente}
              onClick={() => ejecutar(() => retirarPropuesta(tournamentId, pairingId))}
              className="text-sm text-tinta-suave underline disabled:opacity-50"
            >
              Retirar
            </button>
          )}
        </div>
      )}

      {estado.tipo === "responder" && (
        <div className="mt-3 space-y-2">
          <p className="text-sm text-tinta">{vista.frase}</p>
          <div className="grid grid-cols-2 gap-2">
            {/* Se manda el valor QUE SE ESTÁ VIENDO: si el rival lo cambia entre medias,
                el servidor no confirma algo que esta pantalla no ha enseñado. */}
            <Boton
              variante="degradado"
              className="w-full text-sm"
              disabled={pendiente}
              onClick={() =>
                ejecutar(() => responderPropuesta(tournamentId, pairingId, true, estado.propuesto))
              }
            >
              Confirmar
            </Boton>
            <Boton
              variante="secundario"
              className="w-full text-sm"
              disabled={pendiente}
              onClick={() =>
                ejecutar(() => responderPropuesta(tournamentId, pairingId, false, estado.propuesto))
              }
            >
              No es así
            </Boton>
          </div>
        </div>
      )}
    </Tarjeta>
  );
}
