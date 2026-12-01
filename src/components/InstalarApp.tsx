"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { CopiarEnlace } from "@/components/instalar/CopiarEnlace";
import { PasosAndroid, PasosIphone, PasosOrdenador } from "@/components/instalar/Pasos";
import { useInstalacion } from "@/components/instalar/useInstalacion";

/**
 * "Instalar la app": la guía para tenerla en la pantalla de inicio.
 *
 * LO PRIMORDIAL, dicho por el propietario el 2026-08-12: que CUALQUIER socio, con
 * cualquier móvil y cualquier navegador, tenga aquí la explicación de cómo
 * instalarla. Todo lo demás es secundario.
 *
 * POR QUÉ HIZO FALTA. El primer socio de prueba dijo que no le salió lo de
 * instalar, y había tres motivos distintos:
 *
 * 1. **En Android**, Chrome solo lo ofrece si la web responde algo SIN CONEXIÓN.
 *    Nuestro service worker no tenía manejador de `fetch`, así que la app no era
 *    instalable y el aviso no salía nunca (arreglado en `sw.js`).
 * 2. **En iPhone NO EXISTE ningún botón posible.** Safari no tiene ninguna API de
 *    instalación: la única vía es Compartir → Añadir a pantalla de inicio, a mano.
 *    Y ojo, **en iOS sin instalar NO HAY NOTIFICACIONES**.
 * 3. **Desde el navegador de WhatsApp no se puede instalar**, y es por donde entra
 *    casi todo el club. Es un WebView sin esa capacidad; no hay API que lo rodee.
 *
 * QUÉ NO SE PUEDE SABER, y por eso el texto es NEUTRO: desde una pestaña normal
 * **no hay forma fiable de saber si la app ya está instalada en el equipo**. Se
 * intentaron dos caminos y los dos fallaron en producción: `getInstalledRelatedApps()`
 * (no reporta PWA en Chrome de escritorio) y dejar una nota en `localStorage` desde
 * la app para que la leyera la pestaña (no compartían almacenamiento en el Chrome
 * del propietario). Así que **no se afirma nada**: se explica, y se recuerda que
 * quien ya la tenga la abra desde su icono. Lo único que sí se sabe con certeza es
 * cuándo estamos ejecutándonos DENTRO de la app (`display-mode: standalone`), y
 * ahí sí se dice.
 */

/**
 * "AHORA NO": la tarjeta de Inicio se puede posponer, y se acuerda un mes.
 *
 * Antes salía en CADA visita a Inicio hasta instalar, y eso es acosar a quien
 * simplemente prefiere usar la web —que es una opción legítima: la app funciona
 * igual en el navegador, solo se pierde los avisos—. Un mes es el equilibrio:
 * deja de estorbar de verdad, pero si cambia de móvil o de opinión, vuelve a
 * asomar una vez.
 *
 * NO SE PIERDE NADA AL POSPONERLA: en el Perfil la guía está siempre (`siempre`),
 * que es donde uno va a buscarla.
 *
 * Esto sí funciona con `localStorage`, a diferencia del recuerdo de "está
 * instalada" que se descartó: aquí no hace falta que la PWA y la pestaña compartan
 * nada — es la misma pestaña acordándose de lo que pulsó su dueño.
 */
const POSPUESTO = "fomento:instalar-pospuesto";
const UN_MES_MS = 30 * 24 * 60 * 60 * 1000;
const AVISO_POSPUESTO = "fomento:pospuesto";

function leerPospuesto(): boolean {
  try {
    const cuando = Number(window.localStorage.getItem(POSPUESTO));
    return Number.isFinite(cuando) && cuando > 0 && Date.now() - cuando < UN_MES_MS;
  } catch {
    return false;
  }
}

/** Se escucha el evento propio (misma pestaña) y `storage` (otra pestaña). */
function suscribirseAlPospuesto(avisar: () => void): () => void {
  window.addEventListener(AVISO_POSPUESTO, avisar);
  window.addEventListener("storage", avisar);
  return () => {
    window.removeEventListener(AVISO_POSPUESTO, avisar);
    window.removeEventListener("storage", avisar);
  };
}

function noPospuestoEnElServidor(): boolean {
  return false;
}

function posponer(): void {
  try {
    window.localStorage.setItem(POSPUESTO, String(Date.now()));
  } catch {
    // Sin almacenamiento no se puede recordar; se esconde solo hasta recargar.
  }
  window.dispatchEvent(new Event(AVISO_POSPUESTO));
}

export function InstalarApp({
  compacto = false,
  siempre = false,
}: {
  compacto?: boolean;
  /**
   * true = DI ALGO SIEMPRE, aunque no haya botón que ofrecer.
   *
   * Es para el Perfil, que es donde uno va A BUSCARLO: allí la guía tiene que
   * estar pase lo que pase, para cualquier navegador. En Inicio se queda en false
   * y solo aparece cuando hay algo que pulsar, o sería ruido.
   */
  siempre?: boolean;
}) {
  const {
    dispositivo,
    navegador,
    ordenadorConChromeOEdge,
    puedeInstalar,
    instalar,
    abrirEnNavegadorBueno,
  } = useInstalacion();
  const pospuesto = useSyncExternalStore(
    suscribirseAlPospuesto,
    leerPospuesto,
    noPospuestoEnElServidor
  );

  if (dispositivo === "mirando") return null;

  const enLaApp = dispositivo === "pwa";
  const fueraDelNavegador = dispositivo === "appExterna" || dispositivo === "iphoneSinSafari";
  const sinNavegadorEspecial = dispositivo === "android" || dispositivo === "ordenador";
  const puedePulsar = sinNavegadorEspecial && puedeInstalar;

  // En Inicio esto desaparece cuando no hay nada que pulsar ni que explicar, y
  // también si el socio dijo "ahora no" en el último mes.
  if (!siempre && (enLaApp || pospuesto || (sinNavegadorEspecial && !puedeInstalar))) {
    return null;
  }

  const caja = compacto
    ? "space-y-3"
    : "space-y-3 rounded-2xl border border-borde-acento bg-tarjeta p-4 shadow-sm";
  const boton =
    "rounded-xl bg-acento-fuerte px-4 py-2 text-sm font-semibold text-sobre-acento transition duration-100 hover:brightness-110 active:scale-[0.97]";

  // ESTAR DENTRO DE LA APP es lo único que se puede afirmar sin equivocarse.
  if (enLaApp) {
    return (
      <div className={caja}>
        <p className="text-sm font-semibold text-tinta">
          <span aria-hidden>✅</span> Estás usando la app instalada
        </p>
        <p className="text-sm text-tinta-suave">
          Si la quieres también en otro móvil u ordenador, entra allí con tu cuenta
          y verás cómo hacerlo.
        </p>
      </div>
    );
  }

  const enIphone = dispositivo === "iphone" || dispositivo === "iphoneSinSafari";

  // LOS PASOS DIBUJADOS del móvil que tiene delante (antes era un párrafo de texto
  // que no decía QUÉ botón era Compartir). Desde otra app, los del sistema que hay
  // debajo: son los que tocará en cuanto salga al navegador bueno.
  const pasos = enIphone ? (
    <PasosIphone />
  ) : dispositivo === "ordenador" ? (
    // FIREFOX O SAFARI DE MAC no pueden tenerla como app: los pasos de Chrome les
    // mandarían a buscar un icono que no existe. Si el navegador dio el aviso, sí
    // vale (es de la familia de Chrome aunque no se llame así).
    ordenadorConChromeOEdge || puedeInstalar ? (
      <PasosOrdenador />
    ) : (
      <p className="text-sm text-tinta-suave">
        En el ordenador se puede con Chrome o Edge. Si usas otro navegador, escanea con el
        móvil el QR de{" "}
        <Link href="/app" className="text-acento-texto underline underline-offset-2">
          la página de la app
        </Link>
        .
      </p>
    )
  ) : (
    // En el navegador de otra app no hay "navegador de Android" que valga: el
    // botón de arriba lo lleva a Chrome, así que se enseñan los de Chrome.
    <PasosAndroid navegador={navegador ?? "chrome"} />
  );

  // EL NAVEGADOR DE DENTRO DE OTRA APP QUE SE HACE PASAR POR EL BUENO (Telegram, Gmail…
  // abren una ventanita de Safari o una "pestaña personalizada" de Chrome con el mismo
  // user agent): no se puede detectar, así que se dice cómo salir. Ver `DescargarApp`.
  const pista =
    dispositivo === "iphone" ? (
      <p className="text-xs text-tinta-suave">
        ¿No aparece «Añadir a pantalla de inicio»? Ábrela en Safari con la brújula, o copia
        el enlace y pégalo en Safari.
      </p>
    ) : dispositivo === "android" ? (
      <p className="text-xs text-tinta-suave">
        Si en el menú solo ves «Abrir en Chrome», tócalo primero.
      </p>
    ) : null;

  // Una frase arriba, para que se entienda la tarjeta sin abrir los pasos.
  const entradilla = fueraDelNavegador
    ? "Has entrado desde otra app y desde ahí no se puede descargar. Un toque y sigues en el navegador:"
    : dispositivo === "iphone"
      ? "En Safari: toca Compartir y elige «Añadir a pantalla de inicio»."
      : puedePulsar
        ? "Con «Descargar» la tienes a un toque, como cualquier app, con los avisos del club."
        : null;

  return (
    <div className={caja}>
      <p className="text-sm font-semibold text-tinta">
        <span aria-hidden>📲</span> Descargar la app
      </p>

      {entradilla && <p className="text-sm text-tinta-suave">{entradilla}</p>}

      {/* LOS BOTONES, PRIMERO. Con los pasos delante, la tarjeta de Inicio medía ~500 px
          a 375 y «Ahora no» quedaba debajo de todo (revisión final del 2026-12-01). */}
      <div className="flex flex-wrap items-center gap-2">
        {puedePulsar && (
          <button type="button" onClick={instalar} className={boton}>
            Descargar
          </button>
        )}
        {fueraDelNavegador && (
          <button type="button" onClick={abrirEnNavegadorBueno} className={boton}>
            {dispositivo === "iphoneSinSafari" ? "Abrir en Safari" : "Abrir en Chrome"}
          </button>
        )}
        {/* EL PLAN B QUE FUNCIONA SIEMPRE: con el enlace copiado, pegarlo en el
            navegador es un paso que nadie falla. Copia `/app`, la de los pasos. */}
        <CopiarEnlace className="rounded-xl border border-borde bg-tarjeta px-3 py-2 text-sm text-tinta transition hover:bg-tarjeta-suave active:scale-[0.97]" />

        {/* "Ahora no" SOLO en la tarjeta de Inicio: en el Perfil la guía es el
            contenido de la pantalla, no una interrupción, y poder cerrarla allí
            no tendría sentido. */}
        {!siempre && (
          <button
            type="button"
            onClick={posponer}
            className="rounded-xl px-3 py-2 text-sm text-tinta-suave underline underline-offset-2 transition hover:text-tinta"
          >
            Ahora no
          </button>
        )}
      </div>

      {/* LOS PASOS: en el Perfil, a la vista (es donde se va a buscarlos); en Inicio,
          plegados, para que la tarjeta no se coma la pantalla. */}
      {siempre ? (
        <>
          {pasos}
          {pista}
        </>
      ) : (
        <details>
          <summary className="cursor-pointer text-sm text-acento-texto underline underline-offset-2">
            Cómo se hace, paso a paso
          </summary>
          <div className="mt-3 space-y-3">
            {pasos}
            {pista}
          </div>
        </details>
      )}

      {enIphone && (
        <p className="text-xs text-tinta-suave">
          En iPhone y iPad hace falta tenerla en la pantalla de inicio para poder recibir
          los avisos del club.
        </p>
      )}

      {/* LA GUÍA PARA CUALQUIER NAVEGADOR vive ahora en la página pública `/app`
          (antes era una lista plegada aquí): es la petición de fondo del
          propietario, que nadie se quede sin saber cómo hacerlo, tenga el móvil que
          tenga, y allí la ve también quien todavía no tiene cuenta. */}
      <Link
        href="/app"
        className="inline-block text-xs text-acento-texto underline underline-offset-2"
      >
        Cómo se hace en otros móviles ›
      </Link>
    </div>
  );
}
