import { Tendencia } from "./Tendencia";

export type FilaZona = { etiqueta: string; actual: number; anterior: number; error?: boolean };
export type GrupoZonas = { titulo: string; filas: FilaZona[] };

/**
 * Qué zonas de la app se usan, en barras horizontales agrupadas por área. La longitud
 * es relativa al mayor del grupo (las áreas no se miden con la misma vara). Una zona
 * sin nada en los dos tramos se pinta igual, con "—".
 */
export function BarrasZonas({ grupos }: { grupos: GrupoZonas[] }) {
  return (
    <div className="space-y-4">
      {grupos.map((g) => {
        const max = Math.max(0, ...g.filas.map((f) => f.actual));
        return (
          <div key={g.titulo}>
            <p className="text-xs font-semibold uppercase tracking-wide text-tinta-suave">
              {g.titulo}
            </p>
            <ul className="mt-1.5 space-y-2">
              {g.filas.map((f) => {
                const vacia = f.error || (f.actual === 0 && f.anterior === 0);
                return (
                  <li key={f.etiqueta}>
                    <div className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="min-w-0 break-words text-tinta">{f.etiqueta}</span>
                      <span className="flex shrink-0 items-baseline gap-2 tabular-nums">
                        <b className="font-semibold text-tinta">
                          {vacia ? (
                            <span
                              className="text-tinta-suave"
                              title={f.error ? "no se pudo contar" : undefined}
                            >
                              —
                            </span>
                          ) : (
                            f.actual
                          )}
                        </b>
                        {!vacia && <Tendencia actual={f.actual} anterior={f.anterior} />}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-borde/40" aria-hidden>
                      <div
                        className="h-full rounded-full bg-acento"
                        style={{ width: `${max > 0 ? Math.round((f.actual / max) * 100) : 0}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
