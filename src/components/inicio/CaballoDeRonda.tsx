/**
 * La mini animación de "Dónde jugamos." en la portada (2026-11-30, a petición del
 * propietario): un tablero con una chincheta de mapa en e3 y un caballo saltando en L a
 * su alrededor —diez saltos por todo el trozo de tablero, sin caer nunca en la
 * chincheta—, directo de casilla a casilla (crece un poco al saltar). Es el "aquí jugamos"
 * dicho con ajedrez. El recorrido está en `globals.css`.
 *
 * POR QUÉ ASÍ, después de quitar el puente el mismo día: aquel repetía el logo y costaba
 * casi tres pantallas de scroll. Esto va en el hueco que ya dejaba libre la columna del
 * título en escritorio (no añade alto a la página) y dice algo que la página no decía.
 *
 * SIN JAVASCRIPT Y SIN DESCARGAS: es un SVG del servidor movido con CSS (`caballo-ronda`
 * y `chincheta-pulso` en `globals.css`). Solo en escritorio, como pidió el propietario
 * para cualquier animación de la portada: en el móvil la columna va apilada y el tablero
 * sí empujaría la información hacia abajo. Pidiendo reducir movimiento, se queda quieto.
 *
 * El caballo es la silueta del juego `celtic` (MIT, `public/piezas/LICENCIA.md`).
 */

const CABALLO =
  "m394 44-24 83-59-68-4 89c-91 91-38 111-172 316-9 13-25 24-29 42-15 80 88 60 106 69 71-57 100-58 137-98 42 15 108-3 147-45-26 77-136 132-169 267 39 37 0 74-47 71-52 12-34 109 19 109l452-3c63 0 72-92 30-108-40 0-58-41-26-69 4-74 3-143-12-214-2-7 2-22 10-24-6-23-30-45-40-69-5-11-18-17 19-18-11-22-61-58-76-78-6-7 25-13 19-19-35-37-85-50-109-68-8-6 23-15 14-21-33-21-102-48-145-65z";

/** e3, en coordenadas del dibujo: columna 0 = a, fila 0 = la octava. */
const CHINCHETA = { x: 4, y: 5 };

/** SOLO SE PINTA EL TROZO DE TABLERO DONDE PASA ALGO (de b a g, de la quinta a la
 *  segunda): con el tablero entero, caballo y chincheta quedaban diminutos. */
const VISTA = { x: 1, y: 3, ancho: 6, alto: 4 };

const CASILLAS = Array.from({ length: VISTA.ancho * VISTA.alto }, (_, i) => ({
  x: VISTA.x + (i % VISTA.ancho),
  y: VISTA.y + Math.floor(i / VISTA.ancho),
}));

export function CaballoDeRonda() {
  return (
    <div className="mt-12 hidden w-full max-w-[420px] overflow-hidden rounded-3xl shadow-sm lg:block">
      <svg
        viewBox={`${VISTA.x} ${VISTA.y} ${VISTA.ancho} ${VISTA.alto}`}
        className="block h-auto w-full"
        aria-hidden="true"
        focusable="false"
      >
        {CASILLAS.map(({ x, y }) => (
          <rect
            key={`${x}-${y}`}
            x={x}
            y={y}
            width={1}
            height={1}
            className={(x + y) % 2 ? "fill-acento/20" : "fill-tarjeta"}
          />
        ))}

        <g transform={`translate(${CHINCHETA.x} ${CHINCHETA.y})`}>
          <ellipse
            cx={0.5}
            cy={0.86}
            rx={0.3}
            ry={0.09}
            className="chincheta-pulso fill-none stroke-acento"
            strokeWidth={0.05}
          />
          <path
            d="M0.5 0.1a0.27 0.27 0 0 1 0.27 0.27c0 0.22-0.27 0.5-0.27 0.5s-0.27-0.28-0.27-0.5a0.27 0.27 0 0 1 0.27-0.27z"
            className="fill-acento"
          />
          <circle cx={0.5} cy={0.37} r={0.1} className="fill-tarjeta" />
        </g>

        <g className="caballo-ronda" transform="translate(2 5)">
          {/* Dos grupos porque son dos movimientos a la vez: el de fuera lleva al caballo
              de casilla en casilla; este, el "salto" (crece y aterriza). En un mismo
              elemento, una animación de `transform` pisaría a la otra. */}
          <g className="caballo-salto">
            <svg
              x={0.08}
              y={0.06}
              width={0.84}
              height={0.84}
              viewBox="0 0 933 933"
            >
              <path d={CABALLO} className="fill-tinta" />
            </svg>
          </g>
        </g>
      </svg>
    </div>
  );
}
