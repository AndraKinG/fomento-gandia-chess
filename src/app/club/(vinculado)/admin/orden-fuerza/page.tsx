import { redirect } from "next/navigation";
import { sesionActual } from "@/lib/auth/sesion";
import { createServerSupabase } from "@/lib/supabase/server";
import { temporadaDeAdmin } from "@/lib/temporadas";
import { actualizarEloActual, importarOrdenFuerza, sincronizarOrdenFuerzaFACV } from "./actions";
import { Cabecera } from "@/components/ui/Cabecera";
import { Banner } from "@/components/ui/Banner";
import { ChipElo } from "@/components/ui/ChipElo";
import { FilaJugadorOF } from "@/components/ui/FilaJugadorOF";
import { EditorMote } from "@/components/club/EditorMote";
import { Contenedor } from "@/components/ui/Contenedor";
import { BotonAccion } from "@/components/ui/BotonAccion";
import { FormularioFichaManual } from "@/components/club/FormularioFichaManual";
import { partirEnDos } from "@/lib/ui/columnas";
import { AbrirTemporada } from "./AbrirTemporada";

const SEPARADOR_AVISOS = "||";

/**
 * 60 SEGUNDOS para las acciones de esta página (en esta versión de Next, el tiempo de las
 * acciones lo marca la página: ver `maxDuration` en la documentación de route segment
 * config). "Abrir temporada nueva" descarga el orden de fuerza de la FACV y escribe unas
 * 50 filas UNA A UNA, más la comparación con la temporada anterior; con el límite por
 * defecto Vercel podía cortarla a medias, justo entre crear la temporada y deshacerla.
 */
export const maxDuration = 60;

export default async function OrdenFuerzaPage({
  searchParams,
}: {
  searchParams: Promise<{ msg?: string; tipo?: string; avisos?: string }>;
}) {
  // Comprobación propia y no solo la del layout: en Next 16 un layout no impide que
  // la página se ejecute ni que salga en el payload RSC (docs/decisiones.md).
  const sesion = await sesionActual();
  if (!sesion?.esAdmin) redirect("/club");

  const { msg, tipo, avisos } = await searchParams;
  const listaAvisos = avisos ? avisos.split(SEPARADOR_AVISOS) : [];
  const supabase = await createServerSupabase();
  // La activa, o la última si no hay ninguna (ver `temporadaDeAdmin`): el Interclubs va
  // de enero a marzo, así que nueve meses al año no hay temporada en curso y esta
  // pantalla se quedaba sin la lista de socios.
  const season = await temporadaDeAdmin(supabase);
  const { data: orden } = season
    ? await supabase
        .from("force_order")
        .select("numero, bis_index, player_id, elo_oficial, players(nombre, apodo, apodo_solicitado, elo_fide, elo_feda, activo)")
        .eq("season_id", season.id)
        .order("numero").order("bis_index")
    : { data: null };

  // QUIÉN HA JUGADO POR EL CLUB Y NO TIENE FICHA.
  //
  // Es el aviso que hacía falta para el caso de quien entra a mitad de temporada: si un
  // socio juega una jornada y su nombre no cruza con ninguna ficha, aquí sale. No hace
  // falta guardar nada nuevo — las filas del acta sin `nuestro_player_id` YA son la
  // señal —, y se lee en la pantalla desde la que se corrige, que es esta.
  //
  // Puede salir por tres motivos, y los tres se arreglan aquí: la ficha no existe
  // todavía (sincroniza el orden de fuerza), el nombre de la ficha está escrito de otra
  // forma que el acta (corrígelo), o jugó alguien que ya no es socio (no hay nada que
  // hacer).
  const { data: sinFicha } = await supabase
    .from("match_boards")
    .select("nuestro_nombre")
    .is("nuestro_player_id", null);
  const nombresSinFicha = [...new Set((sinFicha ?? []).map((f) => f.nuestro_nombre as string))]
    .sort();

  async function accion(formData: FormData) {
    "use server";
    const resultado = await importarOrdenFuerza(
      String(formData.get("season")),
      String(formData.get("texto"))
    );
    const params = new URLSearchParams({
      msg: resultado.ok ?? resultado.error ?? "",
      tipo: resultado.ok ? "ok" : "error",
    });
    redirect(`/club/admin/orden-fuerza?${params.toString()}`);
  }


  async function accionEloActual() {
    "use server";
    const resultado = await actualizarEloActual();
    const params = new URLSearchParams({
      msg:
        resultado.error ??
        `ELO actualizado: ${resultado.actualizados} socios con cambios` +
          (resultado.sinCruzar.length > 0
            ? ` — sin cruzar: ${resultado.sinCruzar.join("; ")}`
            : ""),
      tipo: resultado.error ? "error" : "ok",
    });
    redirect(`/club/admin/orden-fuerza?${params.toString()}`);
  }

  async function accionSincronizar(formData: FormData) {
    "use server";
    // Desmarcada por defecto; la acción vuelve a comprobar que es el admin.
    const resultado = await sincronizarOrdenFuerzaFACV(formData.get("importar_aunque_viejo") === "on");
    const params = new URLSearchParams({
      msg: resultado.error
        ?? (resultado.ordenDeOtraTemporada
          ? "No se ha importado nada"
          : `Sincronizado: ${resultado.creados} creados, ${resultado.actualizados} actualizados`),
      tipo: resultado.error ? "error" : "ok",
    });
    if (resultado.avisos?.length) {
      params.set("avisos", resultado.avisos.join(SEPARADOR_AVISOS));
    }
    redirect(`/club/admin/orden-fuerza?${params.toString()}`);
  }

  return (
    <main className="min-h-dvh bg-fondo pb-10">
      {/* "ELO de los socios" y no "Orden de fuerza" (corrección del propietario,
          2026-08-11): el orden de fuerza es una cosa del INTERCLUBS —la foto fija
          de antes de empezar, regla de los tres ELOs en CLAUDE.md— y esta pantalla
          gestiona la lista de ELO de la que aquel sale. La ruta no cambia para no
          romper enlaces. */}
      <Cabecera
        titulo="ELO de los socios"
        subtitulo="El ELO FIDE al día y las posiciones del orden de fuerza"
        volverA="/club/admin"
        medida="panel"
      />
      <Contenedor medida="panel" className="space-y-4">
        {msg ? <Banner tipo={tipo === "ok" ? "ok" : "error"}>{msg}</Banner> : null}
        {listaAvisos.length > 0 ? (
          <Banner tipo="aviso">
            <ul className="list-disc space-y-1 pl-4">
              {listaAvisos.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </Banner>
        ) : null}
        {nombresSinFicha.length > 0 && (
          <Banner tipo="aviso">
            <p className="font-semibold">
              {nombresSinFicha.length === 1
                ? "Un jugador del acta no tiene ficha en el club"
                : `${nombresSinFicha.length} jugadores del acta no tienen ficha en el club`}
            </p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-sm">
              {nombresSinFicha.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
            <p className="mt-2 text-sm">
              Si acaban de entrar, sincroniza el orden de fuerza. Si ya están, revisa
              cómo está escrito el nombre en su ficha.
            </p>
          </Banner>
        )}

        {/* Las DOS fuentes, lado a lado: el orden de fuerza (posiciones y fichas
            nuevas) y el ELO REAL actual (FIDE de clásicas, vía el ranking FACV, que
            a diferencia de fide.com sí se puede descargar desde Vercel). El cron del
            domingo y el del lunes hacen las dos; los botones son para no esperar. */}
        <div className="grid gap-2 sm:grid-cols-2">
          <form action={accionSincronizar} className="space-y-2">
            {/* Esto descarga y parsea una página de la FACV: los segundos que tarda
                tienen que verse, o parece que el botón no ha hecho nada. */}
            <BotonAccion trabajando="Consultando la web de la FACV…" className="w-full">
              Sincronizar con la FACV
            </BotonAccion>
            {/* La salida para un orden nuevo que se parezca mucho al viejo: solo para esta
                pulsación; el cron nunca se salta la comprobación. */}
            <label className="flex items-start gap-2 text-xs text-tinta-suave">
              <input type="checkbox" name="importar_aunque_viejo" className="mt-0.5" />
              <span>
                Importar aunque se parezca al de la temporada pasada (solo si la FACV ya ha
                publicado el orden nuevo)
              </span>
            </label>
          </form>
          <form action={accionEloActual}>
            <BotonAccion
              variante="secundario"
              trabajando="Consultando el ranking FACV…"
              className="w-full"
            >
              Actualizar ELO actual
            </BotonAccion>
          </form>
        </div>

        <details className="group rounded-xl border border-borde bg-tarjeta p-3">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-medium text-tinta">
            Crear una ficha a mano
            <span
              aria-hidden
              className="shrink-0 text-tinta-suave transition-transform group-open:rotate-180"
            >
              ▾
            </span>
          </summary>
          <p className="mt-2 text-sm text-tinta-suave">
            Para el socio que acaba de entrar y <b className="font-semibold">todavía no
            está federado</b>: sin ficha no puede vincular su cuenta. Se coloca por ELO.
          </p>
          <p className="mt-2 text-sm text-tinta-suave">
            Cuando la FACV lo publique, la sincronización semanal{" "}
            <b className="font-semibold">funde esta ficha con la oficial</b>. Si sabes su
            ID FIDE, ponlo.
          </p>
          {/* EL MISMO FORMULARIO QUE USA LA JUNTA en /club/solicitudes. Estaba escrito
              a mano aquí, y al darle acceso a la junta habría quedado duplicado — dos
              copias del mismo formulario acaban validando y avisando distinto. */}
          <div className="mt-3">
            <FormularioFichaManual volverA="/club/admin/orden-fuerza" />
          </div>
        </details>

        {/* ABRIR LA TEMPORADA NUEVA, una vez al año (Interclubs 2027): crea la temporada
            con su id del calendario y trae el orden de fuerza de la FACV en el mismo paso.
            La importación manual de debajo queda como respaldo si la web de la FACV falla. */}
        <AbrirTemporada />

        <details className="group rounded-xl border border-borde bg-tarjeta p-3">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-medium text-tinta">
            Importación manual del orden completo (respaldo)
            <span
              aria-hidden
              className="shrink-0 text-tinta-suave transition-transform group-open:rotate-180"
            >
              ▾
            </span>
          </summary>
          <form action={accion} className="mt-3 flex flex-col gap-3">
            <input name="season" required placeholder="Nombre temporada (ej. Interclubs 2027)"
              className="rounded-xl border border-borde bg-tarjeta p-3 text-tinta" />
            <textarea name="texto" required rows={12}
              placeholder={"1; Apellidos, Nombre; fide_id; feda_id; elo\n2; ..."}
              className="rounded-xl border border-borde bg-tarjeta p-3 font-mono text-xs text-tinta" />
            <BotonAccion variante="solido" trabajando="Importando…">
              Importar
            </BotonAccion>
          </form>
        </details>

        {orden && orden.length > 0 ? (
          // EN DOS COLUMNAS desde lg, como su gemela de socios: 46 filas en una
          // sola columna es la pantalla corriendo hacia abajo sin techo, que es
          // justo lo que la regla de "usar el ancho" vino a quitar.
          <div className="grid grid-cols-1 gap-2 lg:grid-cols-2 lg:gap-x-4">
            {partirEnDos(orden).map((trozo, n) => (
              <ol key={n} className="space-y-2">
                {trozo.map((f) => {
                  const p = f.players as unknown as {
                    nombre: string; apodo: string | null; apodo_solicitado: string | null;
                    elo_fide: number | null; elo_feda: number | null; activo: boolean | null;
                  };
                  // LAS BAJAS SÍ SALEN AQUÍ, Y MARCADAS. Es la excepción a "no las ve
                  // nadie", y a propósito: esta es la pantalla desde la que la junta
                  // llega a una ficha, así que si se ocultaran no habría forma de
                  // reactivar a quien vuelve. Pero sin marca se leían como un socio
                  // más, y a un socio más se le pone el mote y se le convoca.
                  const deBaja = p.activo === false;
                  return (
                    <li key={`${f.numero}-${f.bis_index}`} className={deBaja ? "opacity-60" : ""}>
                      <FilaJugadorOF
                        numero={f.numero}
                        bisIndex={f.bis_index}
                        // EL OFICIAL EN ESTA PANTALLA, no el mote: es la de gestión, y
                        // aquí hace falta ver el nombre con el que la FACV publica a
                        // cada uno para saber a quién le estás poniendo el mote.
                        nombre={p.nombre}
                        derecha={
                          <EditorMote
                            playerId={f.player_id}
                            apodo={p.apodo}
                            apodoSolicitado={p.apodo_solicitado}
                            nombreOficial={p.nombre}
                          />
                        }
                        chips={
                          <>
                            {/* Los DOS ELOs a propósito, que esta es la pantalla de
                                gestión: el real delante ("Actual", clásicas al día) y
                                la foto del documento detrás ("Orden de fuerza") — con
                                sus nombres, que "Oficial" y "FIDE" a secas ya
                                despistaron al propietario una vez. Solo con dato. */}
                            {deBaja && (
                              <span className="rounded-full bg-tarjeta-suave px-2 py-0.5 text-[11px] font-semibold text-tinta-suave ring-1 ring-borde">
                                Ya no está en el club
                              </span>
                            )}
                            {p.elo_fide !== null && <ChipElo valor={p.elo_fide} etiqueta="Actual" />}
                            <ChipElo valor={f.elo_oficial} etiqueta="Orden de fuerza" />
                            {p.elo_feda !== null && <ChipElo valor={p.elo_feda} etiqueta="FEDA" />}
                          </>
                        }
                      />
                    </li>
                  );
                })}
              </ol>
            ))}
          </div>
        ) : null}
      </Contenedor>
    </main>
  );
}
