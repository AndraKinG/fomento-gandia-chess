"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { PasosAndroid, PasosIphone } from "@/components/instalar/Pasos";
import { registrarServiceWorker, useInstalacion } from "@/components/instalar/useInstalacion";
import type { Dispositivo, NavegadorAndroid } from "@/lib/instalar/dispositivo";

/**
 * El bloque de la página pública `/app` que cambia según el móvil de quien mira.
 *
 * UN SOLO BLOQUE, el de SU móvil (spec del 2026-12-01): quien llega desde el cartel o
 * desde WhatsApp no tiene que elegir entre los pasos de todos. La lista completa queda
 * abajo, plegada, en el marco del servidor (`src/app/app/page.tsx`), por si la
 * detección se equivoca o lo está enseñando otra persona.
 *
 * La primera pintada sale con el móvil que la página dedujo del User-Agent
 * (`dispositivoInicial`): sin eso el bloque aparecía de golpe al hidratar y empujaba
 * todo lo de abajo (CLS 0,248 en Lighthouse móvil). Sin valor inicial, en el servidor
 * no se pinta nada ("mirando").
 *
 * Se dice "descargar", no "instalar": es la palabra que entiende el socio.
 */

const SUBTITULO = "text-2xl font-semibold tracking-[-0.015em] text-tinta";
const TEXTO = "text-lg leading-relaxed text-tinta-suave";
const BOTON_GRANDE =
  "inline-flex items-center rounded-full bg-acento-fuerte px-8 py-4 text-lg font-semibold text-sobre-acento transition duration-100 hover:brightness-110 active:scale-[0.97]";
const BOTON_SECUNDARIO =
  "inline-flex items-center rounded-full border border-borde-acento px-6 py-3 font-semibold text-acento-texto transition duration-100 hover:bg-tarjeta-suave active:scale-[0.97]";

/** La dirección de ESTA página, para pegarla en el navegador bueno. */
function direccionDeEstaPagina(): string {
  return window.location.origin + "/app";
}

/**
 * "Copiar enlace": EL PLAN B QUE FUNCIONA SIEMPRE cuando el botón de abrir en
 * Chrome/Safari no hace nada. Si ni copiar se puede (algunos navegadores dentro de
 * otras apps no dejan), se enseña la dirección para copiarla a mano.
 */
function CopiarEnlace() {
  const [estado, setEstado] = useState<"nada" | "copiado" | "fallo">("nada");

  function copiar() {
    const direccion = direccionDeEstaPagina();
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
      <button type="button" onClick={copiar} className={BOTON_SECUNDARIO}>
        {estado === "copiado" ? "¡Copiado!" : "Copiar enlace"}
      </button>
      <p aria-live="polite" className="basis-full text-sm text-tinta-suave">
        {estado === "copiado" && "Ahora pégalo en la barra de direcciones del navegador."}
        {estado === "fallo" && (
          <>
            No se ha podido copiar. Escribe esto en el navegador:{" "}
            <span className="select-all break-all font-semibold text-tinta">
              {direccionDeEstaPagina()}
            </span>
          </>
        )}
      </p>
    </>
  );
}

export function DescargarApp({
  dispositivoInicial,
  navegadorInicial,
}: {
  /** Lo que la página ya dedujo del User-Agent: así la primera pintada trae el bloque. */
  dispositivoInicial?: Dispositivo;
  navegadorInicial?: NavegadorAndroid | null;
}) {
  const { dispositivo, navegador, puedeInstalar, instalar, abrirEnNavegadorBueno } =
    useInstalacion({ dispositivoInicial, navegadorInicial });

  // Sin el service worker, Chrome no ofrece descargarla fuera de `/club`, que es
  // donde se registraba hasta ahora. Es el mismo `sw.js` de siempre.
  useEffect(() => {
    registrarServiceWorker();
  }, []);

  if (dispositivo === "mirando") return null;

  // DENTRO DE LA APP es lo único que se puede afirmar sin equivocarse: aquí sí se
  // dice "ya la tienes", y ninguna instrucción (Review Focus 5).
  if (dispositivo === "pwa") {
    return (
      <section className="space-y-6">
        <h2 className={SUBTITULO}>Ya tienes la app.</h2>
        <p className={TEXTO}>Estás usándola ahora mismo. Entra y sigue donde lo dejaste.</p>
        <Link href="/club" className={BOTON_GRANDE}>
          Entrar
        </Link>
      </section>
    );
  }

  // DESDE WHATSAPP, INSTAGRAM o el Chrome del iPhone: lo PRIMERO es salir al navegador
  // bueno (Review Focus 1). Los pasos van debajo: son los que tocará en cuanto salga.
  if (dispositivo === "appExterna" || dispositivo === "iphoneSinSafari") {
    const enIphone = dispositivo === "iphoneSinSafari";
    return (
      <section className="space-y-6">
        <h2 className={SUBTITULO}>Desde aquí no se puede descargar.</h2>
        <p className={TEXTO}>
          {enIphone
            ? "En iPhone solo se puede desde Safari. Un toque y sigues allí, en esta misma página:"
            : "Has abierto el enlace dentro de otra app. Un toque y sigues en Chrome, en esta misma página:"}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={abrirEnNavegadorBueno} className={BOTON_GRANDE}>
            {enIphone ? "Abrir en Safari" : "Abrir en Chrome"}
          </button>
          <CopiarEnlace />
        </div>
        <div className="space-y-3 pt-4">
          <p className="font-semibold text-tinta">
            Y allí, {enIphone ? "en Safari" : "en Chrome"}:
          </p>
          {enIphone ? <PasosIphone /> : <PasosAndroid navegador="chrome" />}
        </div>
      </section>
    );
  }

  if (dispositivo === "iphone") {
    return (
      <section className="space-y-6">
        <h2 className={SUBTITULO}>En tu iPhone, tres pasos.</h2>
        <PasosIphone />
        <p className="text-sm text-tinta-suave">
          En iPhone hace falta para recibir los avisos del club.
        </p>
      </section>
    );
  }

  // ANDROID: el botón SOLO si Chrome ha dado el aviso; sin él, un botón que no hace
  // nada sería peor que ninguno. Los pasos, siempre (Review Focus 3).
  if (dispositivo === "android") {
    return (
      <section className="space-y-6">
        {puedeInstalar ? (
          <>
            <button type="button" onClick={instalar} className={BOTON_GRANDE}>
              Descargar la app
            </button>
            <p className={TEXTO}>Si el botón no hace nada, desde el menú del navegador:</p>
          </>
        ) : (
          <h2 className={SUBTITULO}>En tu móvil, tres pasos.</h2>
        )}
        <PasosAndroid navegador={navegador ?? "chrome"} />
      </section>
    );
  }

  // ORDENADOR: la app se usa sobre todo en el móvil, así que lo primero es el QR.
  return (
    <section className="space-y-6">
      <h2 className={SUBTITULO}>Escanéalo con la cámara del móvil.</h2>
      <p className={TEXTO}>Se abre esta misma página en el móvil, con sus pasos.</p>
      {/* El SVG ya trae fondo blanco y margen: se lee también con el tema oscuro. */}
      <Image
        src="/qr-app.svg"
        alt="Código QR que abre en el móvil la página para descargar la app del club"
        width={240}
        height={240}
        className="rounded-2xl border border-borde"
      />
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
        {puedeInstalar && (
          <button type="button" onClick={instalar} className={BOTON_SECUNDARIO}>
            Descargar también en este ordenador
          </button>
        )}
        <a
          href="/qr-app.svg"
          download="qr-app-fomento.svg"
          className="font-semibold text-acento-texto hover:underline"
        >
          Descargar el QR para imprimir ›
        </a>
      </div>
    </section>
  );
}
