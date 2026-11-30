"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

/**
 * Decide si se enseña el puente, y cómo. EN MÓVIL NO SE DESCARGA NADA: ni el componente
 * ni las piezas, porque el `import()` de abajo solo se hace si la pantalla es de
 * escritorio (decisión del propietario: en el móvil tardaría en cargar, y ahí el logo ya
 * está en la cabecera).
 *
 * - Escritorio: animado al bajar.
 * - Escritorio pidiendo reducir movimiento: el puente terminado, quieto.
 * - Pantalla estrecha: nada.
 *
 * Como solo existe en el navegador, aparece un instante después de cargar. EL HUECO NO
 * LO PONE ESTO, lo pone la portada con CSS en el HTML del servidor: si lo pusiera esto,
 * al aparecer metería casi tres pantallas de alto por encima de lo que se esté leyendo,
 * y quien recarga a mitad de página o vuelve atrás se vería arrastrado al puente (pasó
 * al probarlo).
 *
 * El ahorro de datos ya no cuenta: el puente es SVG dentro del propio código, sin
 * descargar ninguna imagen.
 */
const Puente = dynamic(() => import("./Puente"), { ssr: false });

type Modo = "animado" | "quieto" | null;

export function PuenteEscritorio() {
  const [modo, setModo] = useState<Modo>(null);

  useEffect(() => {
    const ancho = window.matchMedia("(min-width: 1024px)");
    const quieto = window.matchMedia("(prefers-reduced-motion: reduce)");
    const decidir = () => setModo(!ancho.matches ? null : quieto.matches ? "quieto" : "animado");
    decidir();
    ancho.addEventListener("change", decidir);
    quieto.addEventListener("change", decidir);
    return () => {
      ancho.removeEventListener("change", decidir);
      quieto.removeEventListener("change", decidir);
    };
  }, []);

  if (!modo) return null;
  return <Puente animado={modo === "animado"} />;
}
