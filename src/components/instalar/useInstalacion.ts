"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import {
  detectarDispositivo,
  enlaceNavegadorBueno,
  escritorioConChromeOEdge,
  navegadorAndroid,
  type Dispositivo,
  type Entorno,
  type NavegadorAndroid,
} from "@/lib/instalar/dispositivo";

/**
 * Lo que necesitan saber del navegador la tarjeta de dentro (`InstalarApp`) y la
 * página pública `/app`: qué móvil es, qué navegador de Android, y si Chrome ha
 * ofrecido el aviso de instalar. Antes vivía dentro de `InstalarApp`; se sacó para
 * que las dos pantallas digan exactamente lo mismo.
 *
 * Aquí, y solo aquí, se toca `window`: las reglas de qué móvil es cuál están en
 * `src/lib/instalar/dispositivo.ts`, puras y con tests.
 */

/** El evento de Chrome todavía no está en los tipos de TypeScript. */
type EventoInstalar = Event & { prompt: () => Promise<void> };

/** Lee del navegador lo que el módulo puro necesita. */
function leerEntorno(): Entorno {
  return {
    ua: window.navigator.userAgent,
    plataforma: window.navigator.platform,
    puntosTactiles: window.navigator.maxTouchPoints,
    standalone:
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true,
  };
}

function leerDispositivo(): Dispositivo {
  return detectarDispositivo(leerEntorno());
}

/**
 * En el servidor no se sabe nada de esto.
 *
 * Devuelve "mirando" —que no pinta nada— y NO "pwa": con "pwa" se colaba un
 * destello de "App instalada" en la primera pintada para todo el mundo, hasta que
 * el navegador contestaba de verdad. Lo mismo vale para cualquier otro valor: la
 * primera pintada no puede enseñar el bloque de un móvil que quizá no es el tuyo.
 */
function enElServidor(): "mirando" {
  return "mirando";
}

/** El modo de pantalla puede cambiar (instalar y abrir la PWA), así que se escucha. */
function suscribirse(avisar: () => void): () => void {
  const consulta = window.matchMedia("(display-mode: standalone)");
  consulta.addEventListener("change", avisar);
  return () => consulta.removeEventListener("change", avisar);
}

/** El navegador no cambia mientras la página está abierta: no hay nada que escuchar. */
function sinCambios(): () => void {
  return () => {};
}

function leerNavegador(): NavegadorAndroid {
  return navegadorAndroid(window.navigator.userAgent);
}

function sinNavegadorEnElServidor(): null {
  return null;
}

function leerChromeOEdge(): boolean {
  return escritorioConChromeOEdge(window.navigator.userAgent);
}

/** En el servidor no se sabe; da igual, porque ahí todavía no se pinta nada del ordenador. */
function sinChromeOEdgeEnElServidor(): boolean {
  return false;
}

/**
 * Saca al socio del navegador de la otra app (WhatsApp, Instagram, Chrome de
 * iPhone…) y lo lleva al bueno, con la MISMA página, para que pueda descargarla
 * allí. Nunca es la única salida: si no hace nada, los pasos y el botón de copiar
 * siguen en pantalla.
 */
function abrirEnNavegadorBueno(): void {
  window.location.href = enlaceNavegadorBueno(window.location.href, leerEntorno());
}

/**
 * Registra el service worker (`/sw.js`) sin lanzar nunca.
 *
 * Hace falta FUERA de `/club` (en `/app`): Chrome solo ofrece instalar si la página
 * tiene un service worker que responde sin conexión, y hasta ahora solo se
 * registraba dentro de la app. Si el navegador no lo soporta o falla, no pasa
 * nada: quedan los pasos dibujados.
 */
export function registrarServiceWorker(): void {
  try {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Sin service worker no hay aviso de Chrome, pero los pasos siguen valiendo.
    });
  } catch {
    // Ídem: nunca rompe la pantalla.
  }
}

/**
 * Lo que el servidor ya sabe por el User-Agent de la petición (solo `/app`).
 *
 * POR QUÉ: con "mirando" la página `/app` pintaba vacío y, al hidratar, el bloque del
 * móvil (~600 px de pasos) aparecía de golpe y empujaba todo lo de abajo (Lighthouse
 * móvil: CLS 0,248). Con esto la primera pintada ya trae el bloque bueno. React usa
 * también `getServerSnapshot` al hidratar en el cliente, así que no hay desajuste; luego
 * manda la comprobación real del navegador, y solo cambian los casos que el servidor no
 * puede ver (el iPad que se declara Mac, la app ya instalada).
 *
 * Sin esto (la tarjeta `InstalarApp`), todo sigue como antes: "mirando" y null.
 */
export type InstalacionInicial = {
  dispositivoInicial?: Dispositivo;
  navegadorInicial?: NavegadorAndroid | null;
};

export function useInstalacion({
  dispositivoInicial,
  navegadorInicial,
}: InstalacionInicial = {}): {
  dispositivo: Dispositivo | "mirando";
  /** Solo en Android (cada navegador tiene su menú); null en lo demás y en el servidor. */
  navegador: NavegadorAndroid | null;
  /** Solo en ordenador: true si es Chrome o Edge, los únicos que la pueden tener como app. */
  ordenadorConChromeOEdge: boolean;
  /** true cuando Chrome (o similar) ha dado el aviso y `instalar()` abrirá la instalación de verdad. */
  puedeInstalar: boolean;
  instalar: () => void;
  abrirEnNavegadorBueno: () => void;
} {
  const dispositivo = useSyncExternalStore<Dispositivo | "mirando">(
    suscribirse,
    leerDispositivo,
    dispositivoInicial ? () => dispositivoInicial : enElServidor
  );
  const navegadorLeido = useSyncExternalStore<NavegadorAndroid | null>(
    sinCambios,
    leerNavegador,
    navegadorInicial ? () => navegadorInicial : sinNavegadorEnElServidor
  );
  const chromeOEdge = useSyncExternalStore<boolean>(
    sinCambios,
    leerChromeOEdge,
    sinChromeOEdgeEnElServidor
  );
  const [evento, setEvento] = useState<EventoInstalar | null>(null);

  useEffect(() => {
    // setState DENTRO DE UN CALLBACK, que es lo que React sí quiere: esto es
    // suscribirse a un aviso del navegador, no calcular estado al montar.
    const alPoder = (e: Event) => {
      // Sin esto Chrome enseña ADEMÁS su propio aviso y salen dos cosas a la vez.
      e.preventDefault();
      setEvento(e as EventoInstalar);
    };
    // Instalada desde el botón: el evento ya no sirve, así que se retira.
    const alInstalar = () => setEvento(null);
    window.addEventListener("beforeinstallprompt", alPoder);
    window.addEventListener("appinstalled", alInstalar);
    return () => {
      window.removeEventListener("beforeinstallprompt", alPoder);
      window.removeEventListener("appinstalled", alInstalar);
    };
  }, []);

  return {
    dispositivo,
    navegador: dispositivo === "android" ? navegadorLeido : null,
    ordenadorConChromeOEdge: dispositivo === "ordenador" && chromeOEdge,
    puedeInstalar: evento !== null,
    instalar: () => {
      if (!evento) return;
      void evento.prompt().catch(() => {
        // Si Chrome ya no lo admite, no hay nada que hacer: quedan los pasos.
      });
      // El evento sirve UNA sola vez: después no haría nada.
      setEvento(null);
    },
    abrirEnNavegadorBueno,
  };
}
