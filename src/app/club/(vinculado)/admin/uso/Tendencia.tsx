import { tendencia } from "@/lib/uso/panel";

/**
 * Cuánto ha subido o bajado una cifra respecto al tramo anterior del mismo largo.
 *
 * SIEMPRE SÍMBOLO Y TEXTO, nunca solo color: quien no distingue el verde del rojo (o
 * tiene el móvil en modo ahorro) tiene que poder leerlo igual. El "nuevo" se pinta como
 * una subida porque lo es: antes no había nada.
 */
export function Tendencia({
  actual,
  anterior,
  formato,
}: {
  actual: number;
  anterior: number;
  /** Cómo escribir la DIFERENCIA (positiva) cuando la unidad no es un entero llano,
   *  p. ej. décimas o minutos. Se compara en enteros y solo se formatea al final. */
  formato?: (n: number) => string;
}) {
  const t = tendencia(actual, anterior);
  const simbolo =
    t.direccion === "baja" ? "▼" : t.direccion === "igual" ? "" : "▲";
  const color =
    t.direccion === "baja"
      ? "text-peligro-texto"
      : t.direccion === "igual"
        ? "text-tinta-suave"
        : // No hay token de "éxito" en globals.css: el verde se queda con su par oscuro.
          "text-green-700 dark:text-green-400";
  const base =
    formato && t.direccion !== "igual"
      ? `${t.diferencia > 0 ? "+" : "−"}${formato(Math.abs(t.diferencia))}`
      : t.texto;
  const texto = t.direccion === "nuevo" ? `${base} nuevo` : base;
  return (
    <span
      className={`whitespace-nowrap text-xs font-semibold tabular-nums ${color}`}
      title={`Periodo anterior: ${formato ? formato(anterior) : anterior}`}
    >
      {simbolo && <span aria-hidden>{simbolo} </span>}
      {texto}
    </span>
  );
}
