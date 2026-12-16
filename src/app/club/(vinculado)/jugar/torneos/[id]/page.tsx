import { redirect } from "next/navigation";
import Link from "next/link";
import { veEquiposDePrueba } from "@/lib/club/equipos-de-prueba";
import { createServerSupabase } from "@/lib/supabase/server";
import { sesionActual } from "@/lib/auth/sesion";
import { entraEnElClub } from "@/lib/auth/vinculado";
import { Cabecera } from "@/components/ui/Cabecera";
import { Tarjeta } from "@/components/ui/Tarjeta";
import { Banner } from "@/components/ui/Banner";
import { clasificar, DESEMPATES, inscritosTrasRonda } from "@/lib/club/clasificacion";
import { reglaDelTorneo, situaciones, valoresDeDescansos, type Situacion } from "@/lib/club/situacion";
import { leerTorneo, type TorneoInterno } from "../datos";
import { GestionTorneo, type CambioManualVista, type RondaVista, type SocioVista } from "./GestionTorneo";
import { TusAusencias } from "./TusAusencias";
import { AusenciasJunta } from "./AusenciasJunta";
import {
  ClasificacionChessPairings,
  RondaChessPairings,
  cargarChessPairings,
} from "@/components/club/TorneoChessPairings";
import { BotonCompartir } from "@/components/club/BotonCompartir";
import { enlace, mensajeTorneoClub } from "@/lib/compartir/mensaje";
import { formatearRangoFechas } from "@/lib/torneos/fechas";
import { Contenedor } from "@/components/ui/Contenedor";
import { nombreVisible } from "@/lib/club/nombre-socio";
import { createAdminClient } from "@/lib/supabase/admin";
import { loQueDice, marcador, quePuede, textoFirma } from "@/lib/torneos/resultado-jugadores";
import { TuMesa, type TuMesaVista } from "./TuMesa";
import type { ParejaVista } from "./GestionParejas";
import {
  DESEMPATES_PAREJAS,
  clasificarParejas,
  encuentrosDeRonda,
  mapaDeParejas,
  parejasListas,
  type ParejaCompleta,
} from "@/lib/club/parejas";
import { BotonApuntarme } from "./BotonApuntarme";
import { modalidadDeCadencia, NOMBRE_MODALIDAD, type Modalidad } from "@/lib/club/modalidad";
import { ordenInicial } from "@/lib/club/siembra";
import { leerFuerzaParaSiembra } from "../siembra-bd";
import { motivoParaNoApuntarse, mostrarApuntarme } from "@/lib/torneos/autoinscripcion";
import { EditorUrlPublica } from "@/components/club/EditorUrlPublica";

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
  // La ronda que se quiere ver (`?ronda=2`): en uno de ChessPairings, sus emparejamientos;
  // en uno de la app, la ronda y la clasificación TRAS ella. Cualquier cosa que no sea un
  // número entero positivo se ignora y sale la en curso.
  const ronda = /^\d{1,3}$/.test(rondaPedida ?? "") ? Number(rondaPedida) : undefined;
  // Comprobación propia y no solo la del layout de (vinculado): esta página lee con la
  // clave de servicio, y en Next 16 un layout no impide que la página se ejecute ni
  // que salga en el payload RSC (docs/decisiones.md).
  const sesion = await sesionActual();
  if (!entraEnElClub(sesion)) redirect("/club/vincular");
  const supabase = await createServerSupabase();

  // A LA VEZ (auditoría del 2026-12-07): los jugadores no dependen del torneo, así que
  // no esperan a que se lea. `leerTorneo` sigue siendo la que manda: si falla, redirige.
  const [torneo, { data: jugadores }] = await Promise.all([
    leerTorneo(supabase, id),
    // Todos los jugadores activos, para la lista de inscripción.
    supabase
      .from("players")
      .select("id, nombre, apodo, de_prueba, invitado")
      .eq("activo", true)
      .order("nombre"),
  ]);
  if (!torneo) redirect("/club/jugar/torneos");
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
    invitado: j.invitado === true,
  }));

  const nombreDe = (ficha: string) => nombrePorFicha.get(ficha) ?? "Socio";

  // POR PAREJAS (0062). Las parejas completas (para encuentros y clasificación) y, para la
  // lista, todas, también una a medias.
  const porParejas = torneo.porParejas && torneo.organizadoEn === "app";
  const listas = porParejas
    ? parejasListas(
        torneo.parejas,
        torneo.inscritos.map((i) => ({ ficha: i.ficha, nombre: i.nombre, pareja: i.pareja, tablero: i.tablero }))
      )
    : null;
  const parejasCompletas: ParejaCompleta[] = listas && "parejas" in listas ? listas.parejas : [];
  const parejaDe = mapaDeParejas(parejasCompletas);
  const nombrePareja = new Map(torneo.parejas.map((p) => [p.id, p.nombre]));
  const parejasVista: ParejaVista[] | null = porParejas
    ? torneo.parejas.map((p) => {
        const de = (t: 1 | 2) => {
          const i = torneo.inscritos.find((x) => x.pareja === p.id && x.tablero === t);
          return i ? nombreDe(i.ficha) : "—";
        };
        return { id: p.id, nombre: p.nombre, tablero1: de(1), tablero2: de(2) };
      })
    : null;

  // QUÉ LE PASA A CADA UNO EN CADA RONDA (0060): la misma fuente que la clasificación y el
  // emparejador (`situaciones`), para que la pantalla no cuente otra cosa.
  const regla = reglaDelTorneo(torneo);
  const sits = situaciones(torneo.rondas, torneo.inscritos, torneo.descansosPedidos, regla);
  const ultimaGenerada = torneo.rondas.reduce((m, r) => Math.max(m, r.numero), 0);
  const rondasFuturas =
    torneo.sistema === "suizo" && torneo.organizadoEn === "app" && torneo.rondasTotales && torneo.estado !== "terminado"
      ? Array.from({ length: Math.max(0, torneo.rondasTotales - ultimaGenerada) }, (_, k) => ultimaGenerada + 1 + k)
      : [];
  const valoresDe = (ficha: string) =>
    valoresDeDescansos(
      torneo.descansosPedidos.filter((d) => d.ficha === ficha).map((d) => d.ronda),
      regla
    );
  const porQueNoJuega = (s: Situacion | undefined): string | null => {
    if (!s) return null;
    if (s.tipo === "pedido") return s.puntos > 0 ? "descanso pedido, +½" : "descanso pedido, 0";
    if (s.tipo === "fuera") {
      return s.motivo === "retirado" ? "retirado" : s.motivo === "antes" ? "aún no había entrado" : "sin mesa";
    }
    return null;
  };
  const textoRegla =
    regla.medioPunto === 0
      ? "Los descansos pedidos no puntúan."
      : `Cada jugador tiene ${regla.medioPunto} de medio punto${
          regla.finalesSinBye > 0
            ? `; en ${regla.finalesSinBye === 1 ? "la última ronda" : `las ${regla.finalesSinBye} últimas rondas`} no puntúan`
            : ""
        }.`;

  const cifra = (n: number) => (n % 1 === 0 ? String(n) : n.toFixed(1));

  // PETICIONES DE JUGAR EN LA APP (0059) de mis partidas sin resultado: quién la ha pedido.
  // La RLS de `challenges` solo deja ver las propias, que son justo estas.
  const misPares = torneo.rondas.flatMap((r) =>
    r.emparejamientos.flatMap((e, i) =>
      e.resultado === null && (e.blancas === sesion?.playerId || e.negras === sesion?.playerId) && r.pares[i]
        ? [r.pares[i].id]
        : []
    )
  );
  const peticionesPedidas = misPares.length
    ? supabase
        .from("challenges")
        .select("club_pairing_id, reta_id")
        .in("club_pairing_id", misPares)
        .eq("estado", "pendiente")
    : Promise.resolve({ data: [] as { club_pairing_id: string; reta_id: string }[] });
  // LAS PARTIDAS EN VIVO de mis cruces ya jugados, para enlazarlas desde la fila.
  const misJugados = torneo.rondas.flatMap((r) =>
    r.emparejamientos.flatMap((e, i) =>
      e.resultado !== null && (e.blancas === sesion?.playerId || e.negras === sesion?.playerId) && r.pares[i]
        ? [r.pares[i].id]
        : []
    )
  );
  const vivasPedidas = misJugados.length
    ? supabase
        .from("live_games")
        .select("id, club_pairing_id")
        .in("club_pairing_id", misJugados)
        // Solo las TERMINADAS: si la junta puso el resultado a mano con la mesa a medias,
        // allí no hay nada que guardar y vale más "Subir jugadas".
        .not("resultado", "is", null)
    : Promise.resolve({ data: [] as { id: string; club_pairing_id: string }[] });
  // Las dos lecturas a la vez (auditoría del 2026-12-07): no dependen una de otra.
  const [{ data: peticiones }, { data: vivas }] = await Promise.all([peticionesPedidas, vivasPedidas]);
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
    porParejas: torneo.porParejas,
  };
  const apuntarmeVisible = mostrarApuntarme(paraApuntarse);
  const yoInscrito = miFicha !== null && inscritoPorFicha.has(miFicha);
  const esJunta = Boolean(sesion?.esJunta);

  const rondas: RondaVista[] = torneo.rondas.map((r) => {
    // Por parejas: los encuentros de la ronda, para la cabecera de cada uno y el descanso.
    const deParejas = porParejas
      ? encuentrosDeRonda(r, parejaDe, parejasCompletas.map((p) => p.id))
      : null;
    const cabeceraDe = (blancas: string): string | null => {
      if (!deParejas) return null;
      const yo = parejaDe.get(blancas);
      if (!yo || yo.tablero !== 1) return null;
      const enc = deParejas.encuentros.find((x) => x.blancas === yo.pareja);
      if (!enc) return null;
      const marcador = enc.puntos ? ` ${cifra(enc.puntos.blancas)}–${cifra(enc.puntos.negras)} ` : " – ";
      return `${nombrePareja.get(enc.blancas) ?? "Pareja"}${marcador}${nombrePareja.get(enc.negras) ?? "Pareja"}`;
    };
    return {
    id: r.id,
    numero: r.numero,
    fechaHora: r.fechaHora,
    descansaNombre: deParejas
      ? deParejas.descansa
        ? `la pareja ${nombrePareja.get(deParejas.descansa) ?? ""}`
        : null
      : r.descansa
        ? (nombrePorFicha.get(r.descansa) ?? "Socio")
        : null,
    ...(deParejas ? { descansaPuntos: "+2 de encuentro" } : {}),
    // Por parejas no hay descansos pedidos ni retiradas: nadie más "no juega".
    noJuegan: deParejas
      ? []
      : torneo.inscritos.flatMap((i) => {
          const motivo = porQueNoJuega(sits.get(i.ficha)?.get(r.numero));
          return motivo ? [`${nombreDe(i.ficha)} (${motivo})`] : [];
        }),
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
        incomparecencia: e.incomparecencia ?? null,
        encuentro: cabeceraDe(e.blancas),
      };
    }),
    };
  });

  const tuMesa = await calcularTuMesa(torneo, sesion?.playerId ?? null, nombreDe, supabase, sits, parejaDe);

  // LA ÚLTIMA RONDA, PARA CAMBIARLA A MANO (0060): suizo de la app en curso, con mesas y
  // sin nada apuntado todavía. El servidor lo vuelve a comprobar (y las partidas en vivo).
  const ultimaRonda = torneo.rondas[torneo.rondas.length - 1];
  const cambioManual: CambioManualVista =
    esJunta &&
    torneo.organizadoEn === "app" &&
    torneo.sistema === "suizo" &&
    !porParejas &&
    torneo.estado === "en_curso" &&
    ultimaRonda &&
    ultimaRonda.emparejamientos.length > 0 &&
    ultimaRonda.emparejamientos.every((e) => e.resultado === null) &&
    ultimaRonda.pares.every((p) => p.resultadoPropuesto === null)
      ? {
          roundId: ultimaRonda.id,
          numero: ultimaRonda.numero,
          mesas: ultimaRonda.emparejamientos.map((e) => ({ blancas: e.blancas, negras: e.negras })),
          descansa: ultimaRonda.descansa,
          nombres: Object.fromEntries(
            [
              ...ultimaRonda.emparejamientos.flatMap((e) => [e.blancas, e.negras]),
              ...(ultimaRonda.descansa ? [ultimaRonda.descansa] : []),
            ].map((f) => [f, nombreDe(f)])
          ),
        }
      : null;

  const yo = miFicha ? inscritoPorFicha.get(miFicha) : undefined;
  const misPedidos = miFicha ? valoresDe(miFicha) : new Map<number, number>();

  // La clasificación (con los desempates FIDE) sale de `clasificar`. El emparejador no
  // usa este módulo: saca puntos y colores de lo jugado con `derivarEstado`
  // (`src/lib/club/holandes/estado.ts`), que lee las mismas rondas.
  const tabla = clasificar(torneo.rondas, torneo.inscritos, {
    sistema: torneo.sistema,
    rondasTotales: torneo.rondasTotales,
    pedidos: torneo.descansosPedidos,
    regla: reglaDelTorneo(torneo),
  });
  const esSuizo = torneo.sistema === "suizo";
  const tablaParejas = porParejas ? clasificarParejas(torneo.rondas, parejasCompletas, torneo.sistema) : [];

  // LA CLASIFICACIÓN TRAS UNA RONDA PASADA (2026-12-06, pedido del propietario): al pinchar
  // la ronda 2 se ve la tabla como estaba al acabar la ronda 2. Mismo cálculo y mismas
  // opciones que se usaban entonces (rondas totales, descansos pedidos, regla), solo con
  // las rondas hasta esa. `tabla` y `tablaParejas` siguen siendo las de ahora (el
  // ganador, por ejemplo); lo que se pinta es `tablaVista`.
  const numeroUltimaRonda = torneo.rondas.length > 0 ? torneo.rondas[torneo.rondas.length - 1].numero : 0;
  const rondaDeLaTabla =
    torneo.organizadoEn === "app" && ronda !== undefined && ronda >= 1 && ronda < numeroUltimaRonda ? ronda : null;
  const rondasDeLaTabla =
    rondaDeLaTabla === null ? torneo.rondas : torneo.rondas.filter((r) => r.numero <= rondaDeLaTabla);
  const tablaVista =
    rondaDeLaTabla === null
      ? tabla
      : clasificar(rondasDeLaTabla, inscritosTrasRonda(torneo.inscritos, rondaDeLaTabla), {
          sistema: torneo.sistema,
          rondasTotales: torneo.rondasTotales,
          pedidos: torneo.descansosPedidos,
          regla: reglaDelTorneo(torneo),
        });
  const tablaParejasVista =
    rondaDeLaTabla === null || !porParejas
      ? tablaParejas
      : clasificarParejas(rondasDeLaTabla, parejasCompletas, torneo.sistema);
  const hayPartidas = torneo.rondas.some((r) =>
    r.emparejamientos.some((e) => e.resultado !== null)
  );
  const ordenClasificacion = torneo.estado === "terminado" ? "order-first lg:order-none" : "";

  // LA CLASIFICACIÓN DESDE EL PRIMER INSCRITO (2026-12-07, petición del propietario): en
  // un torneo individual de la app sale ya en inscripción, todos a 0, y hace de lista de
  // quién juega (la lista de nombres de "Inscritos" se quitó). Sin ningún resultado, el
  // orden de los desempates es un sorteo por id: se enseña por ORDEN INICIAL, el mismo con
  // el que se empareja la ronda 1 (por ELO de la modalidad del torneo, `ordenInicial`). Si
  // aún no se ha sembrado (inscripción), se calcula aquí con los ELOs de hoy: es el orden
  // que saldrá si nadie cambia de ELO antes de empezar.
  const sinResultados = !hayPartidas;
  const clasificacionIndividualVisible =
    !porParejas && (hayPartidas || (torneo.organizadoEn === "app" && tablaVista.length > 0));
  const modalidad = modalidadDeCadencia(torneo.baseMin, torneo.incrementoS);
  const ordenPrevisto =
    clasificacionIndividualVisible && sinResultados && tablaVista.some((f) => f.tpn === null)
      ? new Map(
          ordenInicial(
            await leerFuerzaParaSiembra(supabase, tablaVista.map((f) => f.ficha), modalidad)
          ).map((s) => [s.ficha, s.tpn])
        )
      : null;
  const puestoInicial = (f: { ficha: string; tpn: number | null }) =>
    (ordenPrevisto ? ordenPrevisto.get(f.ficha) : f.tpn) ?? Number.MAX_SAFE_INTEGER;
  const filasClasificacion = sinResultados
    ? [...tablaVista].sort(
        (a, b) =>
          puestoInicial(a) - puestoInicial(b) ||
          (nombrePorFicha.get(a.ficha) ?? "").localeCompare(nombrePorFicha.get(b.ficha) ?? "", "es")
      )
    : tablaVista;
  const tituloClasificacion = (
    <div className="flex flex-wrap items-baseline justify-between gap-2 px-1">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-tinta-suave">
        Clasificación
        {rondaDeLaTabla !== null && (
          <span className="font-normal normal-case"> tras la ronda {rondaDeLaTabla}</span>
        )}
      </h2>
      {rondaDeLaTabla !== null && (
        <Link
          href={`/club/jugar/torneos/${torneo.id}`}
          scroll={false}
          className="text-xs font-semibold text-acento-texto underline"
        >
          Ver la de ahora
        </Link>
      )}
    </div>
  );

  // Compartirlo sirve para DOS cosas según el momento: mientras admite gente, para que
  // se apunten; una vez empezado, para enseñar cómo va. El mensaje cambia solo.
  // ChessPairings se lee una vez y se pinta en dos sitios (ronda y clasificación).
  const datosChessPairings =
    torneo.organizadoEn === "chesspairings"
      ? await cargarChessPairings({
          urlPublica: torneo.urlPublica,
          rutaTorneo: `/club/jugar/torneos/${torneo.id}`,
          ronda,
        })
      : null;

  const textoCompartir = mensajeTorneoClub({
    nombre: torneo.nombre,
    sistema: torneo.sistema,
    // Formateada, no la fecha cruda de la base: en el mensaje quedaba "📅 2026-10-12".
    fecha: torneo.fechaInicio
      ? formatearRangoFechas(torneo.fechaInicio, torneo.fechaInicio)
      : null,
    descripcion: torneo.notas,
    inscritos: torneo.inscritos.length,
    abierto: torneo.estado === "inscripcion",
    url: enlace(`/club/jugar/torneos/${torneo.id}`),
  });

  // TORNEO PRESENCIAL (los de ChessPairings): por qué esta pantalla no tiene los botones
  // de siempre, el enlace a su página y, para la junta, cambiarlo (el enlace sí es
  // nuestro, como las inscripciones; lo normal es abrir el torneo aquí y montarlo allí
  // más tarde). Va dentro de la información del torneo (2026-12-07).
  const infoPresencial =
    torneo.organizadoEn === "chesspairings" ? (
      <div className={torneo.notas ? "mt-3 border-t border-borde pt-3" : "mt-2 lg:mt-0"}>
        <p className="text-sm font-semibold text-tinta">Torneo presencial</p>
        <p className="mt-1 text-sm text-tinta-suave">
          Los emparejamientos, los resultados y la clasificación se llevan en ChessPairings,
          que empareja con el motor oficial de la FIDE, y se ven aquí con los motes del club.
        </p>
        {torneo.urlPublica ? (
          <p className="mt-2 text-sm">
            <a
              href={torneo.urlPublica}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-acento-texto underline"
            >
              Su página oficial ↗
            </a>
          </p>
        ) : (
          <p className="mt-2 text-xs text-tinta-suave">
            Todavía no tiene enlace público: lo crea quien organice, con su cuenta de
            ChessPairings, y aquí se pega su dirección.
          </p>
        )}
        {esJunta && <EditorUrlPublica tournamentId={torneo.id} urlActual={torneo.urlPublica} />}
      </div>
    ) : null;

  return (
    <main className="min-h-dvh bg-fondo pb-10">
      <Cabecera
        titulo={torneo.nombre}
        subtitulo={`${torneo.sistema === "liguilla" ? "Liguilla" : "Suizo"}${porParejas ? " por parejas" : ""}${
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
        {/* TUS AUSENCIAS (0060): pedir descanso para una ronda aún sin emparejar o
            retirarse. Solo en los suizos de la app. */}
        {yo && torneo.organizadoEn === "app" && torneo.sistema === "suizo" && !porParejas && torneo.estado !== "terminado" && (
          <TusAusencias
            tournamentId={torneo.id}
            rondas={rondasFuturas
              .filter((n) => n >= yo.entraEnRonda && (yo.retiradoDesde === null || n < yo.retiradoDesde))
              .map((n) => ({ numero: n, pedido: misPedidos.has(n) ? misPedidos.get(n)! : null }))}
            retiradoDesde={yo.retiradoDesde}
            puedeRetirarse={torneo.estado === "en_curso" && rondasFuturas.length > 0}
            regla={textoRegla}
          />
        )}
        {torneo.estado === "terminado" && (
          <Banner tipo="ok">
            Torneo terminado.
            {porParejas
              ? hayPartidas && tablaParejas.length > 0
                ? ` Gana la pareja ${tablaParejas[0].nombre}.`
                : ""
              : hayPartidas && tabla.length > 0
                ? ` Gana ${nombrePorFicha.get(tabla[0].ficha) ?? "el primero de la tabla"}.`
                : ""}
          </Banner>
        )}
        {/* LA INFORMACIÓN, PLEGADA EN EL MÓVIL (2026-12-06, petición del propietario): en
            el Social eran diez líneas que empujaban la ronda y la clasificación fuera de
            la pantalla. Se abre con un toque; desde `lg` hay sitio y va abierta.
            DENTRO VA TAMBIÉN EL AVISO "TORNEO PRESENCIAL" de los de ChessPairings
            (2026-12-07, petición del propietario): antes iba suelto delante de las rondas
            y en el móvil se comía la pantalla. */}
        {(torneo.notas || infoPresencial) && (
          <>
            <details className="group rounded-2xl border border-borde bg-tarjeta p-4 shadow-sm lg:hidden">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold text-tinta">
                Información del torneo
                <span
                  aria-hidden
                  className="shrink-0 text-tinta-suave transition-transform group-open:rotate-180"
                >
                  ▾
                </span>
              </summary>
              {torneo.notas && <p className="mt-2 whitespace-pre-line text-sm text-tinta">{torneo.notas}</p>}
              {infoPresencial}
            </details>
            <Tarjeta compacta className="hidden lg:block">
              {torneo.notas && <p className="whitespace-pre-line text-sm text-tinta">{torneo.notas}</p>}
              {infoPresencial}
            </Tarjeta>
          </>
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
        {/* EN UNO DE CHESSPAIRINGS, LA MISMA DISTRIBUCIÓN (2026-12-06, petición del
            propietario): su ronda va en la columna ancha, debajo de la información, y su
            clasificación en la de al lado, como en los de la app. */}
        {/* EL ORDEN EN EL MÓVIL (2026-12-07, petición del propietario): en curso, ronda →
            clasificación → herramientas de la junta; cerrado, la clasificación lo primero,
            porque quien abre un torneo terminado busca cómo quedó. Antes los botones de
            la junta (generar/borrar ronda, cerrar, reabrir, borrar) quedaban entre la
            ronda y la clasificación. Desde `lg` la clasificación va a su lado, como siempre. */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* `max-lg:contents`: en el móvil esta columna se disuelve en la rejilla para que
            las herramientas de la junta (`max-lg:order-1` en `GestionTorneo`) caigan
            detrás de la clasificación. */}
        <div className="max-lg:contents lg:col-span-2">
        <GestionTorneo
          tournamentId={torneo.id}
          rondaInicial={torneo.organizadoEn === "app" ? (ronda ?? null) : null}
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
          // Borrar: la junta o quien lo creó (y un admin), también con resultados
          // (2026-12-06). El servidor lo vuelve a comprobar, con la partida en juego
          // incluida; esto solo decide si el botón se ofrece.
          puedeBorrar={
            Boolean(sesion?.esJunta) ||
            Boolean(sesion?.esAdmin) ||
            (torneo.creadoPor !== null && torneo.creadoPor === sesion?.userId)
          }
          conResultados={hayPartidas}
          cambioManual={cambioManual}
          byesMedioPunto={torneo.byesMedioPunto}
          rondasFinalesSinBye={torneo.rondasFinalesSinBye}
          parejas={parejasVista}
          // La ronda de ChessPairings va dentro, donde las rondas de la app; si su página
          // no responde, ahí sale el aviso.
          rondaFuera={datosChessPairings ? <RondaChessPairings datos={datosChessPairings} /> : null}
        />
        {esJunta && torneo.organizadoEn === "app" && torneo.sistema === "suizo" && !porParejas && torneo.estado !== "terminado" && (
          <div className="max-lg:order-1 lg:mt-4">
            <AusenciasJunta
              tournamentId={torneo.id}
              empezado={torneo.estado === "en_curso"}
              inscritos={torneo.inscritos.map((i) => ({
                ficha: i.ficha,
                nombre: nombreDe(i.ficha),
                entraEnRonda: i.entraEnRonda,
                retiradoDesde: i.retiradoDesde,
                pedidos: [...valoresDe(i.ficha).entries()].map(([ronda, vale]) => ({ ronda, vale })),
              }))}
              rondasFuturas={rondasFuturas}
              candidatos={socios.filter((s) => !s.inscrito).map((s) => ({ ficha: s.ficha, nombre: s.nombre }))}
            />
          </div>
        )}
        </div>

        {/* LA CLASIFICACIÓN DE CHESSPAIRINGS, pintada aquí con nuestros motes, en el hueco
            donde en un torneo de la app está la clasificación propia: es la misma pregunta,
            respondida por quien la calcula. */}
        {datosChessPairings && (
          <div className={ordenClasificacion}>
            <ClasificacionChessPairings datos={datosChessPairings} />
          </div>
        )}

        {/* CLASIFICACIÓN POR PAREJAS (0062): puntos de encuentro, puntos de partidas y el
            desempate de su sistema. */}
        {porParejas && hayPartidas && (
          <section className={`space-y-2 ${ordenClasificacion}`}>
            {tituloClasificacion}
            <Tarjeta compacta>
              <table className="w-full table-fixed text-sm">
                <colgroup>
                  <col className="w-6" />
                  <col />
                  <col className="w-10" />
                  <col className="w-11" />
                  <col className="w-10" />
                </colgroup>
                <thead>
                  <tr className="text-left text-xs text-tinta-suave">
                    <th className="pb-1 pr-1 font-medium">#</th>
                    <th className="pb-1 pr-2 font-medium">Pareja</th>
                    <th className="pb-1 text-right font-medium" title="Puntos de encuentro (2 ganar, 1 empatar)">
                      Pts
                    </th>
                    <th className="pb-1 text-right font-medium" title="Puntos de las partidas">
                      Part.
                    </th>
                    <th className="pb-1 text-right font-medium" title={esSuizo ? "Buchholz" : "Sonneborn-Berger"}>
                      {esSuizo ? "Bu" : "SB"}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {tablaParejasVista.map((f, i) => {
                    const p = parejasCompletas.find((x) => x.id === f.pareja);
                    return (
                      <tr key={f.pareja} className="border-t border-borde">
                        <td className="py-1.5 pr-1 align-top text-tinta-suave">{i + 1}</td>
                        <td className="py-1.5 pr-2 text-tinta">
                          <span className="block truncate">{f.nombre}</span>
                          {p && (
                            <span className="block truncate text-xs text-tinta-suave">
                              {nombreDe(p.tablero1)} · {nombreDe(p.tablero2)}
                            </span>
                          )}
                        </td>
                        <td className="py-1.5 text-right align-top font-semibold tabular-nums text-tinta">
                          {cifra(f.puntos)}
                        </td>
                        <td className="py-1.5 text-right align-top tabular-nums text-tinta-suave">{cifra(f.partidas)}</td>
                        <td className="py-1.5 text-right align-top tabular-nums text-tinta-suave">{cifra(f.desempate)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="mt-2 text-xs text-tinta-suave">{DESEMPATES_PAREJAS[torneo.sistema]}</p>
            </Tarjeta>
          </section>
        )}

        {clasificacionIndividualVisible && (
          <section className={`space-y-2 ${ordenClasificacion}`}>
            {tituloClasificacion}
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
                  {filasClasificacion.map((f, i) => (
                    <tr key={f.ficha} className="border-t border-borde">
                      <td className="py-1.5 pr-1 text-tinta-suave">{i + 1}</td>
                      <td className="truncate py-1.5 pr-2 text-tinta">
                        {nombrePorFicha.get(f.ficha) ?? "Socio"}
                        {f.retirado && (
                          <span className="ml-1 rounded bg-tarjeta-suave px-1 text-xs text-tinta-suave">retirado</span>
                        )}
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
              <p className="mt-2 text-xs text-tinta-suave">
                {sinResultados
                  ? torneo.estado === "inscripcion"
                    ? `${filasClasificacion.length === 1 ? "1 apuntado" : `${filasClasificacion.length} apuntados`}, todos con 0. ${textoOrdenInicial(modalidad)} Así se emparejará la ronda 1.`
                    : `Todavía no hay resultados. ${textoOrdenInicial(modalidad)}`
                  : DESEMPATES[torneo.sistema]}
              </p>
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
  supabase: Awaited<ReturnType<typeof createServerSupabase>>,
  sits: Map<string, Map<number, Situacion>>,
  parejaDe: ReadonlyMap<string, { pareja: string; tablero: 1 | 2 }>
): Promise<TuMesaVista | null> {
  const ultima = torneo.rondas[torneo.rondas.length - 1];
  if (!miFicha || !ultima) return null;
  if (torneo.organizadoEn !== "app" || torneo.estado !== "en_curso") return null;

  // POR PAREJAS (0062): si tu pareja no juega esta ronda, descansa (las dos partidas).
  if (torneo.porParejas) {
    const sentado = ultima.emparejamientos.some((e) => e.blancas === miFicha || e.negras === miFicha);
    if (!sentado && parejaDe.has(miFicha) && ultima.emparejamientos.length > 0) {
      return { descansa: true, ronda: ultima.numero, texto: "Esta ronda descansa tu pareja (+2 de encuentro)" };
    }
  }

  if (ultima.descansa === miFicha) {
    return { descansa: true, ronda: ultima.numero, texto: "Esta ronda descansas (+1)" };
  }
  // Un descanso pedido también se dice arriba: si no, quien lo pidió no ve nada y duda.
  const mia = sits.get(miFicha)?.get(ultima.numero);
  if (mia?.tipo === "pedido") {
    return {
      descansa: true,
      ronda: ultima.numero,
      texto: `Pediste descanso para esta ronda (${mia.puntos > 0 ? "+½" : "no puntúa"})`,
    };
  }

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

/**
 * Por qué van en ese orden antes del primer resultado. Dice QUÉ ELO, como todo ELO que se
 * pinta en la app (regla de los tres ELOs).
 */
function textoOrdenInicial(modalidad: Modalidad): string {
  return modalidad === "clasicas"
    ? "Van por ELO FIDE de clásicas (sin él, el estimado de la junta)."
    : `Van por ELO FIDE de ${NOMBRE_MODALIDAD[modalidad]} (quien no lo tiene, por el de otra modalidad o el estimado de la junta).`;
}
