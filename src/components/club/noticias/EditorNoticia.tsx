"use client";

import { useState } from "react";
import { BotonAccion } from "@/components/ui/BotonAccion";
import { LIMITES } from "@/lib/noticias/texto";
import type { Origen } from "@/lib/noticias/estados";
import {
  descartarNoticia,
  guardarNoticia,
  publicarNoticia,
  retirarNoticia,
} from "@/app/club/(vinculado)/noticias/actions";
import { ImagenNoticia } from "./ImagenNoticia";

const CAMPO =
  "w-full rounded-xl border border-borde bg-tarjeta px-3 py-2 text-tinta placeholder:text-tinta-suave";

/**
 * Una noticia pendiente de revisar: la junta edita texto y foto y decide.
 * Los campos son estado del cliente y cada botón es su propio `<form action>`
 * (para que `BotonAccion` sepa cuándo está trabajando). Publicar guarda ANTES
 * lo que se esté viendo: así no se publica el texto viejo por no haber pulsado
 * Guardar.
 */
export function EditorNoticia({
  id,
  origen,
  redactadoPor = null,
  imagenRuta,
  inicial,
  datosOrigen,
  publicada = false,
}: {
  id: string;
  origen: Origen;
  /** Quién escribió el texto: se enseña para saber cuánto fiarse de él. */
  redactadoPor?: "ia" | "plantilla" | "persona" | null;
  imagenRuta: string | null;
  inicial: { titulo: string; entradilla: string; cuerpo: string };
  datosOrigen: unknown;
  /** true: ya está publicada; solo se guarda o se retira. */
  publicada?: boolean;
}) {
  const [titulo, setTitulo] = useState(inicial.titulo);
  const [entradilla, setEntradilla] = useState(inicial.entradilla);
  const [cuerpo, setCuerpo] = useState(inicial.cuerpo);
  const [aviso, setAviso] = useState<{ malo: boolean; texto: string } | null>(null);

  const redaccion = { titulo, entradilla, cuerpo };

  async function guardar() {
    setAviso(null);
    const r = await guardarNoticia(id, redaccion);
    setAviso(r.error ? { malo: true, texto: r.error } : { malo: false, texto: "Guardado." });
  }
  async function publicar() {
    setAviso(null);
    const g = await guardarNoticia(id, redaccion);
    if (g.error) return setAviso({ malo: true, texto: g.error });
    const r = await publicarNoticia(id);
    if (r.error) setAviso({ malo: true, texto: r.error });
  }
  async function retirar() {
    setAviso(null);
    const r = await retirarNoticia(id);
    if (r.error) setAviso({ malo: true, texto: r.error });
  }
  async function retirarSinFoto() {
    setAviso(null);
    const r = await retirarNoticia(id, true);
    if (r.error) setAviso({ malo: true, texto: r.error });
  }
  async function descartar() {
    setAviso(null);
    const r = await descartarNoticia(id);
    if (r.error) setAviso({ malo: true, texto: r.error });
  }

  const quien =
    redactadoPor === "ia"
      ? "Redactada por IA"
      : redactadoPor === "plantilla"
        ? "Plantilla (la IA no respondió)"
        : redactadoPor === "persona"
          ? "Escrita por un socio"
          : null;

  return (
    <div className="space-y-3">
      {quien && <p className="text-xs font-semibold text-tinta-suave">{quien}</p>}
      <div className="space-y-1">
        <label htmlFor={`titulo-${id}`} className="text-sm font-semibold text-tinta">
          Título
        </label>
        <input
          id={`titulo-${id}`}
          type="text"
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
          maxLength={LIMITES.titulo}
          className={CAMPO}
        />
        <p className="text-right text-xs text-tinta-suave">
          {titulo.length}/{LIMITES.titulo}
        </p>
      </div>
      <div className="space-y-1">
        <label htmlFor={`entradilla-${id}`} className="text-sm font-semibold text-tinta">
          Entradilla
        </label>
        <textarea
          id={`entradilla-${id}`}
          value={entradilla}
          onChange={(e) => setEntradilla(e.target.value)}
          maxLength={LIMITES.entradilla}
          rows={2}
          className={CAMPO}
        />
        <p className="text-right text-xs text-tinta-suave">
          {entradilla.length}/{LIMITES.entradilla}
        </p>
      </div>
      <div className="space-y-1">
        <label htmlFor={`cuerpo-${id}`} className="text-sm font-semibold text-tinta">
          Noticia
        </label>
        <textarea
          id={`cuerpo-${id}`}
          value={cuerpo}
          onChange={(e) => setCuerpo(e.target.value)}
          maxLength={LIMITES.cuerpo}
          rows={10}
          className={CAMPO}
        />
        <p className="text-right text-xs text-tinta-suave">
          {cuerpo.length}/{LIMITES.cuerpo}
        </p>
      </div>

      <ImagenNoticia noticiaId={id} imagenRuta={imagenRuta} origen={origen} />

      {datosOrigen != null && (
        <details className="rounded-xl border border-borde bg-tarjeta-suave px-3 py-2">
          <summary className="cursor-pointer text-sm font-semibold text-tinta">
            Datos que se le dieron a la IA
          </summary>
          <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-words text-xs text-tinta-suave">
            {JSON.stringify(datosOrigen, null, 2)}
          </pre>
        </details>
      )}

      {imagenRuta && (
        <p className="text-xs text-tinta-suave">
          Si sale la foto de un menor, solo con permiso de su familia.
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <form action={guardar}>
          <BotonAccion variante="secundario" trabajando="Guardando…">
            Guardar
          </BotonAccion>
        </form>
        {publicada ? (
          <>
            <form action={retirar}>
              <BotonAccion variante="secundario" trabajando="Retirando…">
                Retirar
              </BotonAccion>
            </form>
            {imagenRuta && (
              <form action={retirarSinFoto}>
                <BotonAccion variante="secundario" trabajando="Retirando…">
                  Retirar y quitar la foto
                </BotonAccion>
              </form>
            )}
          </>
        ) : (
          <>
            <form action={publicar}>
              <BotonAccion trabajando="Publicando…">Publicar</BotonAccion>
            </form>
            <form action={descartar}>
              <BotonAccion variante="secundario" trabajando="Descartando…">
                Descartar
              </BotonAccion>
            </form>
          </>
        )}
      </div>
      {aviso && (
        <p
          role={aviso.malo ? "alert" : "status"}
          className={`text-sm ${aviso.malo ? "text-red-600" : "text-tinta-suave"}`}
        >
          {aviso.texto}
        </p>
      )}
    </div>
  );
}
