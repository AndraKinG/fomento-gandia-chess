import { redirect } from "next/navigation";
import { veEquiposDePrueba } from "@/lib/club/equipos-de-prueba";
import { createServerSupabase } from "@/lib/supabase/server";
import { sesionActual } from "@/lib/auth/sesion";
import { Cabecera } from "@/components/ui/Cabecera";
import { Tarjeta } from "@/components/ui/Tarjeta";
import { Banner } from "@/components/ui/Banner";
import { clasificar, DESEMPATES } from "@/lib/club/clasificacion";
import { leerTorneo, type TorneoInterno } from "../datos";
import { GestionTorneo, type RondaVista, type SocioVista } from "./GestionTorneo";
import { TorneoChessPairings } from "@/components/club/TorneoChessPairings";
import { BotonCompartir } from "@/components/club/BotonCompartir";
import { enlace, mensajeTorneoClub } from "@/lib/compartir/mensaje";
import { formatearRangoFechas } from "@/lib/torneos/fechas";
import { Contenedor } from "@/components/ui/Contenedor";
import { nombreVisible } from "@/lib/club/nombre-socio";
import { createAdminClient } from "@/lib/supabase/admin";
import { loQueDice, marcador, quePuede, textoFirma } from "@/lib/torneos/resultado-jugadores";
import { TuMesa, type TuMesaVista } from "./TuMesa";
import { BotonApuntarme } from "./BotonApuntarme";
import { motivoParaNoApuntarse, mostrarApuntarme } from "@/lib/torneos/autoinscripcion";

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

  const nombreDe = (ficha: string) => nombrePorFicha.get(ficha) ?? "Socio";

  // PETICIONES DE JUGAR EN LA APP (0059) de mis partidas sin resultado: quién la ha pedido.
  // La RLS de `challenges` solo deja ver las propias, que son justo estas.
  const misPares = torneo.rondas.flatMap((r) =>
    r.emparejamientos.flatMap((e, i) =>
      e.resultado === null && (e.blancas === sesion?.playerId || e.negras === sesion?.playerId) && r.pares[i]
        ? [r.pares[i].id]
        : []
    )
  );
  const { data: peticiones } = misPares.length
    ? await supabase
        .from("challenges")
        .select("club_pairing_id, reta_id")
        .in("club_pairing_id", misPares)
        .eq("estado", "pendiente")
    : { data: [] as { club_pairing_id: string; reta_id: string }[] };
  // LAS PARTIDAS EN VIVO de mis cruces ya jugados, para enlazarlas desde la fila.
  const misJugados = torneo.rondas.flatMap((r) =>
    r.emparejamientos.flatMap((e, i) =>
      e.resultado !== null && (e.blancas === sesion?.playerId || e.negras === sesion?.playerId) && r.pares[i]
        ? [r.pares[i].id]
        : []
    )
  );
  const { data: vivas } = misJugados.length
    ? await supabase
        .from("live_games")
        .select("id, club_pairing_id")
        .in("club_pairing_id", misJugados)
        // Solo las TERMINADAS: si la junta puso el resultado a mano con la mesa a medias,
        // allí no hay nada que guardar y vale más "Subir jugadas".
        .not("resultado", "is", null)
    : { data: [] as { id: string; club_pairing_id: string }[] };
  const vivaPorPar = new Map((vivas ?? []).map((v) => [v.club_pairing_id as string, v.id as string]));
  const peticionPorPar = new Map(
    (peticiones ?? []).map((c) => [
      c.club_pairing_id as string,
      c.reta_id === sesion?.playerId ? ("mia" as const) : ("suya" as const),
    ])
  );

  // APUNTARSE UNO MISMO: las MISMAS reglas que usa la acción `apuntarme` para negar. Su
  // ficha está activa si sale en la lista de activos de arriba (la consulta ya filtra).
  const miFicha = sesion?.playerId ?? null;
  const paraApuntarse = {
    miFicha,
    organizadoEn: torneo.organizadoEn,
    estadoTorneo: torneo.estado,
    hayRondas: torneo.rondas.length > 0,
    fichaActiva: (jugadores ?? []).some((j) => j.id === miFicha),
  };
  const apuntarmeVisible = mostrarApuntarme(paraApuntarse);
  const yoInscrito = miFicha !== null && inscritoPorFicha.has(miFicha);
  const esJunta = Boolean(sesion?.esJunta);

  const rondas: RondaVista[] = torneo.rondas.map((r) => ({
    id: r.id,
    numero: r.numero,
    fechaHora: r.fechaHora,
    descansaNombre: r.descansa ? (nombrePorFicha.get(r.descansa) ?? "Socio") : null,
    pares: r.emparejamientos.map((e, i) => {
      const par = r.pares[i];
      // Una propuesta solo cuenta mientras no hay resultado. El trigger de la 0057 la
      // borra al escribirlo, pero no se pinta "sin confirmar" junto a un resultado
      // aunque una fila vieja la conservara.
      const propuesto = e.resultado === null ? (par?.resultadoPropuesto ?? null) : null;
      const esMia = e.blancas === sesion?.playerId || e.negras === sesion?.playerId;
      return {
        id: par?.id ?? `${r.id}-${i}`,
        mesa: par?.mesa ?? i + 1,
        blancasNombre: nombrePorFicha.get(e.blancas) ?? "Socio",
        negrasNombre: nombrePorFicha.get(e.negras) ?? "Socio",
        resultado: e.resultado,
        // Solo quien jugo la partida puede subir sus jugadas.
        esMia,
        gameId: par?.gameId ?? null,
        propuesto,
        // "sin confirmar" y en gris en la fila: distinto de un resultado de verdad,
        // que es lo que cuenta para la clasificación.
        textoPropuesta: propuesto ? `${marcador(propuesto)} · sin confirmar` : null,
        // LA FIRMA A LA VISTA: quién dio el resultado por bueno. Los de antes de la
        // 0057 no tienen firma y no enseñan nada (`textoFirma` devuelve null).
        firmaTexto:
          e.resultado !== null && par
            ? textoFirma(
                { firma: par.firma, firmadoPor: par.firmadoPor, blancasId: e.blancas, negrasId: e.negras },
                nombreDe
              )
            : null,
        // Un jugador de la junta en SU mesa juega como uno más (decisión del
        // propietario): sus botones de junta quedan detrás de "Corregir como junta".
        esJuntaYMia: esJunta && esMia,
        peticion: par ? (peticionPorPar.get(par.id) ?? null) : null,
        liveId: par ? (vivaPorPar.get(par.id) ?? null) : null,
      };
    }),
  }));

  const tuMesa = await calcularTuMesa(torneo, sesion?.playerId ?? null, nombreDe, supabase);

  // La clasificación (con los desempates FIDE) sale de `clasificar`. El emparejador no
  // usa este módulo: saca puntos y colores de lo jugado con `derivarEstado`
  // (`src/lib/club/holandes/estado.ts`), que lee las mismas rondas.
  const tabla = clasificar(torneo.rondas, torneo.inscritos, {
    sistema: torneo.sistema,
    rondasTotales: torneo.rondasTotales,
  });
  const esSuizo = torneo.sistema === "suizo";
  const cifra = (n: number) => (n % 1 === 0 ? String(n) : n.toFixed(1));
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
        {/* TU MESA, ARRIBA DEL TODO: es lo único que tiene que hacer quien juega la
            ronda, y abajo tendría que encontrar su fila entre todas las demás. Solo en
            los torneos de la app: en los de ChessPairings el resultado lo pone allí el
            árbitro. */}
        {torneo.organizadoEn === "app" && tuMesa && (
          // `key` con la mesa: así los avisos de error de una ronda no pasan a la siguiente.
          <TuMesa
            key={"descansa" in tuMesa ? `descansa-${tuMesa.ronda}` : tuMesa.pairingId}
            vista={tuMesa}
          />
        )}
        {/* APUNTARME, solo en los torneos de la app: en los de ChessPairings las
            inscripciones van por sus bases (decisión del 2026-10-07). */}
        {apuntarmeVisible && (
          <BotonApuntarme
            tournamentId={torneo.id}
            inscrito={yoInscrito}
            bloqueado={motivoParaNoApuntarse({ ...paraApuntarse, apuntar: true })}
          />
        )}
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
              {/* Con 4 cifras en movil: columnas fijas y el nombre se corta con
                  puntos suspensivos en vez de empujar el ancho de la pagina. */}
              <table className="w-full table-fixed text-sm">
                <colgroup>
                  <col className="w-6" />
                  <col />
                  <col className="w-10" />
                  {esSuizo ? (
                    <>
                      <col className="w-11" />
                      <col className="w-10" />
                      <col className="w-10" />
                    </>
                  ) : (
                    <>
                      <col className="w-10" />
                      <col className="w-8" />
                    </>
                  )}
                </colgroup>
                <thead>
                  <tr className="text-left text-xs text-tinta-suave">
                    <th className="pb-1 pr-1 font-medium">#</th>
                    <th className="pb-1 pr-2 font-medium">Jugador</th>
                    <th className="pb-1 text-right font-medium" title="Puntos">
                      Pts
                    </th>
                    {esSuizo ? (
                      <>
                        <th className="pb-1 text-right font-medium" title="Buchholz −1 (sin el peor rival)">
                          Bu-1
                        </th>
                        <th className="pb-1 text-right font-medium" title="Buchholz">
                          Bu
                        </th>
                        <th className="pb-1 text-right font-medium" title="Sonneborn-Berger">
                          SB
                        </th>
                      </>
                    ) : (
                      <>
                        <th className="pb-1 text-right font-medium" title="Sonneborn-Berger">
                          SB
                        </th>
                        <th className="pb-1 text-right font-medium" title="Victorias">
                          V
                        </th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {tabla.map((f, i) => (
                    <tr key={f.ficha} className="border-t border-borde">
                      <td className="py-1.5 pr-1 text-tinta-suave">{i + 1}</td>
                      <td className="truncate py-1.5 pr-2 text-tinta">
                        {nombrePorFicha.get(f.ficha) ?? "Socio"}
                      </td>
                      <td className="py-1.5 text-right font-semibold tabular-nums text-tinta">
                        {cifra(f.puntos)}
                      </td>
                      {esSuizo ? (
                        <>
                          <td className="py-1.5 text-right tabular-nums text-tinta-suave">{cifra(f.bhC1)}</td>
                          <td className="py-1.5 text-right tabular-nums text-tinta-suave">{cifra(f.bh)}</td>
                          <td className="py-1.5 text-right tabular-nums text-tinta-suave">{cifra(f.sb)}</td>
                        </>
                      ) : (
                        <>
                          <td className="py-1.5 text-right tabular-nums text-tinta-suave">{cifra(f.sb)}</td>
                          <td className="py-1.5 text-right tabular-nums text-tinta-suave">{f.victorias}</td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-xs text-tinta-suave">{DESEMPATES[torneo.sistema]}</p>
            </Tarjeta>
          </section>
        )}
        </div>
      </Contenedor>
    </main>
  );
}

/**
 * La tarjeta "Tu mesa" de quien mira, o null si no le toca hacer nada.
 *
 * SOLO LA ÚLTIMA RONDA: es la que se está jugando. Una partida vieja sin resultado la
 * pone la junta desde su fila, no una tarjeta que hable de otra ronda.
 *
 * Qué puede hacer lo decide `quePuede`, el MISMO que usan las acciones para negar: si
 * aquí dijera otra cosa, saldrían botones que el servidor rechaza.
 */
async function calcularTuMesa(
  torneo: TorneoInterno,
  miFicha: string | null,
  nombreDe: (ficha: string) => string,
  supabase: Awaited<ReturnType<typeof createServerSupabase>>
): Promise<TuMesaVista | null> {
  const ultima = torneo.rondas[torneo.rondas.length - 1];
  if (!miFicha || !ultima) return null;
  if (torneo.organizadoEn !== "app" || torneo.estado !== "en_curso") return null;

  if (ultima.descansa === miFicha) return { descansa: true, ronda: ultima.numero };

  const i = ultima.emparejamientos.findIndex((e) => e.blancas === miFicha || e.negras === miFicha);
  const e = ultima.emparejamientos[i];
  const par = ultima.pares[i];
  if (!e || !par) return null;

  // Una partida en vivo empezada manda: el resultado lo apuntará ella al terminar. Una
  // mesa abierta SIN jugadas no cuenta (un "Jugar aquí" tocado sin querer): proponer la
  // anula. Si la lectura falla no se enseña la tarjeta: con el dato a medias saldrían
  // botones que quizá el servidor tenga que negar.
  const { data: vivas, error: errorVivas } = await supabase
    .from("live_games")
    .select("club_pairing_id, jugadas")
    .eq("club_pairing_id", par.id)
    .is("resultado", null);
  if (errorVivas) return null;
  const enVivoConJugadas = (vivas ?? []).some(
    (v) => ((v.jugadas as string[] | null) ?? []).length > 0
  );

  const estado = quePuede(
    {
      organizadoEn: torneo.organizadoEn,
      estadoTorneo: torneo.estado,
      blancasId: e.blancas,
      negrasId: e.negras,
      resultado: e.resultado,
      resultadoPropuesto: par.resultadoPropuesto,
      propuestoPor: par.propuestoPor,
      enVivoConJugadas,
    },
    miFicha
  );
  if (estado.tipo === "nada") return null;

  // ¿El rival usa la app? Con la clave de servicio porque la RLS de `profiles` no deja
  // ver los perfiles ajenos. Es una lectura de servidor y al navegador solo llega el
  // sí/no. Si falla, se da por hecho que SÍ la usa: decir "tu resultado cuenta
  // directamente" y que luego quede pendiente sería prometer algo que no pasa.
  const { data: perfiles, error: errorPerfil } = await createAdminClient()
    .from("profiles")
    .select("player_id")
    .in("player_id", [estado.rivalId]);
  const rivalSinCuenta = !errorPerfil && (perfiles ?? []).length === 0;

  const rivalNombre = nombreDe(estado.rivalId);
  return {
    tournamentId: torneo.id,
    ronda: ultima.numero,
    mesa: par.mesa,
    pairingId: par.id,
    color: estado.color,
    rivalNombre,
    rivalSinCuenta,
    estado,
    frase:
      estado.tipo === "responder" ? loQueDice(rivalNombre, estado.propuesto, estado.color) : null,
  };
}
