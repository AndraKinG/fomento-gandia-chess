"use client";

import { useRef, useState } from "react";
import { BotonAccion } from "@/components/ui/BotonAccion";
import { LIMITES } from "@/lib/noticias/texto";
import { proponerNoticia } from "@/app/club/(vinculado)/noticias/actions";
import { encogerImagen } from "./ImagenNoticia";

const CAMPO =
  "w-full rounded-xl border border-borde bg-tarjeta px-3 py-2 text-tinta placeholder:text-tinta-suave";

/** Formulario con el que cualquier socio propone una noticia a la junta. */
export function FormularioPropuesta() {
  const [titulo, setTitulo] = useState("");
  const [entradilla, setEntradilla] = useState("");
  const [cuerpo, setCuerpo] = useState("");
  const [foto, setFoto] = useState<File | null>(null);
  const [aviso, setAviso] = useState<{ malo: boolean; texto: string } | null>(null);
  const input = useRef<HTMLInputElement | null>(null);

  async function enviar() {
    setAviso(null);
    const datos = new FormData();
    datos.set("titulo", titulo);
    datos.set("entradilla", entradilla);
    datos.set("cuerpo", cuerpo);
    if (foto) datos.set("foto", foto);
    let r: { error?: string };
    try {
      r = await proponerNoticia(datos);
    } catch {
      // Una acción rechazada (red, tamaño…) no debe tirar la pantalla: el texto se conserva.
      setAviso({ malo: true, texto: "No se pudo enviar. Tu texto sigue aquí; inténtalo de nuevo." });
      return;
    }
    if (r.error) {
      setAviso({ malo: true, texto: r.error });
      return;
    }
    setTitulo("");
    setEntradilla("");
    setCuerpo("");
    setFoto(null);
    setAviso({ malo: false, texto: "Propuesta enviada. La junta la revisará antes de publicarla." });
  }

  return (
    <form action={enviar} className="space-y-3">
      <div className="space-y-1">
        <label htmlFor="prop-titulo" className="text-sm font-semibold text-tinta">
          Título
        </label>
        <input
          id="prop-titulo"
          type="text"
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
          maxLength={LIMITES.titulo}
          required
          className={CAMPO}
        />
        <p className="text-right text-xs text-tinta-suave">
          {titulo.length}/{LIMITES.titulo}
        </p>
      </div>
      <div className="space-y-1">
        <label htmlFor="prop-entradilla" className="text-sm font-semibold text-tinta">
          Entradilla (el resumen en una o dos frases)
        </label>
        <textarea
          id="prop-entradilla"
          value={entradilla}
          onChange={(e) => setEntradilla(e.target.value)}
          maxLength={LIMITES.entradilla}
          required
          rows={2}
          className={CAMPO}
        />
        <p className="text-right text-xs text-tinta-suave">
          {entradilla.length}/{LIMITES.entradilla}
        </p>
      </div>
      <div className="space-y-1">
        <label htmlFor="prop-cuerpo" className="text-sm font-semibold text-tinta">
          Noticia
        </label>
        <textarea
          id="prop-cuerpo"
          value={cuerpo}
          onChange={(e) => setCuerpo(e.target.value)}
          maxLength={LIMITES.cuerpo}
          required
          rows={8}
          className={CAMPO}
        />
        <p className="text-right text-xs text-tinta-suave">
          {cuerpo.length}/{LIMITES.cuerpo}
        </p>
      </div>

      <div className="space-y-1">
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          aria-label="Elegir foto de la propuesta"
          onChange={async (e) => {
            const fichero = e.target.files?.[0];
            e.target.value = "";
            if (!fichero) return;
            try {
              setFoto(await encogerImagen(fichero));
            } catch {
              setAviso({ malo: true, texto: "No se ha podido leer esa imagen. Prueba con otra." });
            }
          }}
        />
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => input.current?.click()}
            className="rounded-xl border border-borde bg-tarjeta px-3 py-1.5 text-sm text-tinta transition hover:bg-tarjeta-suave"
          >
            {foto ? "Cambiar foto" : "Añadir foto (opcional)"}
          </button>
          {foto && (
            <>
              <span className="text-xs text-tinta-suave">{Math.round(foto.size / 1024)} KB</span>
              <button
                type="button"
                onClick={() => setFoto(null)}
                className="text-sm text-tinta-suave underline"
              >
                Quitar
              </button>
            </>
          )}
        </div>
        <p className="text-xs text-tinta-suave">
          Si sale la foto de un menor, solo con permiso de su familia.
        </p>
      </div>

      <BotonAccion trabajando="Enviando…">Enviar a la junta</BotonAccion>
      {aviso && (
        <p
          role={aviso.malo ? "alert" : "status"}
          className={`text-sm ${aviso.malo ? "text-red-600" : "text-tinta-suave"}`}
        >
          {aviso.texto}
        </p>
      )}
    </form>
  );
}
