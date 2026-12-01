import type { ReactNode } from "react";
import { Escudo } from "@/components/ui/Escudo";
import type { NavegadorAndroid } from "@/lib/instalar/dispositivo";

/**
 * Los pasos para tener la app en la pantalla de inicio, DIBUJADOS.
 *
 * POR QUÉ DIBUJOS: el propietario lo dijo claro (2026-12-01): los socios "no
 * entienden qué es una PWA". Un párrafo con "toca Compartir → Añadir a pantalla de
 * inicio" no les dice QUÉ botón es Compartir. Cada paso lleva el número, un dibujo
 * pequeño del botón exacto que hay que tocar —resaltado— y una frase corta.
 *
 * Los dibujos son SVG en línea o HTML con los tokens del tema, de trazo y con
 * `currentColor` (como `ui/Iconos.tsx`): siguen el tema claro y oscuro y no caducan
 * como una captura de pantalla. Van con `aria-hidden`: la frase lleva el sentido, y
 * el dibujo solo lo repite para la vista.
 *
 * Se dice "descargar", no "instalar", salvo cuando se cita el rótulo que el socio va
 * a ver en su móvil (el menú de Chrome se llama de verdad «Instalar aplicación»).
 *
 * Sin "use client": son de pura presentación y valen tanto en la página del servidor
 * (`/app`) como dentro de la tarjeta de cliente (`InstalarApp`).
 */

type PropsIcono = { className?: string };

const COMUN = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.75,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

// ─── Iconos (el trazo, suelto, para usarlo también dentro de los dibujos) ───────

/** Compartir de iOS: el cuadrado abierto con la flecha hacia arriba. */
function TrazoCompartirIos() {
  return (
    <>
      <path d="M8.5 9.5H7A1.5 1.5 0 0 0 5.5 11v8A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5v-8A1.5 1.5 0 0 0 17 9.5h-1.5" />
      <path d="M12 3.5v11" />
      <path d="M8.5 7 12 3.5 15.5 7" />
    </>
  );
}

/** Añadir: el "+" dentro de un cuadrado, el de «Añadir a pantalla de inicio». */
function TrazoAnadir() {
  return (
    <>
      <rect x="4" y="4" width="16" height="16" rx="3.5" />
      <path d="M12 8.5v7M8.5 12h7" />
    </>
  );
}

/** Menú ⋮ (Chrome, Firefox): tres puntos en vertical. */
function TrazoMenuPuntos() {
  return (
    <>
      <circle cx="12" cy="5.5" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="12" cy="18.5" r="1.4" fill="currentColor" stroke="none" />
    </>
  );
}

/** Menú ☰ (Samsung Internet): tres rayas. */
function TrazoMenuRayas() {
  return <path d="M5 7h14M5 12h14M5 17h14" />;
}

/** Instalar de Chrome: un móvil con la flecha hacia abajo. */
function TrazoInstalarMovil() {
  return (
    <>
      <rect x="6.5" y="2.5" width="11" height="19" rx="2.5" />
      <path d="M12 7v7M9 11.5l3 3 3-3" />
    </>
  );
}

/** Instalar en el ordenador: la pantalla con la flecha hacia abajo. */
function TrazoInstalarOrdenador() {
  return (
    <>
      <rect x="3" y="4" width="18" height="12.5" rx="2" />
      <path d="M8.5 20h7M12 16.5V20" />
      <path d="M12 7v5.5M9.5 10l2.5 2.5 2.5-2.5" />
    </>
  );
}

export function IconoCompartirIos({ className }: PropsIcono) {
  return (
    <svg {...COMUN} className={className}>
      <TrazoCompartirIos />
    </svg>
  );
}

export function IconoAnadir({ className }: PropsIcono) {
  return (
    <svg {...COMUN} className={className}>
      <TrazoAnadir />
    </svg>
  );
}

export function IconoMenuPuntos({ className }: PropsIcono) {
  return (
    <svg {...COMUN} className={className}>
      <TrazoMenuPuntos />
    </svg>
  );
}

export function IconoMenuRayas({ className }: PropsIcono) {
  return (
    <svg {...COMUN} className={className}>
      <TrazoMenuRayas />
    </svg>
  );
}

function IconoInstalarMovil({ className }: PropsIcono) {
  return (
    <svg {...COMUN} className={className}>
      <TrazoInstalarMovil />
    </svg>
  );
}

// ─── Piezas de los dibujos ──────────────────────────────────────────────────────

/** Un icono de 24×24 colocado dentro de un dibujo más grande. */
function Colocado({ x, y, lado = 18, children }: { x: number; y: number; lado?: number; children: ReactNode }) {
  return (
    <svg
      x={x}
      y={y}
      width={lado}
      height={lado}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

/** El resalte: un círculo del color de acento alrededor del botón que hay que tocar. */
function Resalte({ cx, cy, r = 12 }: { cx: number; cy: number; r?: number }) {
  return (
    <circle
      cx={cx}
      cy={cy}
      r={r}
      className="text-acento-texto"
      fill="currentColor"
      fillOpacity={0.12}
      stroke="currentColor"
      strokeWidth={2}
    />
  );
}

/** Lienzo común de los dibujos de pantalla: 112×72, trazo en tinta suave. */
function Lienzo({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 112 72"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className="h-auto w-full text-tinta-suave"
    >
      {children}
    </svg>
  );
}

/** Safari en iPhone: la barra de abajo, con Compartir en el centro resaltado. */
function DibujoBarraSafari() {
  return (
    <Lienzo>
      <rect x="2" y="2" width="108" height="68" rx="10" />
      {/* Contenido de la página, apenas sugerido. */}
      <path d="M14 13h50M14 20h70" className="text-borde" />
      {/* Barra de direcciones, abajo como en el Safari de hoy. */}
      <rect x="12" y="29" width="88" height="12" rx="6" />
      <path d="M42 35h28" />
      {/* Atrás y adelante. */}
      <path d="M19 52l-4 4 4 4" />
      <path d="M33 52l4 4-4 4" className="text-borde" />
      {/* Compartir, el que hay que tocar. */}
      <Resalte cx={56} cy={56} r={11} />
      <g className="text-acento-texto">
        <Colocado x={47} y={47}>
          <TrazoCompartirIos />
        </Colocado>
      </g>
      {/* Marcadores y pestañas. */}
      <path d="M74 52.5c2-1 4-1 6 0v7c-2-1-4-1-6 0v-7ZM80 52.5c2-1 4-1 6 0v7c-2-1-4-1-6 0" />
      <rect x="93" y="52" width="7" height="7" rx="1.5" />
      <path d="M96 50h5.5a1.5 1.5 0 0 1 1.5 1.5V57" />
    </Lienzo>
  );
}

/** Chrome en Android: la barra de arriba, con el menú ⋮ de la derecha resaltado. */
function DibujoBarraChrome() {
  return (
    <Lienzo>
      <rect x="2" y="2" width="108" height="68" rx="10" />
      {/* Barra de direcciones arriba, la pestaña y el menú. */}
      <rect x="9" y="11" width="68" height="13" rx="6.5" />
      <path d="M20 17.5h30" />
      <rect x="83" y="13" width="9" height="9" rx="2" />
      <Resalte cx={101} cy={17.5} r={8.5} />
      <g className="text-acento-texto">
        <Colocado x={93} y={9.5} lado={16}>
          <TrazoMenuPuntos />
        </Colocado>
      </g>
      {/* Contenido de la página, apenas sugerido. */}
      <path d="M12 38h60M12 47h80M12 56h46" className="text-borde" />
    </Lienzo>
  );
}

/** Samsung Internet: la barra de abajo, con el menú ☰ de la derecha resaltado. */
function DibujoBarraSamsung() {
  return (
    <Lienzo>
      <rect x="2" y="2" width="108" height="68" rx="10" />
      <rect x="9" y="9" width="94" height="12" rx="6" />
      <path d="M20 15h40" />
      <path d="M12 31h60M12 39h76" className="text-borde" />
      {/* Atrás, adelante, inicio, marcadores, pestañas… y el menú. */}
      <path d="M15 52l-4 4 4 4" />
      <path d="M27 52l4 4-4 4" className="text-borde" />
      <path d="M42 60v-5l4-3.5 4 3.5v5" />
      <path d="M59 52.5v8l3-2 3 2v-8Z" />
      <rect x="72" y="52" width="8" height="8" rx="1.5" />
      <Resalte cx={97} cy={56} r={10} />
      <g className="text-acento-texto">
        <Colocado x={89} y={48} lado={16}>
          <TrazoMenuRayas />
        </Colocado>
      </g>
    </Lienzo>
  );
}

/** El menú ⋮ solo, sin barra: para navegadores que lo ponen arriba o abajo según el ajuste. */
function DibujoMenuSuelto() {
  return (
    <Lienzo>
      <rect x="2" y="2" width="108" height="68" rx="10" />
      <path d="M14 14h40M14 22h56" className="text-borde" />
      <Resalte cx={56} cy={45} r={15} />
      <g className="text-acento-texto">
        <Colocado x={44} y={33} lado={24}>
          <TrazoMenuPuntos />
        </Colocado>
      </g>
    </Lienzo>
  );
}

/** Chrome o Edge en el ordenador: la barra de direcciones con el icono de instalar. */
function DibujoBarraOrdenador() {
  return (
    <Lienzo>
      <rect x="2" y="6" width="108" height="60" rx="6" />
      {/* Pestaña y barra de direcciones. */}
      <path d="M10 20v-6a3 3 0 0 1 3-3h24a3 3 0 0 1 3 3v6" />
      <path d="M2 20h108" />
      <rect x="8" y="25" width="78" height="12" rx="6" />
      <path d="M15 31h34" />
      <Resalte cx={78} cy={31} r={8} />
      <g className="text-acento-texto">
        <Colocado x={71} y={24} lado={14}>
          <TrazoInstalarOrdenador />
        </Colocado>
      </g>
      <Colocado x={93} y={24} lado={14}>
        <TrazoMenuPuntos />
      </Colocado>
      <path d="M12 48h60M12 56h44" className="text-borde" />
    </Lienzo>
  );
}

/** Una fila de menú (o de la hoja de Compartir) con su rótulo y su icono, resaltada. */
function DibujoFilaMenu({ rotulo, icono }: { rotulo: string; icono: ReactNode }) {
  return (
    <div
      aria-hidden
      className="space-y-1 rounded-lg border border-borde bg-tarjeta p-1.5 text-[11px] leading-tight text-tinta shadow-sm"
    >
      {/* Las demás opciones del menú, solo insinuadas: así se ve que es UNA fila de la lista. */}
      <div className="flex items-center justify-between gap-2 px-1.5 py-1">
        <span className="h-1.5 w-12 rounded-full bg-borde" />
        <span className="size-3 rounded-sm bg-borde" />
      </div>
      <div className="flex items-center justify-between gap-2 rounded-md bg-tarjeta-suave px-1.5 py-1.5 font-semibold ring-2 ring-acento-texto">
        <span>{rotulo}</span>
        <span className="shrink-0 text-acento-texto">{icono}</span>
      </div>
      <div className="flex items-center justify-between gap-2 px-1.5 py-1">
        <span className="h-1.5 w-16 rounded-full bg-borde" />
        <span className="size-3 rounded-sm bg-borde" />
      </div>
    </div>
  );
}

/** La ventanita de Chrome en el ordenador: "¿Instalar app?" con su botón resaltado. */
function DibujoConfirmarOrdenador() {
  return (
    <div
      aria-hidden
      className="space-y-1.5 rounded-lg border border-borde bg-tarjeta p-2 text-[11px] leading-tight text-tinta shadow-sm"
    >
      <p className="font-semibold">¿Instalar app?</p>
      <div className="flex items-center gap-1.5">
        <Escudo version="marca" lado={16} className="rounded-full" />
        <span className="text-tinta-suave">Fomento</span>
      </div>
      <div className="flex justify-end gap-1.5">
        <span className="rounded-md px-1.5 py-0.5 text-tinta-suave">Cancelar</span>
        <span className="rounded-md bg-acento-fuerte px-1.5 py-0.5 font-semibold text-sobre-acento ring-2 ring-acento-texto ring-offset-1 ring-offset-tarjeta">
          Instalar
        </span>
      </div>
    </div>
  );
}

/** La pantalla de inicio con el icono del club ya puesto, resaltado. */
function DibujoIconoEnInicio() {
  return (
    <div
      aria-hidden
      className="grid grid-cols-3 place-items-center gap-1.5 rounded-lg border border-borde bg-tarjeta-suave p-2"
    >
      <span className="size-7 rounded-lg bg-borde" />
      <span className="flex flex-col items-center gap-0.5">
        <Escudo version="marca" lado={28} className="rounded-full ring-2 ring-acento-texto ring-offset-2 ring-offset-tarjeta-suave" />
        <span className="text-[9px] leading-none text-tinta">Fomento</span>
      </span>
      <span className="size-7 rounded-lg bg-borde" />
    </div>
  );
}

// ─── La lista de pasos ──────────────────────────────────────────────────────────

type Paso = { dibujo: ReactNode; frase: ReactNode };

/**
 * Una `ol` de verdad: el lector de pantalla anuncia "1 de 3" y lee la frase; los
 * dibujos van ocultos. En el móvil, uno debajo de otro; desde `sm`, en fila. En
 * cada paso, el número a la izquierda y, a su lado, el dibujo encima de la frase:
 * así el dibujo tiene ancho para que se lea el rótulo del menú a 375 px.
 *
 * `role="list"` porque Safari deja de anunciar como lista una `ol` sin viñetas.
 */
function ListaDePasos({ pasos }: { pasos: Paso[] }) {
  return (
    <ol role="list" className="grid gap-2.5 sm:grid-cols-3">
      {pasos.map((paso, i) => (
        <li key={i} className="flex gap-3 rounded-xl border border-borde bg-tarjeta p-3">
          <span
            aria-hidden
            className="grid size-6 shrink-0 place-items-center rounded-full bg-acento-fuerte text-xs font-bold text-sobre-acento"
          >
            {i + 1}
          </span>
          <div className="min-w-0 flex-1 space-y-2">
            <div className="w-36 max-w-full">{paso.dibujo}</div>
            <p className="text-sm text-tinta">{paso.frase}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

const PASO_ABRIR_DESDE_ICONO: Paso = {
  dibujo: <DibujoIconoEnInicio />,
  frase: <>Ya está: ábrela desde su icono, como cualquier app.</>,
};

// ─── Los pasos de cada sistema ──────────────────────────────────────────────────

/**
 * iPhone y iPad con Safari. Es la ÚNICA vía que permite Apple: no hay botón posible.
 *
 * En iOS 26 Safari esconde Compartir dentro del botón «···» de la barra; de ahí el
 * "si no lo ves" del primer paso. En iPad, Compartir está ARRIBA a la derecha, no abajo
 * (y el iPad llega aquí también): por eso la frase dice los dos sitios.
 *
 * En la hoja de Compartir, «Añadir a pantalla de inicio» suele quedar por debajo de lo
 * que se ve: de ahí el "(baja en la lista)".
 */
export function PasosIphone() {
  return (
    <ListaDePasos
      pasos={[
        {
          dibujo: <DibujoBarraSafari />,
          frase: (
            <>
              Toca <b className="font-semibold">Compartir</b> en Safari (abajo en iPhone,
              arriba en iPad). Si no lo ves, toca antes «···».
            </>
          ),
        },
        {
          dibujo: (
            <DibujoFilaMenu
              rotulo="Añadir a pantalla de inicio"
              icono={<IconoAnadir className="size-4" />}
            />
          ),
          frase: (
            <>
              Elige <b className="font-semibold">«Añadir a pantalla de inicio»</b> (baja en
              la lista) y luego «Añadir».
            </>
          ),
        },
        PASO_ABRIR_DESDE_ICONO,
      ]}
    />
  );
}

/** Android: cada navegador tiene su propio menú para esto. */
export function PasosAndroid({ navegador }: { navegador: NavegadorAndroid }) {
  if (navegador === "samsung") {
    return (
      <ListaDePasos
        pasos={[
          {
            dibujo: <DibujoBarraSamsung />,
            frase: (
              <>
                Toca el menú <b className="font-semibold">☰</b>, abajo a la derecha.
              </>
            ),
          },
          {
            dibujo: (
              <DibujoFilaMenu rotulo="Añadir página a" icono={<IconoAnadir className="size-4" />} />
            ),
            frase: (
              <>
                Elige <b className="font-semibold">«Añadir página a»</b>.
              </>
            ),
          },
          {
            dibujo: (
              <DibujoFilaMenu
                rotulo="Pantalla de inicio"
                icono={<IconoInstalarMovil className="size-4" />}
              />
            ),
            frase: (
              <>
                Elige <b className="font-semibold">«Pantalla de inicio»</b> y ábrela desde
                su icono.
              </>
            ),
          },
        ]}
      />
    );
  }

  if (navegador === "firefox") {
    return (
      <ListaDePasos
        pasos={[
          {
            dibujo: <DibujoMenuSuelto />,
            frase: (
              <>
                Toca el menú <b className="font-semibold">⋮</b> de Firefox.
              </>
            ),
          },
          {
            dibujo: (
              <DibujoFilaMenu rotulo="Instalar" icono={<IconoInstalarMovil className="size-4" />} />
            ),
            frase: (
              <>
                Elige <b className="font-semibold">«Instalar»</b> (o «Añadir a la pantalla
                de inicio»).
              </>
            ),
          },
          PASO_ABRIR_DESDE_ICONO,
        ]}
      />
    );
  }

  // Chrome, y por defecto cualquier otro navegador de Android: casi todos copian su menú.
  const esChrome = navegador === "chrome";
  return (
    <ListaDePasos
      pasos={[
        {
          dibujo: esChrome ? <DibujoBarraChrome /> : <DibujoMenuSuelto />,
          frase: esChrome ? (
            <>
              Toca el menú <b className="font-semibold">⋮</b>, arriba a la derecha.
            </>
          ) : (
            <>
              Abre el menú del navegador (<b className="font-semibold">⋮</b> o{" "}
              <b className="font-semibold">☰</b>).
            </>
          ),
        },
        {
          dibujo: (
            <DibujoFilaMenu
              rotulo="Instalar aplicación"
              icono={<IconoInstalarMovil className="size-4" />}
            />
          ),
          frase: (
            <>
              Elige <b className="font-semibold">«Instalar aplicación»</b> o «Añadir a
              pantalla de inicio».
            </>
          ),
        },
        PASO_ABRIR_DESDE_ICONO,
      ]}
    />
  );
}

/** Ordenador con Chrome o Edge (los dos usan el mismo icono en la barra). */
export function PasosOrdenador() {
  return (
    <ListaDePasos
      pasos={[
        {
          dibujo: <DibujoBarraOrdenador />,
          frase: (
            <>
              {/* El icono se NOMBRA en la frase: el dibujo es `aria-hidden`, y "este
                  icono" no le decía nada a un lector de pantalla. */}
              Toca el icono de una pantalla con una flecha hacia abajo, a la derecha de la
              barra de direcciones. Si no está, busca «Instalar» en el menú{" "}
              <b className="font-semibold">⋮</b>.
            </>
          ),
        },
        {
          dibujo: <DibujoConfirmarOrdenador />,
          frase: (
            <>
              Confirma con <b className="font-semibold">«Instalar»</b>.
            </>
          ),
        },
        {
          dibujo: <DibujoIconoEnInicio />,
          frase: <>Se abre en su propia ventana, y luego desde su icono.</>,
        },
      ]}
    />
  );
}

/**
 * La lista de TODOS los navegadores, plegada. Es la petición de fondo del
 * propietario (2026-08-12): que nadie se quede sin saber cómo hacerlo, tenga el
 * móvil que tenga — aunque la detección se equivoque o mire otro quien lo enseña.
 */
export function TodosLosNavegadores() {
  return (
    <details className="group">
      <summary className="cursor-pointer list-none text-sm text-acento-texto underline underline-offset-2">
        Cómo se hace en cada navegador
      </summary>
      <ul className="mt-2 space-y-1.5 text-sm text-tinta-suave">
        <li>
          <b className="font-semibold text-tinta">iPhone o iPad (Safari)</b>: toca
          Compartir (el cuadrado con la flecha, abajo en iPhone y arriba en iPad; si no lo
          ves, toca antes «···») → «Añadir a pantalla de inicio» (baja en la lista). Es la
          única forma que permite Apple.
        </li>
        <li>
          <b className="font-semibold text-tinta">Android con Chrome</b>: menú ⋮ (arriba a
          la derecha) → «Instalar aplicación», o «Añadir a pantalla de inicio».
        </li>
        <li>
          <b className="font-semibold text-tinta">Android con Samsung Internet</b>: menú ☰
          → «Añadir página a» → «Pantalla de inicio».
        </li>
        <li>
          <b className="font-semibold text-tinta">Android con Firefox</b>: menú ⋮ →
          «Instalar», o «Añadir a la pantalla de inicio».
        </li>
        <li>
          <b className="font-semibold text-tinta">Ordenador (Chrome o Edge)</b>: el icono de
          la pantalla con una flecha hacia abajo, en la barra de direcciones, o menú ⋮ →
          «Instalar aplicación».
        </li>
        <li>
          <b className="font-semibold text-tinta">Desde WhatsApp o Instagram</b>: no se
          puede. Copia el enlace y ábrelo en Chrome o Safari.
        </li>
      </ul>
      <p className="mt-2 text-sm text-tinta-suave">
        Si ya la tienes, ábrela desde su icono: el navegador no vuelve a ofrecértela.
      </p>
    </details>
  );
}
