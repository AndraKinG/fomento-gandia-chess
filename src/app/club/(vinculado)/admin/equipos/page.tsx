import { redirect } from "next/navigation";
import { sesionActual } from "@/lib/auth/sesion";
import { createServerSupabase } from "@/lib/supabase/server";
import { temporadaDeAdmin } from "@/lib/temporadas";
import { formatearFechaMadrid } from "@/lib/fecha-madrid";
import {
  crearEquipo,
  crearJornada,
  editarEquipo,
  eliminarEquipo,
  guardarIdCalendario,
  nombrarCapitan,
  pedirDisponibilidadAhora,
  quitarCapitan,
  sincronizarCalendarioFACV,
  sincronizarActas,
  sincronizarResultadosFACV,
} from "./actions";
import { Cabecera } from "@/components/ui/Cabecera";
import { Banner } from "@/components/ui/Banner";
import { EstadoVacio } from "@/components/ui/EstadoVacio";
import { Contenedor } from "@/components/ui/Contenedor";
import { BotonAccion } from "@/components/ui/BotonAccion";
import { Pestana, Pestanas } from "@/components/ui/Pestanas";

const CAMPO =
  "rounded-xl border border-borde bg-tarjeta p-3 text-tinta placeholder:text-tinta-suave";

/** Vuelve a la pantalla con el mensaje, y A LA PESTAÑA del equipo que se estaba
 *  tocando: sin `equipo`, cualquier acción sobre el B te devolvía al A. */
function volver(resultado: { ok?: string; error?: string }, equipoId?: string): never {
  const params = new URLSearchParams({
    msg: resultado.ok ?? resultado.error ?? "",
    tipo: resultado.ok ? "ok" : "error",
  });
  if (equipoId) params.set("equipo", equipoId);
  redirect(`/club/admin/equipos?${params.toString()}`);
}

/** Etiqueta corta para la pestaña: "Equipo A/B/C". El nombre completo ya está en
 *  la tarjeta de abajo, y tres nombres de club enteros no caben en un móvil. */
function etiquetaEquipo(nombre: string): string {
  const m = nombre.trim().match(/ ([B-Z])$/);
  return `Equipo ${m ? m[1] : "A"}`;
}

function ChipMargen({ margenElo }: { margenElo: number | null }) {
  const texto = margenElo ? `≥${margenElo} ELO` : "Orden estricto";
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-tarjeta-suave px-2.5 py-0.5 text-xs font-medium text-acento-texto ring-1 ring-borde-acento">
      {texto}
    </span>
  );
}

export default async function EquiposPage({
  searchParams,
}: {
  searchParams: Promise<{ msg?: string; tipo?: string; equipo?: string }>;
}) {
  // Comprobación propia y no solo la del layout: en Next 16 un layout no impide que
  // la página se ejecute ni que salga en el payload RSC (docs/decisiones.md).
  const sesion = await sesionActual();
  if (!sesion?.esAdmin) redirect("/club");

  const { msg, tipo, equipo } = await searchParams;
  const supabase = await createServerSupabase();

  // Igual que en "ELO de los socios": la activa o, fuera de temporada, la última.
  const season = await temporadaDeAdmin(supabase);

  async function accionCrear(formData: FormData) {
    "use server";
    volver(await crearEquipo(formData));
  }

  if (!season) {
    return (
      <main className="min-h-dvh bg-fondo pb-10">
        <Cabecera titulo="Equipos y capitanes" volverA="/club/admin" medida="panel" />
        <Contenedor medida="panel">
          {msg ? <Banner tipo={tipo === "ok" ? "ok" : "error"}>{msg}</Banner> : null}
          <EstadoVacio
            icono="🛡️"
            titulo="No hay temporada activa"
            detalle='Crea una temporada sincronizando desde "ELO de los socios" antes de dar de alta equipos.'
          />
        </Contenedor>
      </main>
    );
  }

  const { data: equipos } = await supabase
    .from("teams")
    .select("id, nombre, categoria, margen_elo, num_tableros, team_captains(player_id, players(nombre))")
    .eq("season_id", season.id)
    .order("nombre");

  // Sin la ficha de pruebas (migración 0040): es una plantilla de Interclubs, y ahí
  // solo va gente que puede jugar una jornada de verdad.
  const { data: fichas } = await supabase
    .from("players")
    .select("id, nombre")
    .eq("activo", true)
    .eq("de_prueba", false)
    .eq("invitado", false) // sin invitados (0061): no son del club
    .order("nombre");

  type Jornada = {
    id: string;
    team_id: string;
    ronda: number;
    fecha_hora: string | null;
    rival: string;
    es_local: boolean;
    sede: string | null;
    estado: string;
  };
  const idsEquipos = (equipos ?? []).map((eq) => eq.id);
  const jornadas: Jornada[] = idsEquipos.length > 0
    ? ((
        await supabase
          .from("matches")
          .select("id, team_id, ronda, fecha_hora, rival, es_local, sede, estado")
          .in("team_id", idsEquipos)
          .order("ronda")
      ).data ?? [])
    : [];
  const jornadasPorEquipo = new Map<string, Jornada[]>();
  for (const j of jornadas) {
    const lista = jornadasPorEquipo.get(j.team_id) ?? [];
    lista.push(j);
    jornadasPorEquipo.set(j.team_id, lista);
  }

  async function accionSincronizarCalendario() {
    "use server";
    const resultado = await sincronizarCalendarioFACV();
    const omitidasMsg = resultado.omitidas > 0
      ? ` (${resultado.omitidas} encuentros omitidos: equipo no registrado)`
      : "";
    const avisoMsg = resultado.aviso ? ` ${resultado.aviso}` : "";
    // Si TODO lo que traía la página era de antes del inicio, casi seguro que el número
    // del calendario es el de la temporada pasada: se pinta como error para que se vea.
    const todoViejo = resultado.ignoradas > 0 && resultado.creadas + resultado.actualizadas + resultado.respetados === 0;
    const params = new URLSearchParams({
      msg: resultado.error
        ?? `Calendario sincronizado: ${resultado.creadas} jornadas creadas, ${resultado.actualizadas} actualizadas${omitidasMsg}.${avisoMsg}`,
      tipo: resultado.error || todoViejo ? "error" : "ok",
    });
    redirect(`/club/admin/equipos?${params.toString()}`);
  }

  async function accionSincronizarResultados() {
    "use server";
    const resultado = await sincronizarResultadosFACV();
    const avisosMsg = resultado.avisos.length > 0 ? ` — avisos: ${resultado.avisos.join("; ")}` : "";
    const discrepanciasMsg = resultado.discrepancias.length > 0
      ? ` — discrepancias (se mantiene el resultado por tablero): ${resultado.discrepancias.join("; ")}`
      : "";
    // `errores` son fallos puntuales (p. ej. de escritura en BD de un
    // encuentro o una clasificación concretos) que NO impiden que el resto
    // de la sync se complete: se muestran junto al resumen de lo que sí se
    // hizo, nunca en su lugar (éxito parcial + errores, ambos visibles).
    const erroresMsg = resultado.errores.length > 0
      ? ` — errores parciales: ${resultado.errores.join("; ")}`
      : "";
    const params = new URLSearchParams({
      msg: resultado.error
        ?? `Resultados sincronizados: ${resultado.actualizados} marcadores actualizados, `
          + `${resultado.standingsActualizados} clasificaciones reemplazadas`
          + (resultado.omitidos > 0 ? ` (${resultado.omitidos} omitidos)` : "")
          + avisosMsg + discrepanciasMsg + erroresMsg,
      tipo: resultado.error ? "error" : "ok",
    });
    redirect(`/club/admin/equipos?${params.toString()}`);
  }

  async function accionSincronizarActas() {
    "use server";
    const resultado = await sincronizarActas();
    const avisosMsg =
      resultado.avisos.length > 0 ? ` — avisos: ${resultado.avisos.join("; ")}` : "";
    // Los nombres que no cruzan se enseñan uno a uno: es lo único que permite ir a
    // corregir la ficha, y un contador no dice a quién le falta.
    const sinFichaMsg =
      resultado.nombresSinFicha.length > 0
        ? ` — sin ficha del club (revisa el nombre en la ficha): ${resultado.nombresSinFicha.join("; ")}`
        : "";
    const params = new URLSearchParams({
      msg:
        resultado.error ??
        `Actas sincronizadas: ${resultado.jornadas} jornadas, ${resultado.tableros} tableros, ` +
          `${resultado.vinculados} cruzados con fichas del club` +
          (resultado.omitidos > 0 ? ` (${resultado.omitidos} encuentros sin jornada creada)` : "") +
          sinFichaMsg + avisosMsg,
      tipo: resultado.error ? "error" : "ok",
    });
    redirect(`/club/admin/equipos?${params.toString()}`);
  }

  async function accionPedirDisponibilidad() {
    "use server";
    volver(await pedirDisponibilidadAhora());
  }

  async function accionGuardarIdCalendario(formData: FormData) {
    "use server";
    volver(await guardarIdCalendario(formData));
  }

  // El id del calendario FACV de la temporada (migración 0055). Consulta aparte porque
  // `temporadaDeAdmin` solo trae id, nombre y activa, que es lo que usan todas las demás.
  const { data: datosTemporada } = await supabase
    .from("seasons")
    .select("calendario_id_facv")
    .eq("id", season.id)
    .maybeSingle();
  const idCalendarioGuardado = (datosTemporada?.calendario_id_facv as number | null) ?? null;

  return (
    <main className="min-h-dvh bg-fondo pb-10">
      {/* SE DICE SI LA TEMPORADA ESTÁ TERMINADA: fuera de temporada esta pantalla
          enseña la última, y sin decirlo parece que el Interclubs sigue en marcha. */}
      <Cabecera
        titulo="Equipos y capitanes"
        subtitulo={season.activa ? season.nombre : `${season.nombre} · terminada`}
        volverA="/club/admin"
        medida="panel"
      />
      <Contenedor medida="panel" className="space-y-4">
        {msg ? <Banner tipo={tipo === "ok" ? "ok" : "error"}>{msg}</Banner> : null}

        {/* PLEGADO Y DEBAJO NO: dar de alta un equipo es cosa de una vez al año, y
            ocupaba la primera pantalla entera por delante de la lista de equipos, que
            es a lo que se entra. */}
        <details className="group rounded-2xl border border-borde bg-tarjeta p-4 shadow-sm">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-semibold text-tinta">
            Nuevo equipo
            <span
              aria-hidden
              className="shrink-0 text-tinta-suave transition-transform group-open:rotate-180"
            >
              ▾
            </span>
          </summary>
          {/* CON ETIQUETA CADA CAMPO. Iban solo con `placeholder`, y el de número de
              tableros llega con un 8 puesto: el placeholder desaparece en cuanto hay
              valor, así que se veía un campo con un "8" y nada que dijera qué era. */}
          <form action={accionCrear} className="mt-3 flex max-w-xl flex-col gap-3">
            <label className="flex flex-col gap-1 text-sm text-tinta-suave">
              Nombre
              <input
                name="nombre" required placeholder="Fomento de Gandia B"
                className={CAMPO}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm text-tinta-suave">
              Categoría
              <input
                name="categoria" required placeholder="1ª Prov. Valencia Sur"
                className={CAMPO}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm text-tinta-suave">
              Margen de ELO para invertir el orden
              <select name="margen_elo" defaultValue="" className={CAMPO}>
                <option value="">Sin margen (orden estricto)</option>
                <option value="100">≥100 ELO (División de Honor)</option>
                <option value="200">≥200 ELO (Autonómicas)</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm text-tinta-suave">
              Número de tableros
              <input
                name="num_tableros" type="number" min={1} defaultValue={8} required
                className={CAMPO}
              />
            </label>
            <BotonAccion variante="solido" trabajando="Creando…" className="self-start">
              Crear equipo
            </BotonAccion>
          </form>
        </details>

        {/* EL ID DEL CALENDARIO FACV, encima de los importadores porque es lo que
            leen. La FACV estrena id cada temporada y lo publica el 4 de enero: se pone
            aquí y no hace falta desplegar. Solo con la temporada ACTIVA (los
            importadores solo miran esa); fuera de temporada no se enseña. */}
        {season.activa && (
          <form
            action={accionGuardarIdCalendario}
            className="flex flex-col gap-2 rounded-2xl border border-borde bg-tarjeta p-4 shadow-sm sm:flex-row sm:items-end sm:justify-between"
          >
            <label className="flex flex-1 flex-col gap-1 text-sm text-tinta-suave">
              Id del calendario FACV de {season.nombre}
              <input
                name="calendario_id_facv"
                inputMode="numeric"
                autoComplete="off"
                defaultValue={idCalendarioGuardado ?? ""}
                placeholder="Sin poner: no se sincroniza el calendario"
                aria-describedby="ayuda-id-calendario"
                className={CAMPO}
              />
              <span id="ayuda-id-calendario" className="text-xs">
                El número que va tras <code>id=</code> en la página del calendario de la
                FACV. También vale pegar la URL entera. Sin él no se sincronizan ni el
                calendario, ni los resultados, ni las actas.
              </span>
            </label>
            <BotonAccion variante="secundario" trabajando="Guardando…" className="shrink-0 text-sm">
              Guardar id
            </BotonAccion>
          </form>
        )}

        {/* Los tres importadores en fila desde tableta: apilados ocupaban tres
            líneas enteras antes de llegar a los equipos. El orden es el de
            dependencia — calendario, resultados y por último las actas, que
            necesitan que las jornadas existan ya. */}
        <div className="grid gap-2 sm:grid-cols-3">
          <form action={accionSincronizarCalendario}>
            <BotonAccion trabajando="Descargando el calendario…" className="w-full text-sm">
              Importar calendario FACV
            </BotonAccion>
          </form>

          <form action={accionSincronizarResultados}>
            <BotonAccion trabajando="Consultando resultados…" className="w-full text-sm">
              Sincronizar resultados FACV
            </BotonAccion>
          </form>

          <form action={accionSincronizarActas}>
            <BotonAccion trabajando="Leyendo las actas…" className="w-full text-sm">
              Sincronizar actas por tablero
            </BotonAccion>
          </form>
        </div>

        {/* EL "¿PUEDES JUGAR?" A MANO. El cron lo manda solo los lunes; este botón es
            para la primera semana (el calendario sale después del lunes) o si la FACV
            cambia una fecha. Manda lo mismo que el cron: a los socios activos de verdad,
            por las jornadas de los próximos 7 días. */}
        <form
          action={accionPedirDisponibilidad}
          className="flex flex-col gap-2 rounded-2xl border border-borde bg-tarjeta p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between"
        >
          <p id="ayuda-pedir-disponibilidad" className="text-sm text-tinta-suave">
            Úsalo la primera semana o si la FACV cambia una fecha.
          </p>
          <BotonAccion
            variante="secundario"
            trabajando="Pidiendo disponibilidad…"
            ariaDescribedby="ayuda-pedir-disponibilidad"
            className="shrink-0 text-sm"
          >
            Pedir disponibilidad ahora (próximos 7 días)
          </BotonAccion>
        </form>

        {(equipos ?? []).length === 0 ? (
          <EstadoVacio titulo="Todavía no hay equipos" detalle="Da de alta el primero con el formulario de arriba." />
        ) : (
          (() => {
            // UNA PESTAÑA POR EQUIPO Y SOLO EL ELEGIDO EN PANTALLA (petición del
            // propietario): los tres acordeones estiraban la página y obligaban a
            // plegar y desplegar. Mismo patrón que Torneos y Datos de uso; la
            // primera pestaña es la URL limpia, mismo estado = misma dirección.
            const lista = equipos ?? [];
            const eq = lista.find((e) => e.id === equipo) ?? lista[0];
            const capitanes = (eq.team_captains ?? []) as unknown as {
              player_id: string;
              players: { nombre: string } | null;
            }[];
            const yaCapitanes = new Set(capitanes.map((c) => c.player_id));
            const disponibles = (fichas ?? []).filter((f) => !yaCapitanes.has(f.id));
            const propiasJornadas = jornadasPorEquipo.get(eq.id) ?? [];

            return (
              <>
                <Pestanas>
                  {lista.map((e, i) => (
                    <Pestana
                      key={e.id}
                      href={i === 0 ? "/club/admin/equipos" : `/club/admin/equipos?equipo=${e.id}`}
                      activa={e.id === eq.id}
                    >
                      {etiquetaEquipo(e.nombre)}
                    </Pestana>
                  ))}
                </Pestanas>

                <div className="overflow-hidden rounded-2xl border border-borde bg-tarjeta shadow-sm">
                  <div className="flex items-start justify-between gap-2 p-4">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-tinta">{eq.nombre}</p>
                      <p className="text-sm text-tinta-suave">
                        {eq.categoria} · {eq.num_tableros} tableros
                      </p>
                    </div>
                    <ChipMargen margenElo={eq.margen_elo} />
                  </div>

                  <div className="flex flex-col gap-3 border-t border-borde px-4 pb-4 pt-3">
                    <div className="flex flex-col gap-1.5">
                      {capitanes.length === 0 ? (
                        <p className="text-sm text-tinta-suave">Sin capitán asignado</p>
                      ) : (
                        capitanes.map((c) => (
                          <div
                            key={c.player_id}
                            className="flex items-center justify-between rounded-xl bg-tarjeta-suave px-3 py-1.5"
                          >
                            <span className="text-sm text-tinta">
                              {c.players?.nombre ?? "—"} · capitán
                            </span>
                            <form
                              action={async () => {
                                "use server";
                                volver(await quitarCapitan(eq.id, c.player_id), eq.id);
                              }}
                            >
                              <button
                                type="submit"
                                aria-label="Quitar capitán"
                                className="text-tinta-suave hover:text-tinta"
                              >
                                ✕
                              </button>
                            </form>
                          </div>
                        ))
                      )}
                    </div>

                    {disponibles.length > 0 && (
                      <form
                        action={async (formData: FormData) => {
                          "use server";
                          const playerId = String(formData.get("playerId") ?? "");
                          volver(await nombrarCapitan(eq.id, playerId), eq.id);
                        }}
                        className="flex gap-2"
                      >
                        <select name="playerId" required className={`min-w-0 flex-1 ${CAMPO}`}>
                          <option value="">Elige una ficha…</option>
                          {disponibles.map((f) => (
                            <option key={f.id} value={f.id}>{f.nombre}</option>
                          ))}
                        </select>
                        <button className="rounded-xl bg-acento-fuerte px-3 py-1.5 text-sm font-medium text-sobre-acento transition duration-100 hover:brightness-110 active:scale-[0.97]">
                          Nombrar capitán
                        </button>
                      </form>
                    )}

                    {/* EDITAR, PLEGADO como "Añadir jornada": se toca una vez por
                        temporada. Los tableros no se pueden cambiar con convocatorias
                        publicadas (lo dice la acción si se intenta). */}
                    <details className="group rounded-xl border border-borde p-3">
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium text-tinta">
                        Editar equipo
                        <span
                          aria-hidden
                          className="shrink-0 text-tinta-suave transition-transform group-open:rotate-180"
                        >
                          ▾
                        </span>
                      </summary>
                      <form
                        action={async (formData: FormData) => {
                          "use server";
                          const margen = String(formData.get("margen_elo") ?? "");
                          volver(
                            await editarEquipo(eq.id, {
                              nombre: String(formData.get("nombre") ?? ""),
                              categoria: String(formData.get("categoria") ?? ""),
                              margenElo: margen === "" ? null : Number(margen),
                              // Lo que no sea 4 u 8 lo rechaza la acción.
                              numTableros: Number(formData.get("num_tableros")) as 4 | 8,
                            }),
                            eq.id
                          );
                        }}
                        className="mt-3 flex flex-col gap-3"
                      >
                        <label className="flex flex-col gap-1 text-sm text-tinta-suave">
                          Nombre
                          <input
                            name="nombre" required defaultValue={eq.nombre}
                            aria-describedby={`ayuda-nombre-${eq.id}`}
                            className={CAMPO}
                          />
                          <span id={`ayuda-nombre-${eq.id}`} className="text-xs">
                            La letra del final (B, C) es la que lo une a su equipo de la FACV:
                            no la cambies.
                          </span>
                        </label>
                        <label className="flex flex-col gap-1 text-sm text-tinta-suave">
                          Categoría
                          <input
                            name="categoria" required defaultValue={eq.categoria}
                            className={CAMPO}
                          />
                        </label>
                        <label className="flex flex-col gap-1 text-sm text-tinta-suave">
                          Margen de ELO para invertir el orden
                          <select
                            name="margen_elo"
                            defaultValue={eq.margen_elo ? String(eq.margen_elo) : ""}
                            className={CAMPO}
                          >
                            <option value="">Sin margen (orden estricto)</option>
                            <option value="100">≥100 ELO (División de Honor)</option>
                            <option value="200">≥200 ELO (Autonómicas)</option>
                            {eq.margen_elo && eq.margen_elo !== 100 && eq.margen_elo !== 200 ? (
                              <option value={String(eq.margen_elo)}>≥{eq.margen_elo} ELO</option>
                            ) : null}
                          </select>
                        </label>
                        <label className="flex flex-col gap-1 text-sm text-tinta-suave">
                          Número de tableros
                          <select
                            name="num_tableros"
                            required
                            defaultValue={
                              eq.num_tableros === 4 || eq.num_tableros === 8 ? String(eq.num_tableros) : ""
                            }
                            aria-describedby={`ayuda-tableros-${eq.id}`}
                            className={CAMPO}
                          >
                            {eq.num_tableros !== 4 && eq.num_tableros !== 8 ? (
                              <option value="" disabled>
                                Ahora tiene {eq.num_tableros}: elige 4 u 8
                              </option>
                            ) : null}
                            <option value="4">4 tableros</option>
                            <option value="8">8 tableros</option>
                          </select>
                          <span id={`ayuda-tableros-${eq.id}`} className="text-xs">
                            No se puede cambiar si ya hay convocatorias publicadas esta temporada.
                          </span>
                        </label>
                        <BotonAccion variante="solido" trabajando="Guardando…" className="self-start text-sm">
                          Guardar cambios
                        </BotonAccion>
                      </form>
                    </details>

                    <form
                      action={async () => {
                        "use server";
                        volver(await eliminarEquipo(eq.id));
                      }}
                    >
                      <button className="text-xs text-tinta-suave underline underline-offset-2 hover:text-tinta">
                        Eliminar equipo
                      </button>
                    </form>

                    <div className="flex flex-col gap-2 border-t border-borde pt-3">
                      <p className="text-sm font-medium text-tinta">Jornadas</p>
                      {propiasJornadas.length === 0 ? (
                        <p className="text-sm text-tinta-suave">
                          Sin jornadas todavía. Impórtalas de la FACV o añádelas a mano abajo.
                        </p>
                      ) : (
                        <ul className="flex flex-col gap-1.5">
                          {propiasJornadas.map((j) => (
                            <li
                              key={j.id}
                              className="flex items-center justify-between rounded-xl bg-tarjeta-suave px-3 py-1.5 text-sm"
                            >
                              <span className="text-tinta">
                                R{j.ronda} · {j.es_local ? "vs" : "@"} {j.rival}
                              </span>
                              <span className="text-xs text-tinta-suave">
                                {formatearFechaMadrid(j.fecha_hora, {
                                  day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
                                })}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}

                      <details className="group rounded-xl border border-borde p-3">
                        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium text-tinta">
                          Añadir jornada
                          <span
                            aria-hidden
                            className="shrink-0 text-tinta-suave transition-transform group-open:rotate-180"
                          >
                            ▾
                          </span>
                        </summary>
                        <form
                          action={async (formData: FormData) => {
                            "use server";
                            formData.set("team_id", eq.id);
                            volver(await crearJornada(formData), eq.id);
                          }}
                          className="mt-3 flex flex-col gap-2"
                        >
                          <input
                            name="ronda" type="number" min={1} required placeholder="Ronda"
                            className={CAMPO}
                          />
                          <input name="fecha" type="datetime-local" className={CAMPO} />
                          <input name="rival" required placeholder="Rival (ej. Sueca)" className={CAMPO} />
                          <select name="es_local" required defaultValue="" className={CAMPO}>
                            <option value="" disabled>¿Local o visitante?</option>
                            <option value="true">Local</option>
                            <option value="false">Visitante</option>
                          </select>
                          <input name="sede" placeholder="Sede (opcional)" className={CAMPO} />
                          <button className="rounded-xl bg-acento-fuerte p-2.5 text-sm font-semibold text-sobre-acento transition duration-100 hover:brightness-110 active:scale-[0.97]">
                            Añadir jornada
                          </button>
                        </form>
                      </details>
                    </div>
                  </div>
                </div>
              </>
            );
          })()
        )}
      </Contenedor>
    </main>
  );
}
