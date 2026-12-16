import type { PasoEmbudo } from "@/lib/uso/panel";

/**
 * De cuántos socios hay a cuántos usan la app, en barras horizontales. El porcentaje
 * es siempre sobre los socios del club (el primer paso).
 */
export function Embudo({ pasos }: { pasos: PasoEmbudo[] }) {
  return (
    <ul className="space-y-2.5">
      {pasos.map((p) => (
        <li key={p.clave}>
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className="min-w-0 break-words text-tinta">{p.etiqueta}</span>
            <span className="shrink-0 tabular-nums text-tinta">
              <b className="font-semibold">{p.valor}</b>{" "}
              <span className="text-xs text-tinta-suave">· {p.porcentaje} %</span>
            </span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-borde/40" aria-hidden>
            <div className="h-full rounded-full bg-acento" style={{ width: `${p.porcentaje}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
