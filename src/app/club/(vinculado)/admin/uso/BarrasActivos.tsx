import { alturasBarras } from "@/lib/uso/panel";

export type BarraActivos = { etiqueta: string; corta: string; activos: number };

const ANCHO = 300;
const ALTO_BARRAS = 90;
const HUECO = 2;
const RADIO = 4;

/**
 * Socios activos por periodo, de más viejo a más nuevo (izquierda → derecha). Una
 * serie, un tono: el periodo en curso en `acento-fuerte`, el resto más suave. Sin
 * leyenda ni ejes: una línea de base, pocas etiquetas cortas y la cifra exacta en el
 * `<title>` de cada barra (y, completa, en la tabla plegada de abajo).
 */
export function BarrasActivos({ barras }: { barras: BarraActivos[] }) {
  const n = barras.length;
  if (n === 0) return null;
  const ancho = (ANCHO - HUECO * (n - 1)) / n;
  const alturas = alturasBarras(
    barras.map((b) => b.activos),
    ALTO_BARRAS
  );
  const resumen = `Socios activos: ${barras.map((b) => `${b.etiqueta} ${b.activos}`).join(", ")}.`;
  return (
    <svg
      viewBox={`0 0 ${ANCHO} ${ALTO_BARRAS + 18}`}
      className="w-full max-w-2xl overflow-visible"
      role="img"
      aria-label={resumen}
    >
      {barras.map((b, i) => {
        const x = i * (ancho + HUECO);
        const h = alturas[i];
        const y = ALTO_BARRAS - h;
        const r = Math.min(RADIO, h, ancho / 2);
        // Punta redondeada arriba y base recta, anclada a la línea de base.
        const d =
          `M${x},${ALTO_BARRAS} V${y + r} Q${x},${y} ${x + r},${y} ` +
          `H${x + ancho - r} Q${x + ancho},${y} ${x + ancho},${y + r} V${ALTO_BARRAS} Z`;
        const enCurso = i === n - 1;
        const etiquetada = (n - 1 - i) % 3 === 0;
        return (
          <g key={i}>
            <path d={d} className={enCurso ? "fill-acento-fuerte" : "fill-acento/40"}>
              <title>{`${b.etiqueta}: ${b.activos} socios activos`}</title>
            </path>
            {etiquetada && (
              <text
                x={x + ancho / 2}
                y={ALTO_BARRAS + 13}
                textAnchor="middle"
                fontSize="10"
                className="fill-tinta-suave"
              >
                {b.corta}
              </text>
            )}
          </g>
        );
      })}
      <line x1="0" x2={ANCHO} y1={ALTO_BARRAS} y2={ALTO_BARRAS} className="stroke-borde" strokeWidth="1" />
    </svg>
  );
}
