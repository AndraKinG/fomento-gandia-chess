"use client";

import { useState } from "react";

/**
 * La dirección de la página pública `/app`, para pegarla en el navegador bueno.
 *
 * SIEMPRE `/app`, también desde la tarjeta de dentro (`InstalarApp`): antes la tarjeta
 * copiaba `/club`, y quien salía de WhatsApp con ese enlace caía en el login en vez de
 * en los pasos.
 */
function direccionDeLaApp(): string {
  return window.location.origin + "/app";
}

/**
 * "Copiar enlace": EL PLAN B QUE FUNCIONA SIEMPRE cuando el botón de abrir en
 * Chrome/Safari no hace nada. Si ni copiar se puede (algunos navegadores dentro de
 * otras apps no dejan), se enseña la dirección para copiarla a mano — y NO se dice
 * "¡Copiado!" si no se ha copiado (la tarjeta de dentro lo decía igualmente).
 *
 * Va dentro de una fila `flex flex-wrap`: el mensaje ocupa una línea entera
 * (`basis-full`) y se va al final (`order-last`), para no partir la fila de botones.
 * Se usa en la página `/app` (`DescargarApp`) y en la tarjeta (`InstalarApp`).
 */
export function CopiarEnlace({ className }: { className: string }) {
  const [estado, setEstado] = useState<"nada" | "copiado" | "fallo">("nada");

  function copiar() {
    const direccion = direccionDeLaApp();
    if (!navigator.clipboard) {
      setEstado("fallo");
      return;
    }
    navigator.clipboard.writeText(direccion).then(
      () => setEstado("copiado"),
      () => setEstado("fallo")
    );
  }

  return (
    <>
      <button type="button" onClick={copiar} className={className}>
        {estado === "copiado" ? "¡Copiado!" : "Copiar enlace"}
      </button>
      <p aria-live="polite" className="order-last basis-full text-sm text-tinta-suave">
        {estado === "copiado" && "Ahora pégalo en la barra de direcciones del navegador."}
        {estado === "fallo" && (
          <>
            No se ha podido copiar. Escribe esto en el navegador:{" "}
            <span className="select-all break-all font-semibold text-tinta">
              {direccionDeLaApp()}
            </span>
          </>
        )}
      </p>
    </>
  );
}
