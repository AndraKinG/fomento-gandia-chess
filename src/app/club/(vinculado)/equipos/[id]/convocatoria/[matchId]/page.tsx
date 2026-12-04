import { redirect } from "next/navigation";
import { createServerSupabase } from "@/lib/supabase/server";
import { sesionActual } from "@/lib/auth/sesion";
import { esCapitanDeMatch } from "@/lib/auth/es-capitan";
import {
  cargarContextoValidacion,
  ErrorDeContexto,
  type ContextoValidacion,
} from "@/lib/convocatorias/contexto-bd";
import { SIN_ORDEN_DE_FUERZA } from "@/lib/convocatorias/orden";
import { EstadoVacio } from "@/components/ui/EstadoVacio";
import { formatearFechaMadrid } from "@/lib/fecha-madrid";
import { Cabecera } from "@/components/ui/Cabecera";
import type { TableroPropuesto } from "@/lib/validador";
import { EditorConvocatoria } from "./EditorConvocatoria";
import { Contenedor } from "@/components/ui/Contenedor";

type Estado = "disponible" | "no_disponible" | "duda";

/**
 * Server page (Task 6): guard (capitán del equipo de la jornada o admin),
 * carga de contexto/orden/config (Task 4) más el borrador o publicación
 * existente y la disponibilidad de la plantilla para esta jornada, todo
 * serializado como props al editor cliente (`validar()` corre en el
 * navegador con estos mismos datos — módulo puro, ver `lib/validador`).
 */
export default async function ConvocatoriaPage({
  params,
}: { params: Promise<{ id: string; matchId: string }> }) {
  const { id, matchId } = await params;

  const [tieneCapitania, admin] = await Promise.all([esCapitanDeMatch(matchId), sesionActual().then((s) => s?.esAdmin ?? false)]);
  if (!tieneCapitania && !admin) redirect(`/club/equipos/${id}`);

  let contexto: ContextoValidacion | null = null;
  let fallo: string | null = null;
  try {
    contexto = await cargarContextoValidacion(matchId);
  } catch (e) {
    contexto = null;
    // Un fallo pasajero con mensaje propio se enseña; lo demás (jornada que no existe)
    // vuelve al equipo como siempre.
    if (e instanceof ErrorDeContexto) fallo = e.message;
  }
  if (fallo) {
    return (
      <main className="min-h-dvh bg-fondo pb-24">
        <Cabecera titulo="Convocatoria" volverA={`/club/equipos/${id}`} medida="panel" />
        <Contenedor medida="panel">
          <EstadoVacio titulo="No se ha podido cargar la convocatoria" detalle={fallo} />
        </Contenedor>
      </main>
    );
  }
  if (!contexto) redirect(`/club/equipos/${id}`);
  const { orden, config, ctx, match } = contexto;

  // La jornada del matchId debe pertenecer al equipo de la URL (defensa en
  // profundidad: evita una convocatoria servida bajo el equipo equivocado
  // aunque el capitán/admin tenga permiso sobre ambos).
  if (match.teamId !== id) redirect(`/club/equipos/${id}`);

  const supabase = await createServerSupabase();

  const [{ data: lineup }, { data: disponibilidades }] = await Promise.all([
    supabase
      .from("lineups")
      .select("estado, lineup_boards(tablero, player_id)")
      .eq("match_id", matchId)
      .maybeSingle(),
    supabase.from("availability").select("player_id, estado").eq("match_id", matchId),
  ]);

  type LineupBoardFila = { tablero: number; player_id: string };
  const tablerosIniciales: TableroPropuesto[] = (
    (lineup?.lineup_boards ?? []) as unknown as LineupBoardFila[]
  ).map((b) => ({ tablero: b.tablero, playerId: b.player_id }));
  const estadoInicial = (lineup?.estado as "borrador" | "publicada" | undefined) ?? "borrador";
  // El editor copia estos datos a su estado al montarse; tras `router.refresh()` le
  // llegan props nuevas pero su estado seguiría siendo el viejo. Con esta versión, si
  // la convocatoria cambió en la base (estado o tableros), el editor recoge lo nuevo
  // (ver `version` en EditorConvocatoria).
  const claveEditor = `${estadoInicial}|${[...tablerosIniciales]
    .sort((a, b) => a.tablero - b.tablero)
    .map((t) => `${t.tablero}:${t.playerId}`)
    .join(",")}`;

  const disponibilidad: Record<string, Estado> = {};
  for (const d of disponibilidades ?? []) disponibilidad[d.player_id as string] = d.estado as Estado;

  const fecha = formatearFechaMadrid(match.fechaHora, {
    day: "2-digit",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <main className="min-h-dvh bg-fondo pb-24">
      <Cabecera
        titulo="Convocatoria"
        subtitulo={`${match.equipoNombre} · ${match.esLocal ? "vs" : "@"} ${match.rival} · ${fecha}`}
        volverA={`/club/equipos/${id}`} medida="panel"
      />
      <Contenedor medida="panel">
        {/* Temporada abierta sin orden de fuerza todavía (la FACV lo publica un día
            después del calendario): sin orden no hay a quién convocar. */}
        {orden.length === 0 ? (
          <EstadoVacio titulo="Todavía no se puede convocar" detalle={SIN_ORDEN_DE_FUERZA} />
        ) : (
          <EditorConvocatoria
            version={claveEditor}
            matchId={matchId}
            orden={orden}
            config={config}
            ctx={ctx}
            esLocal={match.esLocal}
            jugado={match.estado === "jugado"}
            tablerosIniciales={tablerosIniciales}
            estadoInicial={estadoInicial}
            disponibilidad={disponibilidad}
          />
        )}
      </Contenedor>
    </main>
  );
}
