import { tendencia } from "@/lib/uso/panel";

/**
 * Cuánto ha subido o bajado una cifra respecto al tramo anterior del mismo largo.
 *
 * SIEMPRE SÍMBOLO Y TEXTO, nunca solo color: quien no distingue el verde del rojo (o
 * tiene el móvil en modo ahorro) tiene que poder leerlo igual. El "nuevo" se pinta como
 * una subida porque lo es: antes no había nada.
 */
export function Tendencia({ actual, anterior }: { actual: number; anterior: number }) {
  const t = tendencia(actual, anterior);
  const simbolo =
    t.direccion === "baja" ? "▼" : t.direccion === "igual" ? "" : "▲";
  const color =
    t.direccion === "baja"
      ? "text-red-600 dark:text-red-400"
      : t.direccion === "igual"
        ? "text-tinta-suave"
        : "text-green-700 dark:text-green-400";
  const texto = t.direccion === "nuevo" ? `${t.texto} nuevo` : t.texto;
  return (
    <span
      className={`whitespace-nowrap text-xs font-semibold tabular-nums ${color}`}
      title={`Periodo anterior: ${anterior}`}
    >
      {simbolo && <span aria-hidden>{simbolo} </span>}
      {texto}
    </span>
  );
}
