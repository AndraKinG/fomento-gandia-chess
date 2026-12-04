import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { sesionActual } from "@/lib/auth/sesion";
import { equipoVisiblePorId, veEquiposDePrueba } from "@/lib/club/equipos-de-prueba";
import { equiposDePruebaPara } from "@/lib/club/equipos-de-prueba-bd";
import { fechaMadrid } from "@/lib/fecha-madrid";
import { Cabecera } from "@/components/ui/Cabecera";
import { Tarjeta } from "@/components/ui/Tarjeta";
import { EstadoVacio } from "@/components/ui/EstadoVacio";
import { SelectorDisponibilidad } from "./SelectorDisponibilidad";
import { Contenedor, Rejilla } from "@/components/ui/Contenedor";

type Valor = "disponible" | "no_disponible" | "duda";

function formatearFechaGrupo(fecha: string): string {
  // Mediodía UTC para que el propio cambio de día en Madrid no desplace la
  // fecha al formatear (evita el borde de las 00:00 en verano/invierno).
  const d = new Date(`${fecha}T12:00:00Z`);
  const texto = d.toLocaleDateString("es-ES", {
    timeZone: "Europe/Madrid", weekday: "long", day: "2-digit", month: "long",
  });
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

type Jornada = {
  id: string;
  team_id: string;
  fecha_hora: string;
  rival: string;
  es_local: boolean;
  teams: { nombre: string } | null;
};

export default async function DisponibilidadPage() {
  const supabase = await createServerSupabase();
  // La sesión (memoizada, ya la ha leído el layout) trae la ficha y si puede ver los
  // equipos de prueba (0055): solo las fichas de prueba y los admins.
  const sesion = await sesionActual();
  const playerId = sesion?.playerId ?? null;
  const veDePrueba = veEquiposDePrueba(sesion);

  if (!playerId) {
    return (
      <main className="min-h-dvh bg-fondo pb-10">
        <Cabecera titulo="Disponibilidad" volverA="/club/equipos" medida="panel" />
        <Contenedor medida="panel">
          <EstadoVacio
            titulo="Sin ficha vinculada todavía"
            detalle="Vincúlate a tu ficha del club para marcar tu disponibilidad"
          />
          <p className="mt-4 text-center text-sm">
            <Link href="/club/vincular" className="font-semibold text-acento-texto underline">
              Vincular mi ficha
            </Link>
          </p>
        </Contenedor>
      </main>
    );
  }

  const ahora = new Date().toISOString();
  // Qué equipos son de prueba se lee aparte (ver `EquiposDePrueba`): pedido dentro de
  // esta consulta, sin la 0055 la pantalla se quedaba sin ninguna jornada.
  const [{ data: jornadas }, equiposDePrueba] = await Promise.all([
    supabase
      .from("matches")
      .select("id, team_id, fecha_hora, rival, es_local, teams(nombre)")
      .eq("estado", "pendiente")
      .gte("fecha_hora", ahora)
      .order("fecha_hora"),
    equiposDePruebaPara(supabase, veDePrueba),
  ]);

  const propias = ((jornadas ?? []) as unknown as Jornada[]).filter((j) =>
    equipoVisiblePorId(j.team_id, equiposDePrueba, veDePrueba)
  );

  if (propias.length === 0) {
    return (
      <main className="min-h-dvh bg-fondo pb-10">
        <Cabecera titulo="Disponibilidad" volverA="/club/equipos" medida="panel" />
        <Contenedor medida="panel">
          <EstadoVacio icono="📅" titulo="No hay jornadas próximas"
            detalle="Cuando se programe la siguiente jornada, podrás marcar aquí tu disponibilidad" />
        </Contenedor>
      </main>
    );
  }

  const idsJornadas = propias.map((j) => j.id);
  const { data: misDisponibilidades } = await supabase
    .from("availability")
    .select("match_id, estado")
    .eq("player_id", playerId)
    .in("match_id", idsJornadas);
  const mapaEstado = new Map((misDisponibilidades ?? []).map((d) => [d.match_id, d.estado as Valor]));

  const grupos = new Map<string, { fechaHora: string; equipos: string[]; matchIds: string[] }>();
  for (const j of propias) {
    const clave = fechaMadrid(j.fecha_hora);
    const equipo = j.teams?.nombre ?? "Equipo";
    const grupo = grupos.get(clave) ?? { fechaHora: j.fecha_hora, equipos: [], matchIds: [] };
    if (!grupo.equipos.includes(equipo)) grupo.equipos.push(equipo);
    grupo.matchIds.push(j.id);
    grupos.set(clave, grupo);
  }

  return (
    <main className="min-h-dvh bg-fondo pb-10">
      <Cabecera titulo="Disponibilidad" subtitulo="Marca si puedes jugar cada jornada" volverA="/club/equipos" medida="panel" />
      <Contenedor medida="panel">
        <Rejilla>
        {[...grupos.entries()].map(([fecha, grupo]) => {
          // El grupo solo cuenta como "respondido" si TODAS sus jornadas
          // (A/B/C del mismo día) tienen fila de disponibilidad y, además,
          // todas comparten el mismo estado. Si falta alguna por responder,
          // o si están respondidas mostrando estados distintos, se trata
          // como sin responder (null) para que el jugador vuelva a
          // confirmar en vez de ver un valor parcial o inconsistente.
          const estados = grupo.matchIds.map((id) => mapaEstado.get(id));
          const todasRespondidas = estados.every((e): e is Valor => e !== undefined);
          const mismoEstado = todasRespondidas && estados.every((e) => e === estados[0]);
          const valorInicial = mismoEstado ? (estados[0] as Valor) : null;
          return (
            <Tarjeta
              key={fecha}
              // Destacada mientras no la hayas contestado: es lo que se viene a hacer
              // aquí, y con varias fechas a la vez hay que ver de un golpe cuál falta.
              destacada={valorInicial === null}
              className="flex h-full flex-col gap-2"
            >
              <p className="font-semibold text-tinta">{formatearFechaGrupo(fecha)}</p>
              <p className="text-sm text-tinta-suave">{grupo.equipos.join(" · ")}</p>
              <div className="mt-auto pt-1">
                <SelectorDisponibilidad fecha={fecha} valorInicial={valorInicial} />
              </div>
            </Tarjeta>
          );
        })}
        </Rejilla>
      </Contenedor>
    </main>
  );
}
