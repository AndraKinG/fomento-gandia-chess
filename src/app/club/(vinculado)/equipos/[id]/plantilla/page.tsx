import { notFound, redirect } from "next/navigation";
import { createServerSupabase } from "@/lib/supabase/server";
import { sesionActual } from "@/lib/auth/sesion";
import { formatearFechaMadrid } from "@/lib/fecha-madrid";
import { Cabecera } from "@/components/ui/Cabecera";
import { EstadoVacio } from "@/components/ui/EstadoVacio";
import { Boton } from "@/components/ui/Boton";
import { Contenedor } from "@/components/ui/Contenedor";
import { nombreDeFila } from "@/lib/club/nombre-socio";
import {
  equipoVisiblePorId,
  ordenDelMismoMundo,
  veEquiposDePrueba,
} from "@/lib/club/equipos-de-prueba";
import { leerEquiposDePrueba } from "@/lib/club/equipos-de-prueba-bd";

type Estado = "disponible" | "no_disponible" | "duda";
const ICONOS: Record<Estado, string> = { disponible: "✅", no_disponible: "❌", duda: "🤔" };

export default async function PlantillaPage({
  params,
}: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createServerSupabase();

  // Aquí hace falta saber qué equipos son de prueba también para quien los ve: la
  // plantilla de un equipo de verdad no lleva fichas de prueba y la del ensayo solo
  // lleva fichas de prueba (`ordenDelMismoMundo`).
  const [{ data: esCapitan }, sesion, equiposDePrueba] = await Promise.all([
    supabase.rpc("es_capitan_de", { equipo: id }),
    sesionActual(),
    leerEquiposDePrueba(supabase),
  ]);
  const admin = sesion?.esAdmin ?? false;
  if (!esCapitan && !admin) redirect("/club/equipos");
  if (!equipoVisiblePorId(id, equiposDePrueba, veEquiposDePrueba(sesion))) notFound();
  // Sin saber cuáles son (fallo al leer), como de verdad: es una pantalla de capitán.
  const equipoEsDePrueba = equiposDePrueba?.has(id) ?? false;

  const { data: equipo } = await supabase
    .from("teams").select("id, nombre, season_id").eq("id", id).maybeSingle();
  if (!equipo) redirect("/club/equipos");

  const { data: jornadas } = await supabase
    .from("matches")
    .select("id, ronda, fecha_hora, rival, es_local")
    .eq("team_id", id)
    .eq("estado", "pendiente")
    .order("ronda");
  const propiasJornadas = jornadas ?? [];

  const { data: orden } = await supabase
    .from("force_order")
    .select("numero, bis_index, player_id, players(nombre, apodo, activo, de_prueba)")
    .eq("season_id", equipo.season_id)
    .order("numero").order("bis_index");
  const propioOrden = ordenDelMismoMundo(orden ?? [], equipoEsDePrueba).filter((f) => {
    // LAS BAJAS FUERA: quien se fue del club no se puede convocar, así que en la
    // plantilla solo sería una fila con la disponibilidad vacía para siempre.
    const p = f.players as unknown as { activo: boolean | null } | null;
    return p?.activo !== false;
  }) as unknown as {
    numero: number; bis_index: number; player_id: string;
    players: { nombre: string } | null;
  }[];

  const idsJornadas = propiasJornadas.map((j) => j.id);
  const { data: disponibilidades } = idsJornadas.length > 0
    ? await supabase
        .from("availability")
        .select("match_id, player_id, estado")
        .in("match_id", idsJornadas)
    : { data: [] };

  const mapaDisp = new Map<string, Estado>();
  for (const d of disponibilidades ?? []) mapaDisp.set(`${d.match_id}:${d.player_id}`, d.estado as Estado);

  return (
    <main className="min-h-dvh bg-fondo pb-10">
      <Cabecera titulo="Plantilla" subtitulo={equipo.nombre} volverA={`/club/equipos/${id}`} medida="panel" />
      <Contenedor medida="panel" className="space-y-4">
        {propiasJornadas.length === 0 || propioOrden.length === 0 ? (
          <EstadoVacio
            titulo="Nada que mostrar todavía"
            detalle="Hacen falta jornadas pendientes y un orden de fuerza para esta temporada"
          />
        ) : (
          propiasJornadas.map((j, indice) => {
            const filas = propioOrden.map((f) => ({
              etiqueta: `${f.numero}${f.bis_index ? "bis" : ""}`,
              nombre: nombreDeFila(f.players),
              estado: mapaDisp.get(`${j.id}:${f.player_id}`),
            }));
            const contadores = { disponible: 0, no_disponible: 0, duda: 0, sinResponder: 0 };
            for (const f of filas) {
              if (f.estado) contadores[f.estado]++;
              else contadores.sinResponder++;
            }
            const fechaCorta = formatearFechaMadrid(j.fecha_hora, {
              day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit",
            });
            return (
              <details
                key={j.id}
                open={indice === 0}
                className="group overflow-hidden rounded-2xl border border-borde bg-tarjeta"
              >
                <summary className="cursor-pointer list-none p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-tinta">
                      R{j.ronda} · {j.es_local ? "vs" : "@"} {j.rival} · {fechaCorta}
                    </span>
                    <span
                      aria-hidden
                      className="shrink-0 text-tinta-suave transition-transform group-open:rotate-180"
                    >
                      ▾
                    </span>
                  </div>
                  <p className="mt-1 flex flex-wrap gap-1.5 text-xs text-tinta-suave">
                    <span className="rounded-full bg-tarjeta-suave px-2 py-0.5 ring-1 ring-borde-acento">
                      ✅ {contadores.disponible}
                    </span>
                    <span className="rounded-full bg-tarjeta-suave px-2 py-0.5 ring-1 ring-borde-acento">
                      ❌ {contadores.no_disponible}
                    </span>
                    <span className="rounded-full bg-tarjeta-suave px-2 py-0.5 ring-1 ring-borde-acento">
                      🤔 {contadores.duda}
                    </span>
                    <span className="rounded-full bg-tarjeta-suave px-2 py-0.5 ring-1 ring-borde-acento">
                      — {contadores.sinResponder}
                    </span>
                  </p>
                </summary>
                <div className="border-t border-borde px-4 pb-3 pt-2">
                  <div className="mb-3 flex gap-2">
                    <Boton
                      variante="secundario"
                      href={`/club/equipos/${id}/convocatoria/${j.id}`}
                      className="flex-1 text-sm"
                    >
                      Montar convocatoria
                    </Boton>
                    <Boton variante="secundario" href={`/club/jornadas/${j.id}`} className="flex-1 text-sm">
                      Ver jornada
                    </Boton>
                  </div>
                  <ul className="divide-y divide-borde">
                    {filas.map((f) => (
                      <li key={f.etiqueta} className="flex items-center justify-between py-1.5 text-sm">
                        <span className="text-tinta">{f.etiqueta} · {f.nombre}</span>
                        <span aria-hidden>{f.estado ? ICONOS[f.estado] : "—"}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </details>
            );
          })
        )}
      </Contenedor>
    </main>
  );
}
