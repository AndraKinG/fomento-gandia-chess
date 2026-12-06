import Link from "next/link";
import { InstalarApp } from "@/components/InstalarApp";
import { createServerSupabase } from "@/lib/supabase/server";
import { nombreDePila, sesionActual } from "@/lib/auth/sesion";
import { formatearFechaMadrid } from "@/lib/fecha-madrid";
import { calcularMarcador, marcadorPreferido } from "@/lib/marcador";
import { Cabecera } from "@/components/ui/Cabecera";
import { Banner } from "@/components/ui/Banner";
import { EstadoVacio } from "@/components/ui/EstadoVacio";
import { Tarjeta } from "@/components/ui/Tarjeta";
import { TarjetaJornada } from "@/components/ui/TarjetaJornada";
import { Boton } from "@/components/ui/Boton";
import { formatearRangoFechas, hoyISO } from "@/lib/torneos/fechas";
import { Contenedor } from "@/components/ui/Contenedor";
import { nombreDeFila } from "@/lib/club/nombre-socio";
import { equipoVisiblePorId, veEquiposDePrueba } from "@/lib/club/equipos-de-prueba";
import { equiposDePruebaPara } from "@/lib/club/equipos-de-prueba-bd";
import {
  convocatoriaMasProxima,
  jornadasDelSocio,
  textoConvocado,
  type FilaConvocatoria,
} from "@/lib/club/inicio-interclubs";

type Estado = "disponible" | "no_disponible" | "duda";
const ICONOS: Record<Estado, string> = { disponible: "✅", no_disponible: "❌", duda: "🤔" };
const TEXTOS: Record<Estado, string> = {
  disponible: "Puedes jugar", no_disponible: "No puedes jugar", duda: "En duda",
};
const DIEZ_DIAS_MS = 10 * 24 * 60 * 60 * 1000;

const ETIQUETA_ESTADO_INTERNO: Record<string, string> = {
  inscripcion: "Inscripción abierta",
  en_curso: "En juego",
  terminado: "Terminado",
};

function formatearFecha(fechaHoraISO: string | null): string {
  if (!fechaHoraISO || Number.isNaN(new Date(fechaHoraISO).getTime())) return "Sin fecha";
  const dia = formatearFechaMadrid(fechaHoraISO, { weekday: "short", day: "2-digit", month: "short" });
  const hora = formatearFechaMadrid(fechaHoraISO, { hour: "2-digit", minute: "2-digit" });
  return `${dia} · ${hora}`;
}

type Resultado = { resultado: number | string };

/** Equipo embebido en una jornada. Si es de prueba (0055) NO se pide aquí: sale de
 *  `equiposDePruebaPara` por el `team_id`, para que esta pantalla no falle sin la 0055. */
type EquipoEmbebido = { nombre: string; season_id: string } | null;
type JornadaProxima = {
  id: string; team_id: string; ronda: number; fecha_hora: string; rival: string;
  es_local: boolean; sede: string | null; teams: EquipoEmbebido;
};
type JornadaJugada = {
  id: string; team_id: string; ronda: number; fecha_hora: string | null; rival: string; es_local: boolean;
  marcador_propio: number | null; marcador_rival: number | null; teams: EquipoEmbebido;
};
/** Mi tablero en una convocatoria publicada, con su jornada y su equipo. */
type FilaMiTablero = {
  tablero: number;
  lineups: {
    matches: { id: string; team_id: string; fecha_hora: string | null; teams: EquipoEmbebido } | null;
  } | null;
};
type TableroConResultado = { id: string; board_results: Resultado | Resultado[] | null };

/** Un embed de PostgREST es un objeto si la relación es 1:1 y una lista si es
 *  1:N. Esto deja las dos formas en lista para poder recorrerlas igual. */
function comoLista<T>(valor: T | T[] | null | undefined): T[] {
  if (valor == null) return [];
  return Array.isArray(valor) ? valor : [valor];
}

function formatearDia(fechaISO: string | null): string {
  if (!fechaISO || Number.isNaN(new Date(fechaISO).getTime())) return "—";
  return formatearFechaMadrid(fechaISO, { day: "2-digit", month: "short" });
}

/**
 * Título de sección de la home. Un `h2` de verdad, no un párrafo en mayúsculas:
 * es lo que deja saltar de bloque en bloque con un lector de pantalla.
 *
 * El "Ver todo" va PEGADO al título y no empujado al borde derecho. Con el ancho
 * de escritorio, `justify-between` lo mandaba a 700 px del título y dejaba de
 * leerse como parte de él.
 */
function Titulo({ children, enlace }: { children: React.ReactNode; enlace?: string }) {
  return (
    <div className="flex items-baseline gap-3 px-1">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-tinta-suave">
        {children}
      </h2>
      {enlace && (
        <Link
          href={enlace}
          className="shrink-0 text-xs text-acento-texto hover:underline"
        >
          Ver todo →
        </Link>
      )}
    </div>
  );
}

/**
 * Inicio de la zona de socios: el resumen de lo que pasa en el club.
 *
 * QUÉ CUENTA Y POR QUÉ: la idea del propietario es que aquí se vea de un vistazo
 * "las cosas que pasan" sin entrar en cada sección — la próxima jornada de
 * Interclubs y si has contestado, el último resultado, el torneo del club que
 * esté vivo, a qué torneos de fuera va gente y las últimas partidas subidas. Cada
 * bloque desaparece si no tiene nada que contar, así que en temporada muerta la
 * pantalla se queda corta en vez de llenarse de huecos vacíos.
 *
 * QUÉ NO CUENTA: el ranking de ELO del club. Calcularlo obliga a recorrer todas
 * las partidas de todos los torneos internos (`leerRanking`), y eso son cuatro
 * consultas más en la pantalla más visitada de la app. Está a un toque, en Torneos
 * → Del club.
 *
 * LAS CONSULTAS VAN EN DOS TANDAS, no en fila. Esta pantalla necesitaba diez
 * viajes a Supabase uno detrás de otro, y no pintaba nada hasta el último. Ahora
 * la espera de cada tanda es la de su consulta más lenta y no la suma de todas.
 * La primera tanda es lo que solo depende de quién eres; la segunda, lo que
 * necesita un id que sale de la primera.
 */
export default async function Home() {
  const supabase = await createServerSupabase();
  // `sesionActual()` está memoizada por petición y el layout ya la ha llamado, así
  // que esto no cuesta ningún viaje: sale gratis el usuario, el email y la ficha,
  // que antes eran dos consultas propias de esta pantalla.
  const sesion = await sesionActual();
  const playerId = sesion?.playerId ?? null;
  const nombre = nombreDePila(sesion?.nombre ?? null);
  // Los equipos de prueba (0055) solo los ven las fichas de prueba y los admins.
  const veDePrueba = veEquiposDePrueba(sesion);

  const ahora = new Date();
  const ahoraISO = ahora.toISOString();
  const dentroVentanaISO = new Date(ahora.getTime() + DIEZ_DIAS_MS).toISOString();
  const hoy = hoyISO();

  /**
   * A qué torneos de fuera va alguien del club.
   *
   * LA PORTADA VA POR GENTE, NO POR LA MARCA "DE INTERÉS" (decisión del propietario,
   * 2026-08-13): "no quiero que salgan en inicio cuando estén destacados; deberían
   * salir cuando alguien pone que va o está en duda". La marca sigue teniendo su
   * trabajo en la sección Torneos, donde decide qué se enseña de los 147 del
   * calendario sin desplegar la lista entera; aquí lo que manda es que haya alguien.
   *
   * Va ANTES del bloque en paralelo porque el resto depende de estos ids. Es la tabla
   * más pequeña de la app y solo se piden dos columnas, así que el viaje de más no se
   * nota — y a cambio la consulta de torneos trae tres filas en vez de las cien que
   * quedan por jugar del calendario.
   */
  const { data: apuntados } = await supabase
    .from("tournament_attendance")
    .select("tournament_id, estado")
    .in("estado", ["voy", "duda"]);
  const idsConGente = [
    ...new Set((apuntados ?? []).map((a) => a.tournament_id as string)),
  ];

  // Cuántos van y cuántos dudan, por torneo. La tarjeta lo dice: si el torneo está en
  // la portada es porque hay gente, así que callarse cuánta deja al socio sin el dato
  // que explica por qué lo está viendo.
  const gentePorTorneo = new Map<string, { van: number; dudan: number }>();
  for (const a of apuntados ?? []) {
    const id = a.tournament_id as string;
    const cuenta = gentePorTorneo.get(id) ?? { van: 0, dudan: 0 };
    if (a.estado === "voy") cuenta.van++;
    else cuenta.dudan++;
    gentePorTorneo.set(id, cuenta);
  }

  const [
    { data: pendientes },
    { data: proximas },
    { data: jugadas },
    { data: torneosProximos },
    { data: misOrdenes },
    { data: misTableros },
    { data: internos },
    { data: ultimasPartidas },
    equiposDePrueba,
  ] = await Promise.all([
    // Solo si no hay ficha: al vinculado ya no le sirve de nada saber si tiene
    // una solicitud pendiente, y era una consulta para todo el club cada vez que
    // alguien abría la app.
    playerId
      ? Promise.resolve({ data: [] as { id: string }[] })
      : supabase
          .from("link_requests")
          .select("id")
          .eq("user_id", sesion!.userId)
          .eq("status", "pendiente")
          .limit(1),
    // Las jornadas que quedan, y no solo la primera: de aquí salen la próxima de MIS
    // equipos y el contador de disponibilidad (ver `jornadasDelSocio`). Una temporada
    // entera son ~33 jornadas (11 rondas × 3 equipos), así que 60 las cubre todas.
    // Los equipos de prueba se quitan en código con `equipoVisiblePorId`.
    supabase
      .from("matches")
      .select("id, team_id, ronda, fecha_hora, rival, es_local, sede, teams(nombre, season_id)")
      .eq("estado", "pendiente")
      .gte("fecha_hora", ahoraISO)
      .order("fecha_hora")
      .limit(60),
    // La última jornada jugada, para el marcador. Es lo primero que pregunta
    // cualquiera el lunes siguiente y no estaba en ningún sitio de la home.
    // Se piden unas pocas por si las últimas son de un equipo de prueba.
    supabase
      .from("matches")
      .select("id, team_id, ronda, fecha_hora, rival, es_local, marcador_propio, marcador_rival, teams(nombre, season_id)")
      .eq("estado", "jugado")
      .order("fecha_hora", { ascending: false })
      .limit(5),
    // Próximos torneos a los que va el club. El Interclubs duerme de abril a
    // enero, así que fuera de esa ventana esto es lo único que la app tiene que
    // contar: sin ello, la home queda vacía media temporada.
    //
    // Solo los que tienen a alguien apuntado (ver `idsConGente` arriba). El UUID de
    // relleno es para cuando no hay nadie en ningún torneo: un `in.()` vacío rompe el
    // análisis de PostgREST, y lo que se quiere ahí es una lista vacía, no un error.
    supabase
      .from("tournaments")
      .select("id, nombre, fecha_inicio, fecha_fin, lugar")
      .in(
        "id",
        idsConGente.length > 0 ? idsConGente : ["00000000-0000-0000-0000-000000000000"]
      )
      .gte("fecha_fin", hoy)
      .order("fecha_inicio")
      .limit(3),
    // En qué temporadas está el socio en el orden de fuerza: sus equipos son los de
    // esas temporadas (ver `src/lib/club/inicio-interclubs.ts`).
    playerId
      ? supabase.from("force_order").select("season_id").eq("player_id", playerId)
      : Promise.resolve({ data: [] as { season_id: string }[] }),
    // Mis tableros en convocatorias PUBLICADAS, para "Estás convocado". La RLS solo
    // deja leer los tableros de las publicadas; el filtro lo dice igual por claridad.
    // La futura más cercana se elige en código (`convocatoriaMasProxima`).
    playerId
      ? supabase
          .from("lineup_boards")
          .select("tablero, lineups!inner(estado, matches(id, team_id, fecha_hora, teams(nombre, season_id)))")
          .eq("player_id", playerId)
          .eq("lineups.estado", "publicada")
      : Promise.resolve({ data: [] as FilaMiTablero[] }),
    // Torneos internos vivos. Los terminados no se cuelan aquí: para eso está la
    // sección. Se piden tres y se elige en código el que se enseña, porque
    // el criterio es "en juego antes que abierto a inscripción" y ordenar por la
    // columna `estado` solo lo cumpliría por casualidad alfabética.
    supabase
      .from("club_tournaments")
      .select("id, nombre, sistema, estado, rondas_totales, fecha_inicio, organizado_en")
      .in("estado", ["en_curso", "inscripcion"])
      .order("created_at", { ascending: false })
      .limit(3),
    // Últimas partidas del repositorio compartido, para que se vea que está vivo.
    supabase
      .from("games")
      .select("id, fecha, rival_nombre, resultado, color, players(nombre, apodo)")
      .order("created_at", { ascending: false })
      .limit(4),
    // Qué equipos son de prueba (0055), leído aparte (ver `EquiposDePrueba`). A quien
    // los ve no se le pregunta.
    equiposDePruebaPara(supabase, veDePrueba),
  ]);

  const pendiente = (pendientes ?? []).length > 0;

  // LA JORNADA DE MIS EQUIPOS (spec 2026-12-03, punto 7): las de los equipos de las
  // temporadas en cuyo orden de fuerza estoy; si no estoy en ninguno (o mis equipos no
  // juegan ya), las del club. Sin las de equipos de prueba, salvo para quien los ve.
  const proximasVisibles = ((proximas ?? []) as unknown as JornadaProxima[]).filter((j) =>
    equipoVisiblePorId(j.team_id, equiposDePrueba, veDePrueba)
  );
  const misTemporadas = new Set((misOrdenes ?? []).map((o) => o.season_id as string));
  const misEquipos = new Set(
    proximasVisibles
      .filter((j) => j.teams && misTemporadas.has(j.teams.season_id))
      .map((j) => j.team_id)
  );
  const misJornadas = jornadasDelSocio(proximasVisibles, misEquipos);
  const proxima = misJornadas[0];
  const jugada = ((jugadas ?? []) as unknown as JornadaJugada[]).find((j) =>
    equipoVisiblePorId(j.team_id, equiposDePrueba, veDePrueba)
  );

  // "Estás convocado": la convocatoria publicada más cercana que aún no ha empezado.
  const convocado = convocatoriaMasProxima(
    ((misTableros ?? []) as unknown as FilaMiTablero[]).flatMap((f): FilaConvocatoria[] => {
      const partido = f.lineups?.matches;
      if (!partido) return [];
      return [{
        matchId: partido.id,
        fechaHora: partido.fecha_hora,
        tablero: f.tablero,
        equipo: partido.teams?.nombre ?? "Equipo",
        // "De prueba" también si no se sabe cuáles lo son: así no se le enseña.
        de_prueba: !equipoVisiblePorId(partido.team_id, equiposDePrueba, false),
      }];
    }),
    ahoraISO,
    veDePrueba
  );

  /**
   * ARRANQUE EN FRÍO: si NADIE va a ningún torneo, se enseñan los tres siguientes del
   * calendario igualmente.
   *
   * NO CONTRADICE LA DECISIÓN DE ARRIBA ("que salgan cuando alguien pone que va"), la
   * completa: esa regla decide QUÉ torneos destacar cuando hay de dónde elegir, y aquí
   * no hay nada que elegir. Sin esto, el día que la app se abre al club —con la lista
   * de asistencia entera a cero— la portada no menciona ni uno de los 39 torneos que
   * vienen; nadie se entera de que existen, así que nadie dice que va, así que siguen
   * sin salir. Se muerde la cola justo el día que más importa.
   *
   * SOLO EN EL CASO VACÍO, y por eso la consulta va aquí y no arriba: en cuanto alguien
   * se apunta a algo, manda la regla de siempre y esto no se ejecuta.
   */
  const nadieApuntado = (torneosProximos ?? []).length === 0;
  const { data: torneosDelCalendario } = nadieApuntado
    ? await supabase
        .from("tournaments")
        .select("id, nombre, fecha_inicio, fecha_fin, lugar")
        .gte("fecha_fin", hoy)
        .order("fecha_inicio")
        .limit(3)
    : { data: null };
  const torneosAEnsenar = nadieApuntado ? (torneosDelCalendario ?? []) : (torneosProximos ?? []);

  const idsTorneos = (torneosProximos ?? []).map((t) => t.id);
  // El contador de disponibilidad: las jornadas de los próximos diez días, de las
  // mismas que la próxima (mis equipos o, si no, el club). Solo con ficha.
  const idsVentana = playerId
    ? misJornadas
        .filter((j) => new Date(j.fecha_hora).getTime() < new Date(dentroVentanaISO).getTime())
        .map((j) => j.id)
    : [];
  const internoVivo =
    (internos ?? []).find((t) => t.estado === "en_curso") ?? (internos ?? [])[0];

  const [
    { data: misAsistencias },
    miDisponibilidad,
    { data: misDisponibilidades },
    { data: convocatoria },
    { data: actaHome },
    { data: miInscripcion },
    { data: rondasInterno },
    { count: totalSocios },
  ] = await Promise.all([
    playerId && idsTorneos.length > 0
      ? supabase
          .from("tournament_attendance")
          .select("tournament_id, estado")
          .eq("player_id", playerId)
          .in("tournament_id", idsTorneos)
      : Promise.resolve({ data: [] as { tournament_id: string; estado: string }[] }),
    playerId && proxima
      ? supabase
          .from("availability")
          .select("estado")
          .eq("match_id", proxima.id)
          .eq("player_id", playerId)
          .maybeSingle()
          .then((r) => r.data)
      : Promise.resolve(null),
    playerId && idsVentana.length > 0
      ? supabase
          .from("availability")
          .select("match_id, estado")
          .eq("player_id", playerId)
          .in("match_id", idsVentana)
      : Promise.resolve({ data: [] as { match_id: string; estado: string }[] }),
    // Los resultados por tablero de la jornada jugada, anidados en una sola
    // consulta. Hacen falta porque `marcador_propio`/`marcador_rival` los rellena
    // solo la sync de la FACV: si el capitán anotó tablero a tablero, esas
    // columnas están vacías y sin esto la tarjeta diría "jugado" sin marcador.
    jugada
      ? supabase
          .from("lineups")
          .select("match_id, lineup_boards(id, board_results(resultado))")
          .eq("estado", "publicada")
          .eq("match_id", jugada.id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    // El acta oficial de esa jornada: es la que decide el marcador cuando el capitán
    // no anotó por tablero, que es el caso de las 31 jornadas de 2026.
    jugada
      ? supabase
          .from("match_boards")
          .select("resultado")
          .eq("match_id", jugada.id)
      : Promise.resolve({ data: [] as { resultado: string | null }[] }),
    playerId && internoVivo
      ? supabase
          .from("club_tournament_players")
          .select("player_id")
          .eq("tournament_id", internoVivo.id)
          .eq("player_id", playerId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    internoVivo
      ? supabase
          .from("club_rounds")
          .select("numero")
          .eq("tournament_id", internoVivo.id)
          .order("numero", { ascending: false })
          .limit(1)
      : Promise.resolve({ data: [] as { numero: number }[] }),
    // Cuántos socios hay, para la tarjeta de "Socios del club". `head: true` así que no
    // trae filas: es solo el número.
    supabase
      .from("players")
      .select("id", { count: "exact", head: true })
      .eq("activo", true)
      .eq("de_prueba", false)
      .eq("invitado", false), // sin invitados (0061): no son del club
  ]);

  const asistenciaPorTorneo = new Map(
    (misAsistencias ?? []).map((a) => [a.tournament_id, a.estado as string])
  );
  const miEstado = (miDisponibilidad?.estado as Estado | undefined) ?? null;
  const respondidas = new Set((misDisponibilidades ?? []).map((d) => d.match_id));
  const faltaDisponibilidad = idsVentana.some((id) => !respondidas.has(id));

  const filasActaHome = (actaHome ?? []) as unknown as { resultado: string | null }[];

  // Marcador de la jornada jugada, con la precedencia compartida de la app: los
  // tableros del capitán primero, después el acta oficial y la sync de la FACV al final.
  //
  // `board_results` llega como OBJETO, no como lista: su clave ajena es también
  // su clave primaria, así que PostgREST lo trata como relación 1:1. Se normaliza
  // en vez de dar por hecha una de las dos formas, porque si algún día deja de ser
  // 1:1 el marcador se quedaría en blanco sin que nada fallara.
  const tableros = comoLista(
    convocatoria?.lineup_boards as unknown as TableroConResultado | TableroConResultado[] | null
  );
  const resultadosTablero = tableros
    .flatMap((t) => comoLista(t.board_results))
    .map((r) => Number(r.resultado))
    .filter((n) => !Number.isNaN(n));
  const marcador = jugada
    ? marcadorPreferido({
        boardsMarcador:
          tableros.length > 0
            ? calcularMarcador(resultadosTablero, tableros.length)
            : null,
        actaMarcador: calcularMarcador(
          filasActaHome
            .filter((f) => f.resultado !== null)
            .map((f) => Number(f.resultado)),
          filasActaHome.length
        ),
        marcadorPropio: jugada.marcador_propio,
        marcadorRival: jugada.marcador_rival,
      })
    : null;

  const rondaActual = (rondasInterno ?? [])[0]?.numero ?? 0;
  const estoyInscrito = Boolean(miInscripcion);

  return (
    <main className="min-h-dvh bg-fondo pb-10">
      {/* Saludo por el nombre de pila, no por el correo: el club ya está escrito
          en la barra lateral y en el escudo, y un correo como saludo queda frío.
          Si todavía no hay ficha vinculada no hay nombre, y entonces el título
          vuelve a ser el del club. */}
      <Cabecera
        titulo={nombre ? `Hola, ${nombre}` : "Fomento de Gandia"}
        subtitulo="Esto es lo que pasa en el club"
        medida="panel"
      />
      <Contenedor medida="panel" className="space-y-4">
        {/* INSTALAR LA APP, en Inicio: es donde aterriza un socio nuevo, y a
            Perfil no va a entrar el primer día. Se esconde solo en cuanto está
            instalada, así que no molesta a nadie dos veces. */}
        <InstalarApp />
        {!playerId && !pendiente && (
          <Banner tipo="aviso">
            Aún no estás vinculado a tu ficha del club →{" "}
            <Link href="/club/vincular" className="font-semibold underline">
              hazlo aquí
            </Link>
          </Banner>
        )}
        {!playerId && pendiente && (
          <Banner tipo="ok">Solicitud de vinculación pendiente de aprobación.</Banner>
        )}
        {faltaDisponibilidad && (
          <Banner tipo="aviso">
            <p className="mb-2">Tienes jornadas próximas sin responder tu disponibilidad.</p>
            <Boton variante="secundario" href="/club/disponibilidad" className="text-sm">
              Marcar disponibilidad
            </Boton>
          </Banner>
        )}

        {/* Dos columnas IGUALES en escritorio. Con 2/1 la derecha se quedaba con
            una tarjeta suelta y un hueco enorme debajo, porque fuera de temporada
            no hay torneo interno ni partidas nuevas que contar. A mitades el peso
            se reparte y el hueco no se acumula en un solo lado. En móvil se apilan
            en este mismo orden. */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-4">
            <section className="space-y-2">
              <Titulo enlace="/club/equipos">Interclubs</Titulo>
              {convocado && (
                <Link href={`/club/jornadas/${convocado.matchId}`} className="block">
                  <Tarjeta destacada>
                    <p className="font-semibold text-tinta">
                      {textoConvocado({
                        equipo: convocado.equipo,
                        tablero: convocado.tablero,
                        fechaTexto: formatearFecha(convocado.fechaHora),
                      })}
                    </p>
                  </Tarjeta>
                </Link>
              )}
              {proxima ? (
                <Link href={`/club/jornadas/${proxima.id}`} className="block">
                  <TarjetaJornada
                    equipo={proxima.teams?.nombre ?? "Equipo"}
                    rival={proxima.rival}
                    fechaTexto={formatearFecha(proxima.fecha_hora)}
                    esLocal={proxima.es_local}
                    sede={proxima.sede ?? undefined}
                    extra={
                      <>
                        <span className="inline-flex items-center gap-1 rounded-full bg-tarjeta-suave px-2.5 py-0.5 text-xs font-medium text-acento-texto ring-1 ring-borde-acento">
                          Ronda {proxima.ronda}
                        </span>
                        {playerId && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-tarjeta-suave px-2.5 py-0.5 text-xs font-medium text-acento-texto ring-1 ring-borde-acento">
                            {miEstado ? `${ICONOS[miEstado]} ${TEXTOS[miEstado]}` : "Sin responder aún"}
                          </span>
                        )}
                      </>
                    }
                  />
                </Link>
              ) : (
                // Dentro de una tarjeta: suelto se quedaba flotando en medio de la
                // columna, sin nada que dijera dónde empieza y acaba el bloque.
                <Tarjeta>
                  <EstadoVacio
                    icono="♟"
                    titulo="Aún no hay jornadas"
                    detalle="Aquí verás tu próxima jornada"
                  />
                </Tarjeta>
              )}

              {jugada && (
                <Link href={`/club/jornadas/${jugada.id}`} className="block">
                  <Tarjeta className="flex items-center justify-between gap-3 transition hover:border-borde-acento">
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold uppercase tracking-wide text-tinta-suave">
                        Último resultado · {jugada.teams?.nombre ?? "Equipo"}
                      </p>
                      <p className="truncate font-semibold text-tinta">
                        {jugada.es_local ? "vs" : "@"} {jugada.rival}
                      </p>
                      <p className="text-sm text-tinta-suave">
                        Ronda {jugada.ronda} · {formatearDia(jugada.fecha_hora)}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-2xl font-bold tabular-nums text-tinta">
                        {marcador ? marcador.texto : "—"}
                      </p>
                      {marcador?.parcial && (
                        <p className="text-xs text-tinta-suave">Parcial</p>
                      )}
                    </div>
                  </Tarjeta>
                </Link>
              )}
            </section>

            {torneosAEnsenar.length > 0 && (
              <section className="space-y-2">
                <Titulo enlace="/club/torneos/facv">Próximos torneos</Titulo>
                {/* CUANDO NO VA NADIE, se dice qué son y qué se espera del socio: sin
                    esta línea, la lista parece "torneos a los que vamos" y quien la mire
                    dará por hecho que ya está todo decidido. */}
                {nadieApuntado && (
                  <p className="px-1 text-xs text-tinta-suave">
                    Del calendario de la FACV. Di si vas y aparecerá para todos.
                  </p>
                )}
                <ul className="space-y-2">
                  {torneosAEnsenar.map((t) => {
                    const estado = asistenciaPorTorneo.get(t.id);
                    const gente = gentePorTorneo.get(t.id);
                    // "2 van" manda sobre "1 en duda": si hay alguien decidido, es lo
                    // que interesa saber. Solo se dicen las dudas cuando no va nadie
                    // todavía, que es el caso en el que hacen falta.
                    const cuantos =
                      gente && gente.van > 0
                        ? `${gente.van} ${gente.van === 1 ? "va" : "van"}`
                        : gente && gente.dudan > 0
                          ? `${gente.dudan} en duda`
                          : null;
                    return (
                      <li key={t.id}>
                        <Link href={`/club/torneos/facv/${t.id}`} className="block">
                          <Tarjeta
                            compacta
                            className="flex items-center justify-between gap-3 transition hover:border-borde-acento"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-tinta">{t.nombre}</p>
                              <p className="text-sm text-tinta-suave">
                                {formatearRangoFechas(t.fecha_inicio, t.fecha_fin)}
                                {t.lugar ? ` · ${t.lugar}` : ""}
                                {cuantos ? ` · ${cuantos}` : ""}
                              </p>
                            </div>
                            <span className="shrink-0 text-xs text-tinta-suave">
                              {estado === "voy"
                                ? "✅ Vas"
                                : estado === "no_voy"
                                  ? "❌ No vas"
                                  : estado === "duda"
                                    ? "🤔 Duda"
                                    : "¿Vas?"}
                            </span>
                          </Tarjeta>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
          </div>

          <div className="space-y-4">
            {/* LA PUERTA A LOS SOCIOS, EN INICIO (propietario, 2026-08-26). Antes la
                única lista de jugadores estaba dentro de Interclubs, y era el orden de
                fuerza: un documento congelado de la FACV donde quien entra tarde no
                aparece. Así que había socios a cuya ficha no se podía llegar por
                ninguna parte. */}
            <section className="space-y-2">
              <Titulo enlace="/club/socios">Socios del club</Titulo>
              <Link href="/club/socios" className="block">
                <Tarjeta compacta className="transition hover:border-borde-acento">
                  <p className="font-semibold text-tinta">
                    {totalSocios ? `${totalSocios} socios` : "Los socios del club"}
                  </p>
                  <p className="text-sm text-tinta-suave">
                    Su ELO, sus partidas y su ficha.
                  </p>
                </Tarjeta>
              </Link>
            </section>

            <section className="space-y-2">
              <Titulo enlace="/club/jugar/torneos">Torneos del club</Titulo>
              {internoVivo ? (
                <Link href={`/club/jugar/torneos/${internoVivo.id}`} className="block">
                  <Tarjeta
                    destacada={internoVivo.estado === "en_curso"}
                    className="transition hover:border-borde-acento"
                  >
                    <p className="text-[11px] font-bold uppercase tracking-wide text-acento-texto">
                      {ETIQUETA_ESTADO_INTERNO[internoVivo.estado]}
                    </p>
                    <p className="mt-1 font-semibold text-tinta">{internoVivo.nombre}</p>
                    <p className="text-sm text-tinta-suave">
                      {internoVivo.sistema === "liguilla" ? "Liguilla" : "Suizo"}
                      {internoVivo.estado === "en_curso" && rondaActual > 0
                        ? ` · Ronda ${rondaActual}${
                            internoVivo.rondas_totales ? ` de ${internoVivo.rondas_totales}` : ""
                          }`
                        : ""}
                    </p>
                    {/* EN LOS DE FUERA NO SE DICE SI JUEGAS O NO: quien se apunta lo
                        hace en ChessPairings, y nuestra lista de inscritos está vacía a
                        propósito. "No juegas este" le saldría a todo el mundo, incluidos
                        los que están jugando. */}
                    {playerId && internoVivo.organizado_en !== "chesspairings" && (
                      <p className="mt-2 text-sm font-medium text-acento-texto">
                        {estoyInscrito
                          ? "✅ Estás dentro"
                          : internoVivo.estado === "inscripcion"
                            ? "Apúntate →"
                            : "No juegas este"}
                      </p>
                    )}
                  </Tarjeta>
                </Link>
              ) : (
                <Tarjeta compacta>
                  <p className="text-sm text-tinta-suave">
                    No hay ningún torneo del club en marcha.
                  </p>
                  {/* Aquí había un enlace al ranking de ELO del club. Fuera desde el
                      2026-08-13: el ELO interno se apagó para no confundirlo con el de
                      la FACV (ver `jugar/torneos/ranking/page.tsx`). Se enlaza la lista
                      de torneos, que es lo que de verdad se puede hacer desde aquí. */}
                  <Link
                    href="/club/jugar/torneos"
                    className="mt-2 inline-block text-sm text-acento-texto underline"
                  >
                    Ver los torneos del club
                  </Link>
                </Tarjeta>
              )}
            </section>

            {(ultimasPartidas ?? []).length > 0 && (
              <section className="space-y-2">
                <Titulo enlace="/club/partidas">Últimas partidas</Titulo>
                <ul className="space-y-2">
                  {(ultimasPartidas ?? []).map((p) => {
                    const duenio =
                      nombreDeFila(p.players);
                    return (
                      <li key={p.id}>
                        <Link href={`/club/partidas/${p.id}`} className="block">
                          <Tarjeta
                            compacta
                            className="flex items-center justify-between gap-2 transition hover:border-borde-acento"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-sm text-tinta">
                                <span className="font-semibold">{duenio}</span>
                                <span className="text-tinta-suave"> vs </span>
                                {p.rival_nombre}
                              </p>
                              <p className="text-xs text-tinta-suave">
                                {formatearDia(p.fecha)} · {p.color === "blancas" ? "♔" : "♚"}
                              </p>
                            </div>
                            <span className="shrink-0 text-sm font-semibold tabular-nums text-tinta">
                              {p.resultado === "1" ? "1" : p.resultado === "0" ? "0" : "½"}
                            </span>
                          </Tarjeta>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
          </div>
        </div>
      </Contenedor>
    </main>
  );
}
