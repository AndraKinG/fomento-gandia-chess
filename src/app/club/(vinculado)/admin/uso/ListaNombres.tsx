/**
 * Una lista de nombres plegable. Abierta si es corta (≤ 8): ahí leerla ya no cuesta
 * nada, y plegada una lista larga no empuja el resto del panel fuera de la pantalla.
 */
export function ListaNombres({
  titulo,
  items,
  vacio,
}: {
  titulo: string;
  items: { clave: string; nombre: string; detalle?: string }[];
  vacio: string;
}) {
  return (
    <details open={items.length > 0 && items.length <= 8} className="group">
      <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wide text-tinta-suave">
        {titulo} ({items.length})
      </summary>
      {items.length === 0 ? (
        <p className="mt-1 text-sm text-tinta-suave">{vacio}</p>
      ) : (
        <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-sm text-tinta">
          {items.map((i) => (
            <li key={i.clave} className="min-w-0 break-words">
              {i.nombre}
              {i.detalle && <span className="text-xs text-tinta-suave"> · {i.detalle}</span>}
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
