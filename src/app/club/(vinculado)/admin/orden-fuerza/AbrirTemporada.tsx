"use client";

import { useRef, useState, useTransition } from "react";
import { abrirTemporada, type ResultadoAbrirTemporada } from "./actions";
import { nombreConfirmado } from "@/lib/temporada-nueva";
import { parsearIdCalendario } from "@/lib/import/facv-config";
import { Banner } from "@/components/ui/Banner";

const CAMPO =
  "w-full rounded-xl border border-borde bg-tarjeta px-3 py-2 text-tinta placeholder:text-tinta-suave";

/**
 * "Abrir temporada nueva", plegado en un `details` cerrado: se hace una vez al año.
 *
 * SE ESCRIBE OTRA VEZ EL NOMBRE para confirmar, igual que "BORRAR" en Perfil: abrir una
 * temporada cierra la que esté en curso, y un segundo toque se da sin leer. El botón no
 * se habilita hasta que el nombre coincide; la acción vuelve a validar el resto (a ella
 * se la puede llamar sin pasar por aquí).
 *
 * El resumen de la sincronización se pinta aquí mismo: es lo único que dice si el orden
 * de fuerza nuevo ha entrado entero (fichas creadas, actualizadas y avisos), o si la
 * temporada se ha abierto sin orden porque la FACV aún enseñaba el del año pasado.
 *
 * UN SOLO ENVÍO: el botón se desactiva mientras trabaja, pero un doble toque rápido llega
 * antes de que React lo pinte desactivado; `enMarcha` lo para en el mismo toque. La
 * acción además reconoce la petición repetida (`peticionRepetida`).
 */
export function AbrirTemporada() {
  const [nombre, setNombre] = useState("");
  const [idTexto, setIdTexto] = useState("");
  const [inicio, setInicio] = useState("");
  const [confirmacion, setConfirmacion] = useState("");
  const [resultado, setResultado] = useState<ResultadoAbrirTemporada | null>(null);
  const [pendiente, empezar] = useTransition();
  const enMarcha = useRef(false);

  const idCalendario = parsearIdCalendario(idTexto);
  const idValido = idCalendario !== undefined;
  const listo = nombreConfirmado(nombre, confirmacion) && idValido && inicio !== "";

  function abrir() {
    if (enMarcha.current) return;
    enMarcha.current = true;
    setResultado(null);
    empezar(async () => {
      try {
        const r = await abrirTemporada(nombre, idCalendario ?? null, inicio);
        setResultado(r);
        if (!r.error) setConfirmacion("");
      } finally {
        enMarcha.current = false;
      }
    });
  }

  return (
    <details className="group rounded-xl border border-borde bg-tarjeta p-3">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-medium text-tinta">
        Abrir temporada nueva
        <span
          aria-hidden
          className="shrink-0 text-tinta-suave transition-transform group-open:rotate-180"
        >
          ▾
        </span>
      </summary>
      <div className="mt-3 space-y-3 text-sm text-tinta">
        <p className="text-tinta-suave">
          Cierra la temporada en curso (si la hay), abre la nueva y trae su orden de fuerza de
          la FACV. <b className="font-semibold">Si la FACV no contesta, no se cambia
          nada.</b> Si todavía enseña el orden de la temporada pasada, no se importa: la
          temporada se abre con el orden vacío (el calendario ya se puede usar) y el orden
          entra solo cuando la FACV publique el nuevo. Las temporadas anteriores siguen
          consultables.
        </p>

        <label className="block space-y-1">
          <span className="font-semibold">Nombre</span>
          <input
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            placeholder="Interclubs 2027"
            autoComplete="off"
            disabled={pendiente}
            className={CAMPO}
          />
        </label>

        <label className="block space-y-1">
          <span className="font-semibold">Id del calendario FACV (opcional)</span>
          <input
            value={idTexto}
            onChange={(e) => setIdTexto(e.target.value)}
            inputMode="numeric"
            autoComplete="off"
            disabled={pendiente}
            aria-invalid={!idValido}
            aria-describedby="ayuda-abrir-id"
            className={CAMPO}
          />
          <span id="ayuda-abrir-id" className="block text-xs text-tinta-suave">
            {idValido
              ? "Si la FACV aún no ha publicado el calendario, déjalo vacío y ponlo luego en Equipos y capitanes."
              : "Tiene que ser un número, o la URL entera del calendario de la FACV."}
          </span>
        </label>

        <label className="block space-y-1">
          <span className="font-semibold">Fecha de inicio</span>
          <input
            type="date"
            value={inicio}
            onChange={(e) => setInicio(e.target.value)}
            disabled={pendiente}
            aria-describedby="ayuda-abrir-inicio"
            className={CAMPO}
          />
          <span id="ayuda-abrir-inicio" className="block text-xs text-tinta-suave">
            Desde este día se aceptan jornadas del calendario.
          </span>
        </label>

        <label className="block space-y-1">
          <span className="font-semibold">Escribe otra vez el nombre para confirmar</span>
          <input
            value={confirmacion}
            onChange={(e) => setConfirmacion(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            disabled={pendiente}
            className={CAMPO}
          />
        </label>

        <button
          type="button"
          disabled={!listo || pendiente}
          onClick={abrir}
          className="w-full rounded-xl bg-acento-fuerte p-3 font-semibold text-sobre-acento transition hover:brightness-110 disabled:opacity-40"
        >
          {pendiente ? "Abriendo y consultando la FACV…" : "Abrir temporada"}
        </button>

        {resultado?.error && <Banner tipo="error">{resultado.error}</Banner>}
        {resultado && !resultado.error && (
          <Banner tipo="ok">
            {resultado.ordenPendiente ? (
              "Temporada abierta, todavía sin orden de fuerza."
            ) : (
              <>
                Temporada abierta. Orden de fuerza: {resultado.creados} en el orden,{" "}
                {resultado.actualizados} actualizados.
              </>
            )}
          </Banner>
        )}
        {/* Los avisos aparte y en ámbar: el de "la FACV aún enseña el orden de la
            temporada pasada" no es un éxito, y dentro del verde se leía como uno. */}
        {resultado && !resultado.error && resultado.avisos?.length ? (
          <Banner tipo="aviso">
            <ul className="list-disc space-y-0.5 pl-4">
              {resultado.avisos.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </Banner>
        ) : null}
      </div>
    </details>
  );
}
