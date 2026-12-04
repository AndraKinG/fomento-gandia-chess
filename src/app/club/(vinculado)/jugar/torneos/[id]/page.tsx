import { redirect } from "next/navigation";
import { veEquiposDePrueba } from "@/lib/club/equipos-de-prueba";
import { createServerSupabase } from "@/lib/supabase/server";
import { sesionActual } from "@/lib/auth/sesion";
import { Cabecera } from "@/components/ui/Cabecera";
import { Tarjeta } from "@/components/ui/Tarjeta";
import { Banner } from "@/components/ui/Banner";
import { clasificar } from "@/lib/club/clasificacion";
import { leerTorneo } from "../datos";
import { GestionTorneo, type RondaVista, type SocioVista } from "./GestionTorneo";
import { TorneoChessPairings } from "@/components/club/TorneoChessPairings";
import { BotonCompartir } from "@/components/club/BotonCompartir";
import { enlace, mensajeTorneoClub } from "@/lib/compartir/mensaje";
import { formatearRangoFechas } from "@/lib/torneos/fechas";
import { Contenedor } from "@/components/ui/Contenedor";
import { nombreVisible } from "@/lib/club/nombre-socio";

/**
 * 60 SEGUNDOS para las acciones de esta página (en esta versión de Next, el tiempo de las
 * acciones lo marca la página). Al cerrar un torneo, el borrador de la crónica se prepara
 * con `after()` DESPUÉS de responder, y redactar con Gemini puede tardar hasta ~40 s (20 s
 * por intento, con un modelo suplente). Con el límite por defecto Vercel cortaba la
 * función a medias y sin dejar rastro: pasó al cerrar el Social Fomento 2026 (2026-12-01).
 */
export const maxDuration = 60;

export default async function TorneoInternoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ronda?: string }>;
}) {
  const [{ id }, { ronda: rondaPedida }] = await Promise.all([params, searchParams]);
  // La ronda que se quiere ver de un torneo de ChessPairings (`?ronda=2`). Cualquier cosa
  // que no sea un número entero positivo se ignora y sale la en curso.
  const ronda = /^\d{1,3}$/.test(rondaPedida ?? "") ? Number(rondaPedida) : undefined;
  const supabase = await createServerSupabase();
  const sesion = await sesionActual();

  const torneo = await leerTorneo(supabase, id);
  if (!torneo) redirect("/club/jugar/torneos");

  // Todos los jugadores activos, para la lista de inscripción.
  const { data: jugadores } = await supabase
    .from("players")
    .select("id, nombre, apodo, de_prueba")
    .eq("activo", true)
    .order("nombre");
  // Las fichas de prueba (0040 y las del ensayo del Interclubs) solo se ofrecen a quien
  // ve las pruebas (admins y fichas de prueba), igual que en la lista de retos. Si ya
  // estaba inscrita, se queda: la lista dice quién está dentro.
  const veDePrueba = veEquiposDePrueba(sesion);

  const nombrePorFicha = new Map<string, string>(
    (jugadores ?? []).map((j) => [j.id, nombreVisible(j)])
  );
  for (const i of torneo.inscritos) nombrePorFicha.set(i.ficha, i.nombre);

  const inscritoPorFicha = new Map(torneo.inscritos.map((i) => [i.ficha, i]));
  const socios: SocioVista[] = (jugadores ?? [])
    .filter((j) => veDePrueba || j.de_prueba !== true || inscritoPorFicha.has(j.id))
    .map((j) => ({
    ficha: j.id,
    nombre: nombreVisible(j),
    inscrito: inscritoPorFicha.has(j.id),
    elo: inscritoPorFicha.get(j.id)?.eloInicial ?? 0,
  }));

  const rondas: RondaVista[] = torneo.rondas.map((r) => ({
    id: r.id,
    numero: r.numero,
    fechaHora: r.fechaHora,
    descansaNombre: r.descansa ? (nombrePorFicha.get(r.descansa) ?? "Socio") : null,
    pares: r.emparejamientos.map((e, i) => ({
      id: r.pares[i]?.id ?? `${r.id}-${i}`,
      mesa: r.pares[i]?.mesa ?? i + 1,
      blancasNombre: nombrePorFicha.get(e.blancas) ?? "Socio",
      negrasNombre: nombrePorFicha.get(e.negras) ?? "Socio",
      resultado: e.resultado,
      // Solo quien jugo la partida puede subir sus jugadas.
      esMia: e.blancas === sesion?.playerId || e.negras === sesion?.playerId,
      gameId: r.pares[i]?.gameId ?? null,
    })),
  }));

  // La clasificación se calcula con el MISMO módulo que usa el emparejador, para
  // que la tabla y los cruces no puedan discrepar sobre quién va primero.
  const tabla = clasificar(torneo.rondas, torneo.inscritos);
  const hayPartidas = torneo.rondas.some((r) =>
    r.emparejamientos.some((e) => e.resultado !== null)
  );

  // Compartirlo sirve para DOS cosas según el momento: mientras admite gente, para que
  // se apunten; una vez empezado, para enseñar cómo va. El mensaje cambia solo.
  const textoCompartir = mensajeTorneoClub({
    nombre: torneo.nombre,
    sistema: torneo.sistema,
    // Formateada, no la fecha cruda de la base: en el mensaje quedaba "📅 2026-10-12".
    fecha: torneo.fechaInicio
      ? formatearRangoFechas(torneo.fechaInicio, torneo.fechaInicio)
      : null,
    inscritos: torneo.inscritos.length,
    abierto: torneo.estado === "inscripcion",
    url: enlace(`/club/jugar/torneos/${torneo.id}`),
  });

  return (
    <main className="min-h-dvh bg-fondo pb-10">
      <Cabecera
        titulo={torneo.nombre}
        subtitulo={`${torneo.sistema === "liguilla" ? "Liguilla" : "Suizo"}${
          torneo.rondasTotales ? ` · ${torneo.rondasTotales} rondas` : ""
        }`}
        volverA="/club/jugar/torneos" medida="panel"
      />
      <Contenedor medida="panel" className="space-y-4">
        {torneo.estado === "terminado" && (
          <Banner tipo="ok">
            Torneo terminado.
            {hayPartidas && tabla.length > 0
              ? ` Gana ${nombrePorFicha.get(tabla[0].ficha) ?? "el primero de la tabla"}.`
              : ""}
          </Banner>
        )}
        {torneo.notas && (
          <Tarjeta compacta>
            <p className="whitespace-pre-line text-sm text-tinta">{torneo.notas}</p>
          </Tarjeta>
        )}

        {/* Un torneo terminado ya no se comparte: no hay a qué apuntarse y la
            clasificación final la ve quien entra. */}
        {torneo.estado !== "terminado" && (
          <BotonCompartir
            texto={textoCompartir}
            titulo={torneo.nombre}
            etiqueta="Compartir el torneo"
          />
        )}

        {/* Rondas y clasificación en paralelo desde `lg`, igual que en el detalle de
            equipo: la tabla es estrecha, y apilada empujaba las rondas fuera de la
            vista además de dejar medio monitor vacío a su lado. */}
        {/* EN UNO DE CHESSPAIRINGS NO HAY REPARTO EN COLUMNAS AQUÍ: las rondas propias
            van vacías, así que la columna ancha se quedaba con una tarjeta de texto y los
            datos de verdad apretados a la derecha. Allí todo va a lo ancho y es el
            componente de ChessPairings el que pone tabla y ronda lado a lado. */}
        <div
          className={
            torneo.organizadoEn === "chesspairings"
              ? "space-y-4"
              : "grid grid-cols-1 gap-4 lg:grid-cols-3"
          }
        >
        <div className="lg:col-span-2">
        <GestionTorneo
          tournamentId={torneo.id}
          estado={torneo.estado}
          sistema={torneo.sistema}
          rondas={rondas}
          rondasTotales={torneo.rondasTotales}
          socios={socios}
          esJunta={Boolean(sesion?.esJunta)}
          // EN UN TORNEO ORGANIZADO FUERA, LAS RONDAS Y LOS RESULTADOS SON SOLO LECTURA
          // (migración 0050): allí emparejan, allí anota el árbitro y allí sale la
          // clasificación. Si desde aquí se pudiera generar una ronda o anotar un
          // resultado habría dos clasificaciones y ninguna forma de saber cuál vale.
          //
          // PERO LAS INSCRIPCIONES SIGUEN SIENDO NUESTRAS, y por eso esto es una prop
          // aparte y no un `esJunta` a false: apuntarse con su ficha y su mote, y que
          // le lleguen los avisos, es justo lo que ChessPairings no tiene.
          organizadoEn={torneo.organizadoEn}
          urlPublica={torneo.urlPublica}
          // Borrar es para deshacer una equivocación: quien lo creó (o un admin) y
          // solo mientras no se haya jugado nada, porque los resultados cuentan para
          // el ELO del club. El servidor lo vuelve a comprobar, con la partida en vivo
          // incluida; esto solo decide si el botón se ofrece.
          puedeBorrar={
            Boolean(sesion?.esJunta) &&
            (Boolean(sesion?.esAdmin) || torneo.creadoPor === sesion?.userId) &&
            !hayPartidas
          }
        />
        </div>

        {/* LA CLASIFICACIÓN DE CHESSPAIRINGS, pintada aquí con nuestros motes. Va en la
            columna de al lado, en el hueco donde en un torneo de la app está la
            clasificación propia: es la misma pregunta, respondida por quien la calcula.
            Si su página no responde, el componente enseña el enlace y no rompe nada. */}
        {torneo.organizadoEn === "chesspairings" && (
          <div className="space-y-4">
            <TorneoChessPairings
              urlPublica={torneo.urlPublica}
              rutaTorneo={`/club/jugar/torneos/${torneo.id}`}
              ronda={ronda}
            />
          </div>
        )}

        {hayPartidas && (
          <section className="space-y-2">
            <h2 className="px-1 text-sm font-semibold uppercase tracking-wide text-tinta-suave">
              Clasificación
            </h2>
            <Tarjeta compacta>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-tinta-suave">
                    <th className="pb-1 pr-2 font-medium">#</th>
                    <th className="pb-1 pr-2 font-medium">Jugador</th>
                    <th className="pb-1 pr-2 text-right font-medium">Pts</th>
                    <th className="pb-1 text-right font-medium" title="Buchholz">
                      Bu
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {tabla.map((f, i) => (
                    <tr key={f.ficha} className="border-t border-borde">
                      <td className="py-1.5 pr-2 text-tinta-suave">{i + 1}</td>
                      <td className="py-1.5 pr-2 text-tinta">
                        {nombrePorFicha.get(f.ficha) ?? "Socio"}
                      </td>
                      <td className="py-1.5 pr-2 text-right font-semibold text-tinta">
                        {f.puntos % 1 === 0 ? f.puntos : f.puntos.toFixed(1)}
                      </td>
                      <td className="py-1.5 text-right text-tinta-suave">
                        {f.buchholz % 1 === 0 ? f.buchholz : f.buchholz.toFixed(1)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-xs text-tinta-suave">
                Desempate: Buchholz y luego victorias.
              </p>
            </Tarjeta>
          </section>
        )}
        </div>
      </Contenedor>
    </main>
  );
}
