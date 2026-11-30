"use client";

import { useLayoutEffect, useRef } from "react";
import { ESCENA, fotograma, type Fotograma } from "@/lib/inicio/puente";
import { LIENZO, SILUETAS, type Silueta } from "@/lib/inicio/siluetas";

/**
 * El puente del club construyéndose al bajar por la página. La lógica de dónde va cada
 * pieza está en `src/lib/inicio/puente.ts`; aquí solo se pinta.
 *
 * DOS TONOS, COMO UNA ILUSTRACIÓN: la estructura (torre, tablero, cables) en el color de
 * la tinta, las piezas del fondo y los peones en un azul pálido que da profundidad, y un
 * solo caballo en azul fuerte, como el caballo de color del logo. Todo con tokens, así
 * que el tema oscuro sale solo.
 *
 * SIN RE-RENDER EN CADA FOTOGRAMA: al hacer scroll se cambian a mano los atributos de
 * unas 25 piezas (`transform` y `opacity`, lo único que el navegador mueve sin recalcular
 * la página), en un `requestAnimationFrame` y solo si el recorrido ha cambiado. Pasar
 * por el estado de React rehacería el árbol entero sesenta veces por segundo.
 *
 * Solo se monta en escritorio (ver `PuenteEscritorio`); con `animado` a false pinta el
 * puente terminado, quieto. PINTA SOLO EL DIBUJO: la caja alta y el `sticky` los pone la
 * portada en el HTML del servidor, para que el hueco exista antes de que llegue esto (ver
 * el comentario en `src/app/page.tsx`).
 */

const { ancla, tablero, torre } = ESCENA;

/** Lo que hay que escribir en cada pieza para un fotograma. Lo usan el primer pintado y
 *  el scroll, para que no puedan discrepar. */
function atributos(f: Fotograma) {
  const subir = (y: number) => `translate(0 ${y.toFixed(2)})`;
  // Escalar alrededor de un punto: llevarlo al origen, escalar y devolverlo.
  const desde = (x: number, y: number, sx: number, sy: number) =>
    `translate(${x} ${y}) scale(${sx.toFixed(4)} ${sy.toFixed(4)}) translate(${-x} ${-y})`;
  return {
    rey: { transform: subir(f.rey.y), opacity: f.rey.opacidad },
    // El tablero sale de la torre hacia los dos lados.
    tablero: { transform: desde(ancla.x, 0, f.tablero, 1), opacity: f.tablero > 0 ? 1 : 0 },
    // Cada cable crece desde la corona del rey hasta el tablero.
    cables: f.cables.map((c) => ({
      transform: desde(ancla.x, ancla.y, c, c),
      opacity: c > 0 ? 1 : 0,
    })),
    fondo: f.fondo.map((p) => ({ transform: subir(p.y), opacity: p.opacidad })),
    peones: f.peones.map((p) => ({ transform: subir(p.y), opacity: p.opacidad })),
    nombre: { opacity: f.nombre },
  };
}

/** Una pieza como silueta plana. `estirada` deja que se deforme para llenar su caja: es
 *  lo que convierte al rey en la torre alta del puente. */
function Pieza({
  pieza,
  x,
  y,
  ancho,
  alto,
  className,
  estirada = false,
}: {
  pieza: Silueta;
  x: number;
  y: number;
  ancho: number;
  alto: number;
  className: string;
  estirada?: boolean;
}) {
  return (
    <svg
      x={x}
      y={y}
      width={ancho}
      height={alto}
      viewBox={`0 0 ${LIENZO} ${LIENZO}`}
      preserveAspectRatio={estirada ? "none" : "xMidYMid meet"}
    >
      <path d={SILUETAS[pieza]} className={className} />
    </svg>
  );
}

/** El caballo del fondo va en azul fuerte; el resto, en pálido. */
const colorDeFondo = (pieza: Silueta) => (pieza === "caballo" ? "fill-acento" : "fill-acento/25");

export default function Puente({ animado }: { animado: boolean }) {
  const dibujoRef = useRef<SVGSVGElement>(null);
  const rey = useRef<SVGGElement>(null);
  const deck = useRef<SVGGElement>(null);
  const cables = useRef<(SVGGElement | null)[]>([]);
  const fondo = useRef<(SVGGElement | null)[]>([]);
  const peones = useRef<(SVGGElement | null)[]>([]);
  const nombre = useRef<SVGGElement>(null);

  // El primer pintado: empezado si se anima (el efecto lo pone en su punto antes de que
  // se vea), terminado si no.
  const inicial = atributos(fotograma(animado ? 0 : 1));

  useLayoutEffect(() => {
    if (!animado) return;
    const poner = (
      el: SVGGElement | null | undefined,
      a: { transform?: string; opacity: number }
    ) => {
      if (!el) return;
      if (a.transform) el.setAttribute("transform", a.transform);
      el.setAttribute("opacity", String(a.opacity));
    };

    let pedido = 0;
    let ultimo = -1;
    const pintar = () => {
      pedido = 0;
      // La caja alta es la `section` que la portada pone alrededor.
      const el = dibujoRef.current?.closest("section");
      if (!el) return;
      // CUÁNDO EMPIEZA: cuando la caja ya ha subido un 40 % de la pantalla, o sea cuando el
      // dibujo asoma. Empezar en el momento en que se queda pegado arriba dejaba una
      // pantalla entera en blanco antes de que pasara nada. Acaba cuando la caja se
      // despega, con el puente terminado delante.
      const r = el.getBoundingClientRect();
      const arranque = window.innerHeight * 0.6;
      const recorrido = r.height - window.innerHeight + arranque;
      const p = recorrido > 0 ? Math.min(1, Math.max(0, (arranque - r.top) / recorrido)) : 1;
      if (p === ultimo) return;
      ultimo = p;
      const a = atributos(fotograma(p));
      poner(rey.current, a.rey);
      poner(deck.current, a.tablero);
      a.cables.forEach((c, i) => poner(cables.current[i], c));
      a.fondo.forEach((c, i) => poner(fondo.current[i], c));
      a.peones.forEach((c, i) => poner(peones.current[i], c));
      poner(nombre.current, a.nombre);
    };
    const alMover = () => {
      if (!pedido) pedido = requestAnimationFrame(pintar);
    };

    pintar();
    window.addEventListener("scroll", alMover, { passive: true });
    window.addEventListener("resize", alMover);
    return () => {
      cancelAnimationFrame(pedido);
      window.removeEventListener("scroll", alMover);
      window.removeEventListener("resize", alMover);
    };
  }, [animado]);

  // Los dos tramos del nombre van paralelos a un cable, un poco por encima, como en el
  // logo: "Club de Ajedrez" subiendo hacia la torre y "Fomento Gandia" bajando por el
  // vano largo.
  const dibujo = (
    <svg
      ref={dibujoRef}
      viewBox={`0 0 ${ESCENA.ancho} ${ESCENA.alto}`}
      className="h-full w-full"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <path id="puente-nombre-izq" d="M 88 358 L 286 187" />
        <path id="puente-nombre-der" d="M 425 183 L 891 325" />
      </defs>

      {ESCENA.fondo.map((p, i) => (
        <g
          key={`f${i}`}
          ref={(el) => void (fondo.current[i] = el)}
          {...inicial.fondo[i]}
        >
          <Pieza {...p} ancho={p.lado} alto={p.lado} className={colorDeFondo(p.pieza)} />
        </g>
      ))}

      <g ref={deck} {...inicial.tablero}>
        <rect
          x={tablero.desde}
          y={tablero.y - tablero.grosor / 2}
          width={tablero.hasta - tablero.desde}
          height={tablero.grosor}
          rx={tablero.grosor / 2}
          className="fill-tinta"
        />
      </g>

      {ESCENA.cables.map((c, i) => (
        <g
          key={`c${i}`}
          ref={(el) => void (cables.current[i] = el)}
          {...inicial.cables[i]}
        >
          <line
            x1={ancla.x}
            y1={ancla.y}
            x2={c.x}
            y2={tablero.y}
            className="stroke-tinta"
            strokeWidth={1.5}
            vectorEffect="non-scaling-stroke"
          />
        </g>
      ))}

      <g ref={rey} {...inicial.rey}>
        <Pieza {...torre} className="fill-tinta" estirada />
      </g>

      {ESCENA.peones.map((p, i) => (
        <g
          key={`p${i}`}
          ref={(el) => void (peones.current[i] = el)}
          {...inicial.peones[i]}
        >
          <Pieza {...p} ancho={p.lado} alto={p.lado} className="fill-acento/35" />
        </g>
      ))}

      {/* El borde del color de fondo debajo de las letras las separa de lo que tienen
          detrás, que es justo donde caen en el logo. */}
      <g ref={nombre} {...inicial.nombre} className="fill-acento-texto font-bold">
        <text fontSize={27} className="stroke-fondo [paint-order:stroke]" strokeWidth={8}>
          <textPath href="#puente-nombre-izq" startOffset="50%" textAnchor="middle">
            Club de Ajedrez
          </textPath>
        </text>
        <text fontSize={27} className="stroke-fondo [paint-order:stroke]" strokeWidth={8}>
          <textPath href="#puente-nombre-der" startOffset="50%" textAnchor="middle">
            Fomento Gandia
          </textPath>
        </text>
      </g>
    </svg>
  );

  return dibujo;
}
