import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { sesionActual } from "@/lib/auth/sesion";
import { Cabecera } from "@/components/ui/Cabecera";
import { Tarjeta } from "@/components/ui/Tarjeta";
import { Boton } from "@/components/ui/Boton";
import { EstadoVacio } from "@/components/ui/EstadoVacio";
import { formatearRangoFechas, hoyISO } from "@/lib/torneos/fechas";
import { aniosConTorneos, elegirAnio, torneosDelAnio } from "@/lib/torneos/por-anio";
import { SelectorAnio } from "@/components/ui/SelectorAnio";
import { Contenedor, REJILLA } from "@/components/ui/Contenedor";
import { PestanasJugar } from "@/components/ui/Pestanas";
import { RefrescarEnDirecto } from "@/components/club/RefrescarEnDirecto";

const ETIQUETA_ESTADO: Record<string, string> = {
  inscripcion: "Inscripción abierta",
  en_curso: "En juego",
  terminado: "Terminado",
};

export default async function InternoPage({
  searchParams,
}: {
  searchParams: Promise<{ anio?: string }>;
}) {
  const [supabase, sesion, { anio: anioPedido }] = await Promise.all([
    createServerSupabase(),
    sesionActual(),
    searchParams,
  ]);

  const { data: todos } = await supabase
    .from("club_tournaments")
    .select("id, nombre, sistema, estado, rondas_totales, fecha_inicio, organizado_en, created_at")
    .order("created_at", { ascending: false });

  // POR AÑOS (2026-12-06): se ve el año elegido; en el actual, también los torneos de
  // otros años que siguen vivos (los de antes y los del año que viene). Reglas en `src/lib/torneos/por-anio.ts`.
  const anioActual = Number(hoyISO().slice(0, 4));
  const anios = aniosConTorneos(todos ?? [], anioActual);
  const anio = elegirAnio(anioPedido, anios, anioActual);
  const torneos = torneosDelAnio(todos ?? [], anio, anioActual);

  const ids = torneos.map((t) => t.id);
  const { data: inscritos } =
    ids.length > 0
      ? await supabase
          .from("club_tournament_players")
          .select("tournament_id")
          .in("tournament_id", ids)
      : { data: [] };
  const cuantos = new Map<string, number>();
  for (const i of inscritos ?? []) {
    cuantos.set(i.tournament_id, (cuantos.get(i.tournament_id) ?? 0) + 1);
  }

  return (
    <main className="min-h-dvh bg-fondo pb-10">
      <Cabecera
        titulo="Torneos del club"
        subtitulo="Los que organizamos nosotros"
        medida="panel"
      />
      <Contenedor medida="panel" className="space-y-4">
        {/* En directo: un torneo nuevo, alguien que se apunta o una ronda que empieza
            se ven sin recargar (`difundirTorneo` también avisa al canal `torneos`). */}
        <RefrescarEnDirecto canal="torneos" evento="cambio" />
        {/* Pestañas y acciones en la MISMA fila desde `sm`. Apiladas eran cuatro
            bloques a todo lo ancho antes de llegar al primer torneo. */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <PestanasJugar activa="torneos" />
          <div className="flex flex-wrap items-center gap-2">
            <SelectorAnio anios={anios} actual={anioActual} elegido={anio} ruta="/club/jugar/torneos" />
            {/* El botón del ranking de ELO del club está fuera desde el 2026-08-13:
                el ELO interno se apagó para no confundirlo con el de la FACV. El
                motivo entero, y cómo volver a encenderlo, en `ranking/page.tsx`. */}
            {sesion?.esJunta && (
              <Boton
                variante="secundario"
                href="/club/jugar/torneos/nuevo"
                className="text-sm"
              >
                Organizar torneo
              </Boton>
            )}
          </div>
        </div>

        {torneos.length === 0 && (todos ?? []).length > 0 && (
          <EstadoVacio
            icono="♛"
            titulo={`No hay torneos en ${anio}`}
            detalle="Cambia de año arriba para ver los de otros años."
          />
        )}

        {(todos ?? []).length === 0 && (
          <EstadoVacio
            icono="♛"
            titulo="Todavía no hay torneos internos"
            detalle={
              sesion?.esJunta
                ? "Organiza el primero: la app empareja, lleva las rondas y calcula el ELO."
                : "Aquí aparecerán con sus rondas y su clasificación."
            }
          />
        )}

        <ul className={REJILLA[3]}>
          {torneos.map((t) => (
            // TODAS LAS TARJETAS IGUAL DE ALTAS. Dos cosas hacen falta y ninguna
            // basta sola: `h-full` en los tres eslabones (li, Link, Tarjeta) para que
            // la altura de la fila llegue al borde de la tarjeta, y una ESTRUCTURA FIJA
            // de tres filas para que las tarjetas de filas distintas también midan lo
            // mismo. La fecha es opcional, así que sin el pie con `mt-auto` una tarjeta
            // sin fecha salía más baja que la de al lado.
            <li key={t.id} className="h-full">
              <Link href={`/club/jugar/torneos/${t.id}`} className="block h-full">
                <Tarjeta
                  destacada={t.estado === "en_curso"}
                  className="flex h-full flex-col gap-1 transition hover:border-borde-acento"
                >
                  <div className="flex items-start justify-between gap-3">
                    <p className="min-w-0 font-semibold text-tinta">{t.nombre}</p>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ${
                        t.estado === "terminado"
                          ? "bg-tarjeta text-tinta-suave ring-borde"
                          : "bg-tarjeta-suave text-acento-texto ring-borde-acento"
                      }`}
                    >
                      {ETIQUETA_ESTADO[t.estado]}
                    </span>
                  </div>
                  <p className="text-sm text-tinta-suave">
                    {t.sistema === "liguilla" ? "Liguilla" : "Suizo"}
                    {t.rondas_totales ? ` · ${t.rondas_totales} rondas` : ""}
                    {/* EN LOS QUE SE LLEVAN FUERA NO SE CUENTAN INSCRITOS: la lista de
                        la app no se usa ahí —la buena está en ChessPairings—, así que
                        "0 inscritos" era un dato falso sobre un torneo con gente. */}
                    {t.organizado_en === "chesspairings"
                      ? " · En ChessPairings"
                      : ` · ${cuantos.get(t.id) ?? 0} inscritos`}
                  </p>
                  {/* El pie existe siempre, aunque no haya fecha: es lo que iguala las
                      alturas entre filas. */}
                  <p className="mt-auto text-sm text-tinta-suave">
                    {t.fecha_inicio
                      ? formatearRangoFechas(t.fecha_inicio, t.fecha_inicio)
                      : " "}
                  </p>
                </Tarjeta>
              </Link>
            </li>
          ))}
        </ul>
      </Contenedor>
    </main>
  );
}
