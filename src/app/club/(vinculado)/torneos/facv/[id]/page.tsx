import { redirect } from "next/navigation";
import { createServerSupabase } from "@/lib/supabase/server";
import { sesionActual } from "@/lib/auth/sesion";
import { Cabecera } from "@/components/ui/Cabecera";
import { Tarjeta } from "@/components/ui/Tarjeta";
import { Banner } from "@/components/ui/Banner";
import { estaEnCurso, formatearRangoFechas, haTerminado } from "@/lib/torneos/fechas";
import { plazasLibres, resumenTransporte, type Estado } from "@/lib/torneos/coches";
import { SelectorAsistencia } from "../SelectorAsistencia";
import { BloqueCoches, type CocheVista } from "@/components/club/BloqueCoches";
import { BorrarTorneo } from "../BorrarTorneo";
import { Contenedor } from "@/components/ui/Contenedor";
import { nombreVisible } from "@/lib/club/nombre-socio";
import { enlaceInfo64, URL_CALENDARIO_FACV } from "@/lib/torneos/enlaces-torneo";
import { EditorFichaTorneo } from "@/components/club/EditorFichaTorneo";
import { BotonCompartir } from "@/components/club/BotonCompartir";
import { enlace, mensajeTorneoFuera } from "@/lib/compartir/mensaje";

type Asistencia = "voy" | "no_voy" | "duda";

export default async function TorneoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createServerSupabase();
  const sesion = await sesionActual();

  const { data: torneo } = await supabase
    .from("tournaments")
    .select(
      "id, nombre, fecha_inicio, fecha_fin, lugar, organizador, hora, ritmo, info_extra, url_bases, url_facv, url_resultados, origen, creado_por"
    )
    .eq("id", id)
    .maybeSingle();
  if (!torneo) redirect("/club/torneos/facv");

  const [{ data: coches }, { data: asientos }, { data: asistencias }, { data: jugadores }] =
    await Promise.all([
      supabase
        .from("cars")
        .select("id, conductor_id, plazas, hora_salida, punto_salida, notas")
        .eq("tournament_id", id)
        .order("created_at"),
      supabase.from("car_seats").select("car_id, player_id").eq("tournament_id", id),
      supabase
        .from("tournament_attendance")
        .select("player_id, estado")
        .eq("tournament_id", id),
      supabase.from("players").select("id, nombre, apodo"),
    ]);

  const nombre = new Map((jugadores ?? []).map((j) => [j.id, nombreVisible(j)]));

  // Mismo estado que consume el módulo de reglas, para no calcular dos veces lo
  // mismo con criterios distintos entre la pantalla y el servidor.
  const estado: Estado = {
    coches: (coches ?? []).map((c) => ({
      id: c.id,
      conductorId: c.conductor_id,
      plazas: c.plazas,
      horaSalida: c.hora_salida,
      puntoSalida: c.punto_salida,
    })),
    asientos: (asientos ?? []).map((a) => ({ cocheId: a.car_id, playerId: a.player_id })),
    asistencias: Object.fromEntries(
      (asistencias ?? []).map((a) => [a.player_id, a.estado as Asistencia])
    ),
  };

  const yo = sesion?.playerId ?? null;
  const miAsistencia = yo ? (estado.asistencias[yo] ?? null) : null;
  const miAsiento = estado.asientos.find((a) => a.playerId === yo);
  const conduzco = estado.coches.some((c) => c.conductorId === yo);

  const vista: CocheVista[] = (coches ?? []).map((c) => {
    const delCoche = estado.asientos.filter((a) => a.cocheId === c.id);
    return {
      id: c.id,
      conductorNombre: nombre.get(c.conductor_id) ?? "Socio",
      esMiCoche: c.conductor_id === yo,
      plazas: c.plazas,
      libres: plazasLibres(
        { id: c.id, conductorId: c.conductor_id, plazas: c.plazas },
        estado.asientos
      ),
      horaSalida: c.hora_salida,
      puntoSalida: c.punto_salida,
      notas: c.notas,
      pasajeros: delCoche.map((a) => nombre.get(a.playerId) ?? "Socio"),
      voyEnEste: miAsiento?.cocheId === c.id,
    };
  });

  const van = Object.entries(estado.asistencias)
    .filter(([, e]) => e === "voy")
    .map(([p]) => nombre.get(p) ?? "Socio")
    .sort();
  const dudan = Object.entries(estado.asistencias)
    .filter(([, e]) => e === "duda")
    .map(([p]) => nombre.get(p) ?? "Socio")
    .sort();

  const resumen = resumenTransporte(estado);
  const terminado = haTerminado(torneo.fecha_fin);
  const enCurso = estaEnCurso(torneo.fecha_inicio, torneo.fecha_fin);

  // Borrar es para deshacer una equivocación, así que solo lo ve quien lo creó (o un
  // admin) y solo en los creados a mano: los del calendario de la FACV los trae la
  // sincronización y volverían con la del fin de semana. El servidor lo comprueba igual.
  const puedeBorrar =
    Boolean(sesion?.esJunta) &&
    torneo.origen === "manual" &&
    (Boolean(sesion?.esAdmin) || torneo.creado_por === sesion?.userId);

  // Rellenar la hora, el ritmo, las bases y la información extra: junta y admin, los
  // mismos que la acción. NO se limita a los creados a mano, al contrario que borrar:
  // los importados de la FACV son justo los que llegan vacíos, porque su calendario no
  // publica nada de eso.
  const puedeEditar = Boolean(sesion?.esJunta);

  // EL MENSAJE PARA EL GRUPO DE WHATSAPP. Lleva cuántos vamos y si queda sitio en
  // algún coche, que es lo que de verdad hace que alguien se apunte — un enlace pelado
  // no lo lee nadie.
  const textoCompartir = mensajeTorneoFuera({
    nombre: torneo.nombre,
    fechas: formatearRangoFechas(torneo.fecha_inicio, torneo.fecha_fin),
    lugar: torneo.lugar,
    hora: torneo.hora,
    van: van.length,
    plazasLibres: vista.reduce((total, c) => total + c.libres, 0),
    url: enlace(`/club/torneos/facv/${torneo.id}`),
  });

  return (
    <main className="min-h-dvh bg-fondo pb-10">
      <Cabecera
        titulo={torneo.nombre}
        subtitulo={formatearRangoFechas(torneo.fecha_inicio, torneo.fecha_fin)}
        volverA="/club/torneos/facv"
        medida="panel"
      />
      <Contenedor medida="panel" className="space-y-4">
        {enCurso && <Banner tipo="ok">Se está jugando ahora mismo.</Banner>}
        {terminado && <Banner tipo="aviso">Este torneo ya ha terminado.</Banner>}

        {/* COMPARTIR ARRIBA Y NO AL FINAL: el gesto es "mira, vamos a esto, ¿te
            apuntas?", y va con el torneo, no detrás de los coches. En uno terminado no
            se enseña — no hay a qué apuntarse. */}
        {!terminado && (
          <BotonCompartir
            texto={textoCompartir}
            titulo={torneo.nombre}
            etiqueta="Compartir el torneo"
          />
        )}

        {/* Dos columnas desde `lg`: a la izquierda el torneo y tu respuesta, que no
            cambian de tamaño; a la derecha quién va y los coches, que es lo que crece
            según se apunta gente. En una sola columna de 720 px el monitor se quedaba
            medio vacío y los coches acababan fuera de pantalla. */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="space-y-4">
        <Tarjeta>
          <dl className="space-y-1.5 text-sm">
            {torneo.lugar && (
              <div className="flex gap-2">
                <dt className="text-tinta-suave">Lugar</dt>
                <dd className="text-tinta">{torneo.lugar}</dd>
              </div>
            )}
            {torneo.hora && (
              <div className="flex gap-2">
                <dt className="text-tinta-suave">Hora</dt>
                <dd className="text-tinta">{torneo.hora}</dd>
              </div>
            )}
            {torneo.ritmo && (
              <div className="flex gap-2">
                <dt className="text-tinta-suave">Ritmo</dt>
                <dd className="text-tinta">{torneo.ritmo}</dd>
              </div>
            )}
            {torneo.organizador && (
              <div className="flex gap-2">
                <dt className="text-tinta-suave">Organiza</dt>
                <dd className="text-tinta">{torneo.organizador}</dd>
              </div>
            )}
          </dl>
          {torneo.info_extra && (
            <p className="mt-3 whitespace-pre-line text-sm text-tinta">{torneo.info_extra}</p>
          )}
          {torneo.url_bases && (
            <p className="mt-3 text-sm">
              <a
                href={torneo.url_bases}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-acento-texto underline"
              >
                Ver las bases del torneo
              </a>
            </p>
          )}

          {/* DÓNDE ESTÁ LA INFORMACIÓN DE ESTE TORNEO.
              LA FACV SÍ TIENE PÁGINA POR TORNEO, y aquí hubo una conclusión equivocada
              que conviene no repetir: se comprobó `calendario_oficial.php` —siete
              columnas, cero enlaces— y se dio el sitio entero por perdido. Pero la
              portada de facv.org embute otro widget cuyas tarjetas enlazan la entrada
              con las bases. Lo encontró el propietario. Ahora esos enlaces los trae la
              sincronización del fin de semana (`url_facv`, `url_resultados`).

              EL ORDEN ES EL DE LO QUE MÁS SIRVE: la página de la FACV con las bases, los
              resultados si el torneo está en marcha, y solo si no hay ninguna de las dos,
              la búsqueda en info64 — que acierta a menudo pero no siempre, porque los
              nombres de las dos fuentes no coinciden. */}
          <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 border-t border-borde pt-3 text-sm">
            {torneo.url_facv && (
              <a
                href={torneo.url_facv}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-acento-texto hover:underline"
              >
                Bases e información en la FACV ↗
              </a>
            )}
            {torneo.url_resultados && (
              <a
                href={torneo.url_resultados}
                target="_blank"
                rel="noopener noreferrer"
                className="text-acento-texto hover:underline"
              >
                Emparejamientos y resultados ↗
              </a>
            )}
            {!torneo.url_facv && !torneo.url_resultados && (
              <a
                href={enlaceInfo64(torneo.nombre)}
                target="_blank"
                rel="noopener noreferrer"
                className="text-acento-texto hover:underline"
              >
                Buscarlo en info64 ↗
              </a>
            )}
            {torneo.origen === "facv" && (
              <a
                href={URL_CALENDARIO_FACV}
                target="_blank"
                rel="noopener noreferrer"
                className="text-tinta-suave hover:underline"
              >
                Calendario de la FACV ↗
              </a>
            )}
          </div>
          {/* Y si no está en ningún sitio, se escribe aquí: esta ficha es el único
              lugar donde esa información puede vivir. */}
          {puedeEditar && (
            <div className="mt-3 border-t border-borde pt-3">
              <EditorFichaTorneo
                tournamentId={torneo.id}
                hora={torneo.hora}
                ritmo={torneo.ritmo}
                infoExtra={torneo.info_extra}
                urlBases={torneo.url_bases}
              />
            </div>
          )}
        </Tarjeta>

        {!terminado && yo && (
          <Tarjeta destacada>
            <p className="mb-2 font-semibold text-tinta">¿Vas a este torneo?</p>
            <SelectorAsistencia tournamentId={torneo.id} valorInicial={miAsistencia} />
          </Tarjeta>
        )}
        </div>

        <div className="space-y-4">
        <section className="space-y-2">
          <h2 className="px-1 text-sm font-semibold uppercase tracking-wide text-tinta-suave">
            Quién va
          </h2>
          <Tarjeta compacta>
            {van.length === 0 && dudan.length === 0 ? (
              <p className="text-sm text-tinta-suave">Todavía no ha dicho nadie que va.</p>
            ) : (
              <div className="space-y-1.5 text-sm">
                {van.length > 0 && (
                  <p className="text-tinta">
                    <span className="text-tinta-suave">✅ Van ({van.length}): </span>
                    {van.join(", ")}
                  </p>
                )}
                {dudan.length > 0 && (
                  <p className="text-tinta">
                    <span className="text-tinta-suave">🤔 En duda ({dudan.length}): </span>
                    {dudan.join(", ")}
                  </p>
                )}
              </div>
            )}
          </Tarjeta>
        </section>

        {!terminado && resumen.faltanPlazas && (
          // "y solo 0 plazas libres" era el caso NORMAL de este aviso —salta cuando no
          // caben todos— y sonaba a error. Sin plazas se dice "ninguna plaza libre".
          <Banner tipo="aviso">
            Hay {resumen.sinPlaza.length}{" "}
            {resumen.sinPlaza.length === 1 ? "persona" : "personas"} sin sitio y{" "}
            {resumen.plazasLibres === 0
              ? "ninguna plaza libre"
              : `solo ${resumen.plazasLibres} ${
                  resumen.plazasLibres === 1 ? "plaza libre" : "plazas libres"
                }`}
            . Hace falta otro coche.
          </Banner>
        )}

        {!terminado && (
          <BloqueCoches
            evento={{ tipo: "torneo", id: torneo.id }}
            coches={vista}
            // Ofrecer coche exige ir al torneo y no estar ya conduciendo ni
            // viajando. La condición se calcula aquí y no en el cliente para que
            // la pantalla y el servidor no puedan discrepar.
            puedoOfrecer={
              !!yo &&
              (miAsistencia === "voy" || miAsistencia === "duda") &&
              !conduzco &&
              !miAsiento
            }
            voyDePasajero={!!miAsiento}
            conduzco={conduzco}
          />
        )}
        </div>
        </div>

        {/* Abajo y sin destacar: es para deshacer una equivocación, no una acción del
            día a día del torneo. */}
        {puedeBorrar && (
          <div className="border-t border-borde pt-3">
            <BorrarTorneo tournamentId={torneo.id} cuantosVan={van.length + dudan.length} />
          </div>
        )}
      </Contenedor>
    </main>
  );
}
