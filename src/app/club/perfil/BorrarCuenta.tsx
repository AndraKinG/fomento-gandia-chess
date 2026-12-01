"use client";

import { useState, useTransition } from "react";
import { borrarMiCuenta } from "./actions";
import { confirmacionValida } from "@/lib/cuenta/borrar";

/**
 * "Borrar mi cuenta", lo último del perfil y plegado.
 *
 * PLEGADO EN UN `details` CERRADO: es algo que se hace una vez en la vida, y abierto
 * sería un botón rojo saludando a todo el que entra a cambiar el tablero.
 *
 * SE ESCRIBE LA PALABRA en vez de un "¿seguro?": un segundo toque se da sin leer, una
 * palabra escrita no. El botón no se habilita hasta que la palabra vale, y la acción la
 * vuelve a comprobar (a ella se la puede llamar sin pasar por aquí).
 *
 * LO QUE SE QUEDA se dice antes de borrar: quien se va suele creer que desaparece
 * todo, y no es así —la ficha y el historial son del club—.
 *
 * SIN TRY/CATCH alrededor de la acción: si va bien, la acción hace `redirect` a /login
 * y Next lo hace llegar aquí como una excepción que tiene que seguir su camino para que
 * la navegación ocurra. Solo se pinta el `error` que la acción DEVUELVE.
 */
export function BorrarCuenta() {
  const [texto, setTexto] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pendiente, empezar] = useTransition();

  const valida = confirmacionValida(texto);

  function borrar() {
    setError(null);
    empezar(async () => {
      const r = await borrarMiCuenta(texto);
      if (r?.error) setError(r.error);
    });
  }

  return (
    <details className="rounded-2xl border border-borde bg-tarjeta">
      <summary className="cursor-pointer px-4 py-3 text-sm text-tinta-suave">
        Borrar mi cuenta
      </summary>
      <div className="space-y-3 border-t border-borde px-4 py-4 text-sm text-tinta">
        <p>
          <b className="font-semibold">Se borra</b> tu cuenta: tu acceso a la app, tus
          avisos y ajustes, qué partidas marcaste como favoritas, y de tu ficha la foto, las aperturas y
          el mote.
        </p>
        <p>
          <b className="font-semibold">Se queda</b> tu ficha de socio con tu nombre oficial,
          y tus resultados, partidas e inscripciones: son la historia del club. Si un día
          vuelves, te registras con el código del club y pides tu misma ficha.
        </p>
        <div className="space-y-1">
          <label htmlFor="confirmar-borrado" className="block font-semibold">
            Escribe BORRAR para confirmar
          </label>
          <input
            id="confirmar-borrado"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            disabled={pendiente}
            aria-describedby={error ? "error-borrado" : undefined}
            className="w-full rounded-xl border border-borde bg-tarjeta px-3 py-2 text-tinta placeholder:text-tinta-suave"
          />
        </div>
        <button
          type="button"
          disabled={!valida || pendiente}
          onClick={borrar}
          className="w-full rounded-xl bg-peligro p-3 font-semibold text-sobre-peligro transition hover:brightness-110 disabled:opacity-40"
        >
          {pendiente ? "Borrando…" : "Borrar mi cuenta"}
        </button>
        {error && (
          <p id="error-borrado" role="alert" className="text-sm text-peligro-texto">
            {error}
          </p>
        )}
      </div>
    </details>
  );
}
