"use client";

import { Fragment, useEffect, useState, useTransition, type ReactNode } from "react";
import { AnadirInvitado } from "./AnadirInvitado";
import { GestionParejas, type ParejaVista } from "./GestionParejas";
import { useRouter } from "next/navigation";
import { clienteEnVivo } from "@/lib/supabase/vivo";
import Link from "next/link";
import { Tarjeta } from "@/components/ui/Tarjeta";
import { Boton } from "@/components/ui/Boton";
import { Banner } from "@/components/ui/Banner";
import { jugarEmparejamiento } from "@/app/club/(vinculado)/jugar/actions";
import { Mirando } from "@/components/presencia/Mirando";
import { EditorUrlPublica } from "@/components/club/EditorUrlPublica";
import { diaYHora } from "@/lib/torneos/hora-de-ronda";
import { horaMadridParaInput } from "@/lib/fecha-madrid";
import { avisoDeSuizo } from "@/lib/club/emparejar";
import { propuestasPendientes, type Valor } from "@/lib/torneos/resultado-jugadores";
import {
  anotarResultado,
  borrarTorneoInterno,
  borrarUltimaRonda,
  cambiarFormato,
  cambiarEstadoTorneo,
  cambiarInscripcion,
  generarRonda,
  ponerHoraDeRonda,
} from "../actions";
import { CambiarEmparejamiento } from "./CambiarEmparejamiento";

export type ParVista = {
  id: string;
  mesa: number;
  blancasNombre: string;
  negrasNombre: string;
  resultado: "1" | "0.5" | "0" | null;
  /** true si el socio que mira jugo esta partida: solo el puede subir sus jugadas. */
  esMia: boolean;
  /** Partida del repositorio ya enlazada, si la subio. */
  gameId: string | null;
  /** Resultado apuntado por un jugador y sin confirmar. null si no hay o ya hay resultado. */
  propuesto: Valor | null;
  /** "1-0 · sin confirmar", o null si no hay propuesta. */
  textoPropuesta: string | null;
  /** Quién dio el resultado por bueno ("lo ha confirmado Miguel"), o null. */
  firmaTexto: string | null;
  /** Quien mira es de la junta y juega esta partida: en su mesa juega como uno más. */
  esJuntaYMia: boolean;
  /**
   * Petición de jugarla en la app (0059), vista desde quien mira: "mia" si la ha pedido
   * él y espera, "suya" si la ha pedido el rival y le toca aceptar, null si no hay.
   */
  peticion: "mia" | "suya" | null;
  /** La partida en vivo de este cruce, si se jugó en la app: allí se guarda en el repositorio. */
  liveId: string | null;
  /** Quién no se presentó (0060). null = se jugó o aún no hay resultado. */
  incomparecencia: "blancas" | "negras" | "ambas" | null;
  /**
   * Por parejas (0062): en la primera partida de cada encuentro, la cabecera con las dos
   * parejas y su marcador ("Alfiles 1½–½ Caballos"). null en el resto.
   */
  encuentro?: string | null;
};

/** Incomparecencia escrita como en las actas: "+" el que gana sin jugar, "−" el que no vino. */
const MARCA_INCOMPARECENCIA = { blancas: "−/+", negras: "+/−", ambas: "−/−" } as const;

export type RondaVista = {
  id: string;
  numero: number;
  /** Cuándo se juega, en ISO. null = sin hora puesta (migración 0037). */
  fechaHora: string | null;
  descansaNombre: string | null;
  /** Lo que suma el descanso del impar, entre paréntesis. Por defecto "+1"; por parejas, otro. */
  descansaPuntos?: string;
  /** Quien no juega esta ronda y por qué: "Ana (descanso pedido, +½)" (0060). */
  noJuegan: string[];
  pares: ParVista[];
};

/** La última ronda, para cambiarla a mano (0060). null si no se puede. */
export type CambioManualVista = {
  roundId: string;
  numero: number;
  mesas: { blancas: string; negras: string }[];
  descansa: string | null;
  nombres: Record<string, string>;
} | null;

/**
 * ISO → valor de un `<input type="datetime-local">`, SIEMPRE en hora de Madrid: el
 * servidor lee lo que se escribe aquí como hora de Madrid (`ponerHoraDeRonda`), así
 * que el campo tiene que enseñarla igual, se abra desde donde se abra.
 */
const paraElInput = horaMadridParaInput;

export type SocioVista = {
  ficha: string;
  nombre: string;
  inscrito: boolean;
  elo: number;
  /** No es del club (0061): sale con su chapa en la lista de inscripción. */
  invitado: boolean;
};

export function GestionTorneo({
  tournamentId,
  rondaInicial = null,
  estado,
  sistema,
  rondas,
  rondasTotales,
  socios,
  esJunta,
  organizadoEn,
  urlPublica,
  puedeBorrar,
  conResultados = false,
  cambioManual = null,
  byesMedioPunto = 2,
  rondasFinalesSinBye = 1,
  parejas = null,
  rondaFuera = null,
}: {
  tournamentId: string;
  /** La ronda de la dirección (`?ronda=N`), para abrir en ella. null = la última. */
  rondaInicial?: number | null;
  estado: "inscripcion" | "en_curso" | "terminado";
  sistema: "liguilla" | "suizo";
  rondas: RondaVista[];
  rondasTotales: number | null;
  socios: SocioVista[];
  esJunta: boolean;
  /** 'chesspairings' = presencial, organizado fuera: rondas y resultados solo lectura. */
  organizadoEn: "app" | "chesspairings";
  /** Su página pública en ChessPairings. */
  urlPublica: string | null;
  /** Lo creó quien está mirando (o es admin): puede borrarlo si se equivocó. */
  puedeBorrar: boolean;
  /** Ya tiene algún resultado: al borrar se avisa de que se pierden. */
  conResultados?: boolean;
  /** La última ronda del suizo, si la junta la puede cambiar a mano (0060). */
  cambioManual?: CambioManualVista;
  /** La regla del descanso pedido (0060), para el control de formato. */
  byesMedioPunto?: number;
  rondasFinalesSinBye?: number;
  /** Torneo por parejas (0062): sus parejas. null = torneo individual. */
  parejas?: ParejaVista[] | null;
  /** Torneo de ChessPairings: su ronda, ya pintada en el servidor. */
  rondaFuera?: ReactNode;
}) {
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [abriendoInscritos, setAbriendoInscritos] = useState(false);
  /** Borrar pide una segunda pulsación: se lleva el torneo entero. */
  const [confirmandoBorrar, setConfirmandoBorrar] = useState(false);
  // Borrar la ultima ronda tambien pide confirmacion: se puede llevar resultados.
  const [confirmandoRonda, setConfirmandoRonda] = useState(false);
  // Guarda el NÚMERO de ronda, no la posición, y null significa "la última". Así
  // generar una ronda nueva la enseña sola, y borrar la última no deja el selector
  // apuntando a una ronda que ya no existe.
  const [rondaPinchada, setRondaPinchada] = useState<number | null>(rondaInicial);
  // Las mesas propias de un jugador de la junta en las que ha pedido corregir como
  // junta. Por fila: abrir una no enseña los botones de junta en las demás.
  const [corrigiendo, setCorrigiendo] = useState<string[]>([]);
  const [pendiente, startTransition] = useTransition();
  const router = useRouter();

  /**
   * Lanza una accion del organizador y SIEMPRE dice algo si sale mal.
   *
   * EL `try` NO ES DECORATIVO: sin el, una accion que LANZA en vez de devolver
   * `{error}` —un corte de red, un fallo de la propia llamada— dejaba el boton sin
   * hacer nada y sin ningun mensaje. Desde fuera eso es "no me deja borrar la ronda y
   * no se por que", que es exactamente la queja que trajo a revisar esto: un boton que
   * no responde no se puede distinguir de un permiso denegado.
   */
  function ejecutar(accion: () => Promise<{ error?: string; aviso?: string }>) {
    setError(null);
    setAviso(null);
    startTransition(async () => {
      try {
        const r = await accion();
        if (r.error) {
          setError(r.error);
          return;
        }
        // UN AVISO NO ES UN ERROR: la cosa se ha hecho, pero hay algo que contar — que
        // la ronda lleva revanchas, por ejemplo. Se pinta distinto y no bloquea.
        if (r.aviso) setAviso(r.aviso);
        router.refresh();
      } catch {
        setError("No se ha podido hacer. Prueba otra vez o recarga la pantalla.");
      }
    });
  }

  /**
   * EL TORNEO EN DIRECTO: con CUALQUIER cambio del torneo —resultado, ronda nueva o
   * borrada, inscripción, hora, cierre, petición de jugar, partida guardada— el
   * servidor difunde al canal `torneo-<id>` (`difundirTorneo`) y esta pantalla se
   * rehace sola, sin recargar. Sin esto, con
   * el club jugando una tarde de torneo online, quien miraba la clasificación
   * la veía congelada. Canal público sin datos: solo "mira otra vez".
   */
  // Una tanda de avisos seguidos (varios resultados en el mismo minuto) hace UNA sola
  // recarga, al segundo del primero.
  useEffect(() => {
    let cerrar: (() => void) | null = null;
    let cancelado = false;
    let pendienteRecarga: ReturnType<typeof setTimeout> | null = null;
    const recargar = () => {
      if (pendienteRecarga) return;
      pendienteRecarga = setTimeout(() => {
        pendienteRecarga = null;
        router.refresh();
      }, 1000);
    };
    void clienteEnVivo().then(({ supabase }) => {
      if (cancelado) return;
      const canal = supabase
        .channel(`torneo-${tournamentId}`)
        .on("broadcast", { event: "resultado" }, recargar)
        .subscribe();
      cerrar = () => void supabase.removeChannel(canal);
    });
    return () => {
      cancelado = true;
      if (pendienteRecarga) clearTimeout(pendienteRecarga);
      cerrar?.();
    };
  }, [tournamentId, router]);

  const inscritos = socios.filter((s) => s.inscrito);
  const faltanResultados = rondas.some((r) => r.pares.some((p) => p.resultado === null));
  // Número de una ronda guardada sin partidas (a medias, o guardándose ahora mismo).
  const rondaVacia = rondas.find((r) => r.pares.length === 0)?.numero ?? null;
  // De lo que falta, cuánto está apuntado por los jugadores y espera al rival: así la
  // junta sabe si hay que perseguir a alguien o solo esperar a que confirmen.
  const sinConfirmar = propuestasPendientes(
    rondas.flatMap((r) =>
      r.pares.map((p) => ({ resultado: p.resultado, resultadoPropuesto: p.propuesto }))
    )
  );
  const rondasHechas = rondas.length;
  // El numero de la ULTIMA ronda, que es la que borra el boton. No es lo mismo que
  // cuantas hay: el boton dice de que ronda habla, asi que tiene que decir la verdad.
  const numeroUltima = rondas[rondas.length - 1]?.numero ?? 0;
  // Lo que se lleva por delante borrarla, para poder avisarlo ANTES de borrar.
  const ultima = rondas[rondas.length - 1] ?? null;
  const resultadosQueSePierden = ultima?.pares.filter((p) => p.resultado !== null).length ?? 0;
  // Lo apuntado por un jugador y aún sin confirmar también se pierde al borrar.
  const propuestasQueSePierden =
    ultima?.pares.filter((p) => p.resultado === null && p.propuesto !== null).length ?? 0;
  const partidasEnlazadas = ultima?.pares.filter((p) => p.gameId !== null).length ?? 0;
  const quedanRondas = rondasTotales === null || rondasHechas < rondasTotales;
  const rondaActual =
    rondas.find((r) => r.numero === rondaPinchada) ?? rondas[rondas.length - 1] ?? null;
  // La hora la pone la junta mientras el torneo esté vivo: en uno cerrado no hay
  // nada que avisar y el dato ya es histórico.
  // ORGANIZAR = EMPAREJAR, ANOTAR Y CERRAR. Solo en los torneos de la app: en uno
  // presencial eso vive en ChessPairings, y tenerlo en los dos sitios daría dos
  // clasificaciones distintas sin forma de saber cuál vale.
  const puedeOrganizar = esJunta && organizadoEn === "app";
  const puedePonerHora = puedeOrganizar && estado !== "terminado";
  /**
   * La lista de inscritos solo se puede tocar antes de empezar.
   *
   * SE DERIVA DEL ESTADO, no solo del botón: antes el panel de casillas se pintaba
   * con `abriendoInscritos` a secas, así que si lo dejabas abierto y generabas la
   * ronda 1 se quedaba ahí —con las casillas activas— cuando ya no se podía cambiar
   * nada (el servidor contestaba "el torneo ya ha empezado"). Con el permiso metido
   * en la condición, generar la ronda lo cierra por sí mismo.
   */
  const puedeCambiarInscritos = esJunta && estado === "inscripcion";
  // Con pocos jugadores, un suizo largo acaba repitiendo enfrentamientos. Se avisa con
  // los inscritos que hay y las rondas que tendrá el torneo.
  const avisoSuizo =
    sistema === "suizo" && estado === "inscripcion"
      ? avisoDeSuizo(parejas ? parejas.length : inscritos.length, rondasTotales ?? 0)
      : null;
  const editandoInscritos = abriendoInscritos && puedeCambiarInscritos;

  return (
    // EN EL MÓVIL, LAS HERRAMIENTAS DE LA JUNTA DEBAJO DE LA CLASIFICACIÓN (2026-12-07,
    // petición del propietario). Por debajo de `lg` este contenedor se "disuelve"
    // (`contents`): sus bloques pasan a ser filas de la rejilla de la página, y los de la
    // junta (generar/borrar ronda, cerrar, reabrir, borrar el torneo) llevan
    // `max-lg:order-1`, así que caen detrás de la clasificación. Queda: ronda →
    // clasificación → herramientas. Desde `lg`, todo como siempre.
    <div className="max-lg:contents lg:space-y-4">
      <Mirando sala={`torneo-${tournamentId}`} />

      {/* TORNEO ORGANIZADO FUERA: se dice lo primero y con el enlace delante, porque
          explica por qué esta pantalla no tiene los botones de siempre. Sin esta tarjeta,
          la junta entraría buscando "generar ronda" y pensaría que algo se ha roto. */}
      {/* NO PROMETE INSCRIPCIONES: antes acababa en "aquí se apuntan los socios y les
          llegan los avisos", y desde que la inscripción de la app se esconde en estos
          torneos esa frase chocaba con las notas del propio torneo, que decían lo
          contrario. Quien organiza fuera decide dónde se apunta la gente. */}
      {organizadoEn === "chesspairings" && (
        <Tarjeta destacada>
          <p className="text-sm font-semibold text-tinta">Torneo presencial</p>
          <p className="mt-1 text-sm text-tinta-suave">
            Los emparejamientos, los resultados y la clasificación se llevan en
            ChessPairings, que empareja con el motor oficial de la FIDE, y se ven aquí
            abajo con los motes del club.
          </p>
          {urlPublica ? (
            <p className="mt-2 text-sm">
              <a
                href={urlPublica}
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
          {/* EL ENLACE SÍ LO TOCA LA JUNTA aunque el resto sea solo lectura: es nuestro,
              como las inscripciones. Y hace falta poder ponerlo después, porque lo normal
              es abrir el torneo aquí para que la gente se apunte y montarlo allí más
              tarde. */}
          {esJunta && (
            <EditorUrlPublica tournamentId={tournamentId} urlActual={urlPublica} />
          )}
        </Tarjeta>
      )}
      {/* CAMBIAR EL FORMATO, solo antes de empezar: con una ronda generada el calendario
          ya existe y el servidor lo niega. */}
      {puedeOrganizar && estado === "inscripcion" && (
        // LA key LO RESINCRONIZA: tras guardar (o si otro de la junta cambia el formato),
        // `router.refresh()` trae el sistema y las rondas nuevos, y el control se monta
        // otra vez con ellos en vez de quedarse con lo que había en su estado.
        <ControlFormato
          key={`${sistema}-${rondasTotales}-${byesMedioPunto}-${rondasFinalesSinBye}`}
          tournamentId={tournamentId}
          sistema={sistema}
          rondasTotales={rondasTotales}
          byesMedioPunto={byesMedioPunto}
          rondasFinalesSinBye={rondasFinalesSinBye}
          porParejas={parejas !== null}
          pendiente={pendiente}
          ejecutar={ejecutar}
        />
      )}

      {error && <Banner tipo="error">{error}</Banner>}
      {aviso && <Banner tipo="aviso">{aviso}</Banner>}

      {/* ---- Inscritos ----

           NO SE ENSEÑA EN LOS TORNEOS DE CHESSPAIRINGS (decisión del propietario,
           2026-10-07). Allí la lista de participantes es la suya, y las bases del social
           de lentas dicen que se apunta uno por WhatsApp. Con esta sección puesta, la
           pantalla enseñaba "Inscritos (0) — todavía no hay nadie inscrito" justo al
           lado del bloque que lista a los participantes de verdad: dos listas de lo
           mismo que se contradicen, y la vacía arriba.

           Las inscripciones de la app siguen enteras para los torneos organizados AQUÍ;
           esto solo las esconde donde no mandan. */}
      {organizadoEn === "app" && (
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2 px-1">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-tinta-suave">
            {parejas ? `Parejas (${parejas.length})` : `Inscritos (${inscritos.length})`}
          </h2>
          {puedeCambiarInscritos && (
            // Pastilla y no un enlace subrayado: es el botón que abre y cierra un
            // panel, igual que los números del selector de ronda, y con `aria-expanded`
            // para que se sepa qué hace antes de pulsarlo.
            <button
              type="button"
              aria-expanded={editandoInscritos}
              onClick={() => setAbriendoInscritos((v) => !v)}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition duration-100 active:scale-[0.97] ${
                editandoInscritos
                  ? "bg-acento-fuerte text-sobre-acento"
                  : "border border-borde bg-tarjeta text-tinta-suave hover:bg-tarjeta-suave"
              }`}
            >
              {editandoInscritos ? "Listo" : "Cambiar"}
            </button>
          )}
        </div>

        {/* POR PAREJAS (0062): la lista es de parejas, y se forman con su panel. */}
        {parejas && !editandoInscritos && parejas.length > 0 && (
          <Tarjeta compacta>
            <ul className="space-y-1">
              {parejas.map((p) => (
                <li key={p.id} className="text-sm text-tinta">
                  <span className="font-semibold">{p.nombre}</span>
                  <span className="text-tinta-suave">
                    {" "}
                    · 1: {p.tablero1} · 2: {p.tablero2}
                  </span>
                </li>
              ))}
            </ul>
          </Tarjeta>
        )}
        {parejas && editandoInscritos && (
          <Tarjeta>
            <GestionParejas
              tournamentId={tournamentId}
              parejas={parejas}
              libres={socios
                .filter((s) => !s.inscrito)
                .map((s) => ({ ficha: s.ficha, nombre: s.nombre, invitado: s.invitado }))}
            />
          </Tarjeta>
        )}

        {(parejas ? parejas.length === 0 : inscritos.length === 0) && !editandoInscritos && (
          <Tarjeta compacta>
            <p className="text-sm text-tinta-suave">
              Todavía no hay nadie inscrito.
              {puedeCambiarInscritos ? " Pulsa Cambiar para apuntar gente." : ""}
            </p>
          </Tarjeta>
        )}

        {!parejas && !editandoInscritos && inscritos.length > 0 && (
          <Tarjeta compacta>
            <p className="text-sm text-tinta">
              {inscritos.map((s) => s.nombre).join(" · ")}
            </p>
          </Tarjeta>
        )}

        {!parejas && editandoInscritos && (
          <Tarjeta>
            <p className="mb-2 text-xs text-tinta-suave">
              {/* Aquí se decía con qué ELO empieza cada uno. Fuera desde el 2026-08-13:
                  el ELO del club se apagó para no confundirlo con el de la FACV (ver
                  `ranking/page.tsx`). Se sigue guardando en la base, solo no se enseña. */}
              La lista se cierra al generar la primera ronda.
            </p>
            <ul className="max-h-72 space-y-1 overflow-auto">
              {socios.map((s) => (
                <li key={s.ficha}>
                  <label className="flex items-center gap-3 rounded-lg p-1.5 hover:bg-tarjeta-suave">
                    <input
                      type="checkbox"
                      checked={s.inscrito}
                      disabled={pendiente}
                      onChange={(e) =>
                        ejecutar(() =>
                          cambiarInscripcion(tournamentId, s.ficha, e.target.checked)
                        )
                      }
                      className="h-5 w-5 accent-[#0369a1]"
                    />
                    <span className="min-w-0 flex-1 truncate text-sm text-tinta">
                      {s.nombre}
                    </span>
                    {s.invitado && (
                      <span className="shrink-0 rounded-full bg-tarjeta-suave px-2 py-0.5 text-xs text-tinta-suave">
                        invitado
                      </span>
                    )}
                    {/* Sin cifra al lado del nombre: era el ELO del club, apagado el
                        2026-08-13. Antes de eso se pintaba un "0" a quien no estaba
                        inscrito, que parecía un dato suyo y no lo era. */}
                  </label>
                </li>
              ))}
            </ul>
            <div className="mt-3">
              <AnadirInvitado tournamentId={tournamentId} />
            </div>
          </Tarjeta>
        )}
      </section>
      )}

      {/* LA RONDA DE CHESSPAIRINGS (2026-12-06): en el mismo sitio que las rondas de un
          torneo de la app, para que debajo queden cerrar y borrar como en todos. La pinta
          el servidor (`RondaChessPairings`) y llega hecha. */}
      {rondaFuera}

      {/* ---- Rondas ----
          UNA RONDA A LA VISTA, en una caja de filas como el calendario de Interclubs.
          Antes era una tarjeta de dos líneas por cruce y todas las rondas seguidas:
          un suizo de diez con cinco rondas son veinticinco tarjetas, la página no se
          acababa nunca y la clasificación —que es lo que se mira— quedaba a un scroll.
          Y crece sola: con once rondas serían cincuenta y cinco cruces. Cada cruce
          cabe ahora en una línea porque el color lo dicen el orden y los símbolos. */}
      {rondaActual && (
        <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-tinta-suave">
            Ronda {rondaActual.numero}
            {rondasTotales ? (
              <span className="font-normal normal-case"> de {rondasTotales}</span>
            ) : null}
          </h2>
          {/* SELECTOR DE RONDA, una a la vista. Todas seguidas estiraban la página
              hasta dejar fuera lo que se mira, que es la clasificación, y encima
              crece sola: un suizo de once rondas serían cincuenta y cinco cruces. */}
          {rondas.length > 1 && (
            <div className="flex flex-wrap gap-1">
              {rondas.map((r) => {
                const faltan = r.pares.some((p) => p.resultado === null);
                return (
                  <button
                    key={r.numero}
                    type="button"
                    onClick={() => {
                      setRondaPinchada(r.numero);
                      // A LA DIRECCIÓN, para que la clasificación (que pinta el servidor)
                      // salga tras esta ronda. La última, sin `?ronda`: es la de ahora.
                      const ultimaNumero = rondas[rondas.length - 1]?.numero;
                      router.replace(
                        r.numero === ultimaNumero
                          ? `/club/jugar/torneos/${tournamentId}`
                          : `/club/jugar/torneos/${tournamentId}?ronda=${r.numero}`,
                        { scroll: false }
                      );
                    }}
                    aria-current={r.numero === rondaActual.numero ? "true" : undefined}
                    className={`h-7 w-7 rounded-lg text-xs font-semibold tabular-nums transition duration-100 active:scale-[0.97] ${
                      r.numero === rondaActual.numero
                        ? "bg-acento-fuerte text-sobre-acento"
                        : "border border-borde bg-tarjeta text-tinta-suave hover:bg-tarjeta-suave"
                    }`}
                    // El punto marca las rondas a las que les falta algún resultado:
                    // sin esto, esconder las demás obliga a ir mirándolas una a una.
                    title={faltan ? `Ronda ${r.numero}, faltan resultados` : `Ronda ${r.numero}`}
                  >
                    {r.numero}
                    {faltan && <span aria-hidden>·</span>}
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <div className="overflow-hidden rounded-2xl border border-borde bg-tarjeta">
          {/* LA HORA DE LA RONDA. De aquí sale el aviso de "empieza en una hora":
              quien juega recibe el push (migración 0037) y, si está dentro de la
              app, la tarjeta de arriba. Sin hora, la ronda no avisa a nadie — que
              es como se comportaban todas antes de existir esta línea. */}
          {(puedePonerHora || rondaActual.fechaHora) && (
            <div className="flex flex-wrap items-center gap-2 border-b border-borde bg-tarjeta-suave px-3 py-1.5 text-xs">
              {puedePonerHora ? (
                <>
                  <label htmlFor={`hora-${rondaActual.id}`} className="text-tinta-suave">
                    Se juega
                  </label>
                  <input
                    id={`hora-${rondaActual.id}`}
                    // La `key` con el valor fuerza a rehacer el campo cuando el
                    // servidor manda otra hora: un `defaultValue` a secas se
                    // quedaría con la vieja después de guardar.
                    key={`${rondaActual.id}-${rondaActual.fechaHora ?? ""}`}
                    type="datetime-local"
                    defaultValue={paraElInput(rondaActual.fechaHora)}
                    disabled={pendiente}
                    // Al salir del campo y no en cada tecla: mientras se escribe,
                    // `datetime-local` da valor vacío, y eso guardaría "sin hora".
                    onBlur={(e) => {
                      if (e.target.value === paraElInput(rondaActual.fechaHora)) return;
                      ejecutar(() =>
                        ponerHoraDeRonda(tournamentId, rondaActual.id, e.target.value || null)
                      );
                    }}
                    className="rounded-lg border border-borde bg-tarjeta px-2 py-1 text-xs text-tinta"
                  />
                  <span className="text-tinta-suave">
                    {rondaActual.fechaHora
                      ? "· se avisa a quien juega una hora antes"
                      : "· sin hora no se avisa a nadie"}
                  </span>
                </>
              ) : (
                <span className="text-tinta-suave">
                  Se juega {diaYHora(rondaActual.fechaHora!)}
                </span>
              )}
            </div>
          )}
          {rondaActual.descansaNombre && (
            <p className="border-b border-borde bg-tarjeta-suave px-3 py-1.5 text-xs text-tinta-suave">
              Descansa {rondaActual.descansaNombre} ({rondaActual.descansaPuntos ?? "+1"})
            </p>
          )}
          {rondaActual.noJuegan.length > 0 && (
            <p className="border-b border-borde bg-tarjeta-suave px-3 py-1.5 text-xs text-tinta-suave">
              No juegan: {rondaActual.noJuegan.join(" · ")}
            </p>
          )}
          <ul className="divide-y divide-borde">
            {rondaActual.pares.map((p) => {
              // Botones de junta en esta fila: los de siempre, salvo en la mesa propia
              // de un jugador de la junta, donde esperan detrás de "Corregir como junta"
              // para que no los toque por costumbre en vez de proponer como los demás.
              const botonesJunta =
                puedeOrganizar &&
                estado !== "terminado" &&
                (!p.esJuntaYMia || corrigiendo.includes(p.id));
              // La propuesta sale UNA vez por fila: a la derecha si allí va el texto
              // del resultado, y si no (están los botones de junta), bajo los nombres.
              const propuestaALaDerecha =
                !botonesJunta && p.resultado === null && p.textoPropuesta !== null;
              const bajoLosNombres =
                p.resultado !== null
                  ? p.firmaTexto
                  : propuestaALaDerecha
                    ? null
                    : p.textoPropuesta;
              return (
              <Fragment key={p.id}>
              {p.encuentro && (
                <li className="bg-tarjeta-suave px-3 py-1 text-xs font-semibold text-tinta">{p.encuentro}</li>
              )}
              <li
                // Dos líneas en móvil y una desde `sm`: con los tres botones de
                // resultado al lado, dos nombres largos se quedaban en tres letras.
                className="flex flex-col gap-1 px-3 py-2 sm:flex-row sm:items-center sm:gap-3"
              >
                <span className="flex min-w-0 flex-1 items-center gap-2">
                  <span className="w-4 shrink-0 text-xs tabular-nums text-tinta-suave">
                    {p.mesa}
                  </span>
                  <span className="min-w-0">
                  <span className="block truncate text-sm text-tinta">
                    <span aria-hidden className="text-tinta-suave">
                      ♙
                    </span>{" "}
                    {p.blancasNombre}
                    <span className="text-tinta-suave"> · </span>
                    <span aria-hidden className="text-tinta-suave">
                      ♟
                    </span>{" "}
                    {p.negrasNombre}
                  </span>
                  {/* LA FIRMA: quién dio el resultado por bueno. En pequeño, porque lo
                      que se mira es el resultado; está para quien dude de él. */}
                  {bajoLosNombres && (
                    <span className="block truncate text-xs text-tinta-suave">
                      {bajoLosNombres}
                    </span>
                  )}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-2 pl-6 sm:pl-0">
                  {/* El enlace a las jugadas va en la fila de SU cruce, no suelto
                      debajo de la ronda: así se sabe de qué partida habla. */}
                  {/* JUGARLA EN LA APP, mientras no tenga resultado y solo si es
                      tuya. Ni los colores ni la cadencia se eligen aquí: los pone
                      el torneo. */}
                  {/* Con una propuesta pendiente NO: el resultado ya está dicho y falta
                      confirmarlo, y jugarla otra vez daría dos fuentes del mismo
                      resultado (el servidor también lo niega). */}
                  {/* PEDIR Y ACEPTAR (0059): "Jugar aquí" pide jugar al rival; si el rival
                      ya lo ha pedido, el mismo botón acepta y entráis los dos. */}
                  {p.esMia && p.resultado === null && p.propuesto === null && estado !== "terminado" &&
                    (p.peticion === "mia" ? (
                      <span className="text-xs text-tinta-suave">Esperando a tu rival…</span>
                    ) : (
                      <button
                        type="button"
                        disabled={pendiente}
                        onClick={() =>
                          ejecutar(async () => {
                            const r = await jugarEmparejamiento(p.id);
                            if (r.id) router.push(`/club/jugar/${r.id}`);
                            return r;
                          })
                        }
                        className="text-xs font-semibold text-acento-texto underline disabled:opacity-50"
                      >
                        {p.peticion === "suya" ? "Aceptar y jugar" : "Jugar aquí"}
                      </button>
                    ))}
                  {/* Jugada en la app y sin guardar: a la partida, donde está el botón de
                      guardarla (0059); subirla a mano crearía otra copia. */}
                  {p.esMia && p.resultado !== null && (
                    <Link
                      href={
                        p.gameId
                          ? `/club/partidas/${p.gameId}`
                          : p.liveId
                            ? `/club/jugar/${p.liveId}`
                            : `/club/partidas/nueva?emparejamiento=${p.id}`
                      }
                      title={
                        p.gameId ? "Ver tus jugadas" : p.liveId ? "Ver la partida y guardarla" : "Subir tus jugadas"
                      }
                      className="text-xs text-acento-texto underline"
                    >
                      {p.gameId ? "Ver jugadas" : p.liveId ? "Ver partida" : "Subir jugadas"}
                    </Link>
                  )}
                  {botonesJunta ? (
                    <span className="flex gap-1">
                      {(["1", "0.5", "0"] as const).map((valor) => (
                        <button
                          key={valor}
                          type="button"
                          disabled={pendiente}
                          onClick={() =>
                            ejecutar(() =>
                              anotarResultado(
                                tournamentId,
                                p.id,
                                p.resultado === valor && p.incomparecencia === null ? null : valor
                              )
                            )
                          }
                          aria-pressed={p.resultado === valor && p.incomparecencia === null}
                          aria-label={`${
                            valor === "1"
                              ? "Ganan blancas"
                              : valor === "0.5"
                                ? "Tablas"
                                : "Ganan negras"
                          }${p.propuesto === valor ? " (lo ha apuntado un jugador)" : ""}`}
                          // EL PROPUESTO, CON UN ARO: la junta lo da por bueno de un toque
                          // sin tener que traducir "ganó él" a blancas o negras. El aro no
                          // se ve con lector de pantalla: por eso va también en la etiqueta.
                          title={p.propuesto === valor ? "Lo que ha apuntado un jugador" : undefined}
                          className={`w-10 rounded-lg px-1 py-1 text-xs font-semibold transition duration-100 active:scale-[0.97] disabled:opacity-50 ${
                            p.resultado === valor && p.incomparecencia === null
                              ? "bg-acento-fuerte text-sobre-acento"
                              : `border border-borde bg-tarjeta text-tinta-suave${
                                  p.propuesto === valor ? " ring-2 ring-acento" : ""
                                }`
                          }`}
                        >
                          {valor === "1" ? "1-0" : valor === "0.5" ? "½" : "0-1"}
                        </button>
                      ))}
                      {/* INCOMPARECENCIA (0060): la apunta la junta, como árbitro. Con
                          una puesta, los botones de al lado no se marcan: no se jugó. */}
                      <select
                        aria-label={`Incomparecencia en la mesa ${p.mesa}`}
                        value={p.incomparecencia ?? ""}
                        disabled={pendiente}
                        onChange={(e) => {
                          const v = e.target.value as "" | "blancas" | "negras" | "ambas";
                          ejecutar(() =>
                            v === ""
                              ? anotarResultado(tournamentId, p.id, null)
                              : anotarResultado(tournamentId, p.id, null, v)
                          );
                        }}
                        className={`rounded-lg border px-1 py-1 text-xs ${
                          p.incomparecencia
                            ? "border-acento-fuerte bg-acento-fuerte text-sobre-acento"
                            : "border-borde bg-tarjeta text-tinta-suave"
                        }`}
                      >
                        <option value="">{p.incomparecencia ? "Quitar" : "No vino…"}</option>
                        <option value="blancas">No vino blancas (−/+)</option>
                        <option value="negras">No vino negras (+/−)</option>
                        <option value="ambas">No vino ninguno (−/−)</option>
                      </select>
                      {/* "Corregir como junta" en tu propia mesa se puede cerrar: si no,
                          los botones se quedaban abiertos hasta recargar (pulido de la 0057). */}
                      {p.esJuntaYMia && (
                        <button
                          type="button"
                          onClick={() => setCorrigiendo((ids) => ids.filter((x) => x !== p.id))}
                          className="px-1 text-xs text-tinta-suave underline"
                        >
                          Listo
                        </button>
                      )}
                    </span>
                  ) : (
                    <>
                    {/* Ancho fijo para que los resultados queden en columna: en una
                        lista larga, cifras que bailan de sitio obligan a buscarlas. La
                        propuesta es más larga y en gris: no es un resultado todavía. */}
                    <span
                      className={`text-right tabular-nums ${
                        propuestaALaDerecha
                          ? "min-w-16 text-xs text-tinta-suave"
                          : `w-16 text-sm font-semibold ${
                              p.resultado === null ? "text-tinta-suave" : "text-tinta"
                            }`
                      }`}
                    >
                      {p.incomparecencia
                        ? MARCA_INCOMPARECENCIA[p.incomparecencia]
                        : p.resultado === "1"
                        ? "1-0"
                        : p.resultado === "0.5"
                          ? "½-½"
                          : p.resultado === "0"
                            ? "0-1"
                            : (p.textoPropuesta ?? "—")}
                    </span>
                    {p.esJuntaYMia && puedeOrganizar && estado !== "terminado" && (
                      <button
                        type="button"
                        onClick={() => setCorrigiendo((ids) => [...ids, p.id])}
                        className="text-xs text-tinta-suave underline"
                      >
                        Corregir como junta
                      </button>
                    )}
                    </>
                  )}
                </span>
              </li>
              </Fragment>
              );
            })}
          </ul>
        </div>
        </section>
      )}

      {/* ---- Acciones del organizador ---- */}
      {puedeOrganizar && estado !== "terminado" && (
        <div className="space-y-2 pt-2 max-lg:order-1">
          {quedanRondas ? (
            <Boton
              variante="degradado"
              className="w-full"
              disabled={pendiente || inscritos.length < 2 || faltanResultados || rondaVacia !== null}
              // Se olvida también el panel abierto: si no, borrar luego la ronda 1
              // —que devuelve el torneo a inscripción— lo haría reaparecer solo.
              onClick={() => {
                setAbriendoInscritos(false);
                ejecutar(() => generarRonda(tournamentId));
              }}
            >
              {pendiente ? "Trabajando…" : `Generar ronda ${rondasHechas + 1}`}
            </Boton>
          ) : (
            <p className="px-1 text-sm text-tinta-suave">
              {rondasTotales === 1
                ? "El torneo es de una sola ronda y ya está generada."
                : `El torneo ya tiene sus ${rondasTotales} rondas.`}
            </p>
          )}

          {/* Solo si de verdad quedan rondas: con las rondas agotadas, "no se puede
              emparejar la ronda siguiente" hablaba de una ronda que no existe. */}
          {faltanResultados && quedanRondas && (
            <p className="px-1 text-xs text-tinta-suave">
              Falta anotar resultados
              {sinConfirmar > 0 ? ` (${sinConfirmar} sin confirmar)` : ""}: no se puede
              emparejar la ronda siguiente con datos a medias.
            </p>
          )}
          {/* Una ronda sin partidas: o se está guardando ahora mismo, o se quedó a medias
              (el servidor tampoco deja generar la siguiente, ver `decidirRonda`). */}
          {rondaVacia !== null && (
            <p className="px-1 text-xs text-tinta-suave">
              La ronda {rondaVacia} no tiene partidas. Si en unos segundos sigue así, bórrala
              con «Borrar ronda {rondaVacia}» y genérala otra vez.
            </p>
          )}
          {/* EL AVISO ANTES DE GENERAR, que es cuando sirve: enterarse de que la ronda
              repite partidas cuando ya está generada obliga a borrarla, y borrar una
              ronda con resultados reescribe la clasificación. */}
          {avisoSuizo && (
            <p className="px-1 text-xs text-tinta-suave">{avisoSuizo}</p>
          )}
          {inscritos.length < 2 && (
            <p className="px-1 text-xs text-tinta-suave">
              Hacen falta al menos dos inscritos.
            </p>
          )}
          {cambioManual && (
            <CambiarEmparejamiento
              // Con otra ronda (o la misma rehecha), el editor nace otra vez de lo guardado.
              key={`${cambioManual.roundId}-${cambioManual.mesas.map((m) => m.blancas + m.negras).join()}-${cambioManual.descansa}`}
              tournamentId={tournamentId}
              {...cambioManual}
            />
          )}

          <div className="flex flex-wrap gap-2">
            {/* BORRAR LA ULTIMA RONDA, EN DOS PASOS Y DICIENDO QUE SE LLEVA.
                Antes era un solo clic, y ademas justo al lado de "Cerrar el torneo":
                dos botones grises pegados, uno deshace y el otro cierra. Y si la ronda
                tenia resultados anotados, se iban con ella SIN AVISAR — que no es un
                detalle, porque el ELO del club no se guarda, se recalcula de los
                emparejamientos (ver `leerRanking`), asi que borrar resultados reescribe
                el ranking. Es la misma razon por la que un torneo jugado no se puede
                borrar; aqui no se prohibe —a veces hay que deshacer una ronda mal
                emparejada— pero se dice antes. */}
            {rondasHechas > 0 &&
              (confirmandoRonda ? (
                <div className="flex w-full flex-wrap items-center gap-2">
                  <p className="min-w-0 flex-1 text-sm text-tinta">
                    ¿Borrar la ronda {numeroUltima}?
                    {resultadosQueSePierden > 0 &&
                      ` Se pierden ${resultadosQueSePierden} resultado${
                        resultadosQueSePierden === 1 ? "" : "s"
                      } y el ranking del club cambia.`}
                    {propuestasQueSePierden > 0 &&
                      ` Se pierde${propuestasQueSePierden === 1 ? "" : "n"} también ${propuestasQueSePierden} resultado${
                        propuestasQueSePierden === 1 ? "" : "s"
                      } apuntado${propuestasQueSePierden === 1 ? "" : "s"} sin confirmar.`}
                    {partidasEnlazadas > 0 &&
                      ` ${partidasEnlazadas} partida${
                        partidasEnlazadas === 1 ? "" : "s"
                      } del repositorio se quedan sin torneo (no se borran).`}
                  </p>
                  <Boton
                    variante="secundario"
                    className="text-sm"
                    disabled={pendiente}
                    onClick={() => {
                      setConfirmandoRonda(false);
                      ejecutar(() => borrarUltimaRonda(tournamentId, numeroUltima));
                    }}
                  >
                    {pendiente ? "Borrando…" : "Sí, borrarla"}
                  </Boton>
                  <Boton
                    variante="secundario"
                    className="text-sm"
                    disabled={pendiente}
                    onClick={() => setConfirmandoRonda(false)}
                  >
                    No
                  </Boton>
                </div>
              ) : (
                <Boton
                  variante="secundario"
                  className="text-sm"
                  disabled={pendiente}
                  onClick={() => setConfirmandoRonda(true)}
                >
                  Borrar ronda {numeroUltima}
                </Boton>
              ))}
            {rondasHechas > 0 && !faltanResultados && (
              <Boton
                variante="secundario"
                className="text-sm"
                disabled={pendiente}
                onClick={() => ejecutar(() => cambiarEstadoTorneo(tournamentId, "terminado"))}
              >
                Cerrar el torneo
              </Boton>
            )}
          </div>
          {sistema === "suizo" && rondasHechas > 0 && (
            <p className="px-1 text-xs text-tinta-suave">
              En un suizo puedes cerrar cuando quieras, no hace falta agotar las rondas.
            </p>
          )}
        </div>
      )}

      {/* CERRADO: DECIR QUE POR ESO NO HAY BOTONES.
          Al cerrar el torneo desaparece el bloque entero de arriba —generar ronda,
          borrar ronda, poner hora— y no quedaba ni una palabra explicandolo. Con
          "Cerrar el torneo" pegado a "Borrar ronda", cerrar sin querer y quedarse sin
          poder borrar la ronda es un camino de un solo clic, y desde dentro parece que
          la app no te deja. */}
      {puedeOrganizar && estado === "terminado" && (
        <div className="space-y-2 pt-2 max-lg:order-1">
          <p className="px-1 text-sm text-tinta-suave">
            El torneo está cerrado: por eso no se pueden generar ni borrar rondas.
            Reábrelo para volver a tocarlas.
          </p>
          <Boton
            variante="secundario"
            className="w-full text-sm"
            disabled={pendiente}
            onClick={() => ejecutar(() => cambiarEstadoTorneo(tournamentId, "en_curso"))}
          >
            Reabrir el torneo
          </Boton>
        </div>
      )}

      {/* CERRARLO TAMBIÉN ES NUESTRO (2026-12-01). Va abajo, antes de borrar, como en
          los de la app (2026-12-06). El bloque de gestión de abajo solo
          sale en los torneos de la app (`puedeOrganizar`), y con él se iba también
          "Cerrar el torneo": el Social Fomento 2026 terminó en ChessPairings y aquí
          seguía "en curso", sin forma de cerrarlo ni de que saliera el borrador de
          la crónica para la junta (que sí sabe leer el podio de ChessPairings).
          Cerrar no toca rondas ni resultados, que siguen siendo de allí. */}
      {organizadoEn === "chesspairings" && esJunta && (
        <div className="border-t border-borde pt-3 max-lg:order-1">
          {estado === "terminado" ? (
            <>
              <p className="text-sm text-tinta-suave">
                El torneo está cerrado. La clasificación final se sigue viendo aquí.
              </p>
              <Boton
                variante="secundario"
                className="mt-2 text-sm"
                disabled={pendiente}
                onClick={() => ejecutar(() => cambiarEstadoTorneo(tournamentId, "en_curso"))}
              >
                Reabrir el torneo
              </Boton>
            </>
          ) : (
            <>
              <p className="text-sm text-tinta-suave">
                Cuando haya terminado la última ronda en ChessPairings, ciérralo aquí:
                dejará de salir como «en curso» y la junta recibirá el borrador de la
                crónica con el podio para revisarlo.
              </p>
              <Boton
                variante="secundario"
                className="mt-2 text-sm"
                disabled={pendiente}
                onClick={() => ejecutar(() => cambiarEstadoTorneo(tournamentId, "terminado"))}
              >
                Cerrar el torneo
              </Boton>
            </>
          )}
        </div>
      )}

      {/* BORRAR EL TORNEO: la junta o quien lo creó (y un admin), también con resultados
          (2026-12-06). Solo se niega con una partida jugándose en la app; eso lo dice el
          servidor. */}
      {puedeBorrar && (
        <div className="border-t border-borde pt-3 max-lg:order-1">
          {confirmandoBorrar ? (
            <div className="flex flex-wrap items-center gap-2">
              <p className="min-w-0 flex-1 text-sm text-tinta">
                {conResultados
                  ? "Este torneo ya tiene resultados: se borran el torneo, sus rondas y todos sus resultados (las partidas guardadas en el repositorio se quedan). No se puede deshacer. ¿Borrarlo?"
                  : "¿Borrar el torneo con sus rondas? No se puede deshacer."}
              </p>
              <Boton
                variante="secundario"
                className="text-sm"
                disabled={pendiente}
                onClick={() =>
                  ejecutar(async () => {
                    const r = await borrarTorneoInterno(tournamentId);
                    if (!r.error) router.push("/club/jugar/torneos");
                    return r;
                  })
                }
              >
                Sí, borrar
              </Boton>
              <Boton
                variante="secundario"
                className="text-sm"
                disabled={pendiente}
                onClick={() => setConfirmandoBorrar(false)}
              >
                No
              </Boton>
            </div>
          ) : (
            // UN BOTÓN DE VERDAD, EN ROJO (2026-12-06): como enlace subrayado en gris
            // no se encontraba. Sigue pidiendo confirmación antes de borrar.
            <Boton
              variante="secundario"
              className="border-peligro text-sm text-peligro-texto"
              onClick={() => setConfirmandoBorrar(true)}
            >
              Borrar el torneo
            </Boton>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Cambiar el formato (sistema y, en suizo, rondas) antes de empezar. Componente aparte
 * para poder darle `key`: su estado nace de lo guardado y se rehace cuando cambia.
 */
function ControlFormato({
  tournamentId,
  sistema,
  rondasTotales,
  byesMedioPunto,
  rondasFinalesSinBye,
  porParejas,
  pendiente,
  ejecutar,
}: {
  tournamentId: string;
  sistema: "liguilla" | "suizo";
  rondasTotales: number | null;
  byesMedioPunto: number;
  rondasFinalesSinBye: number;
  /** Por parejas (0062) no hay descansos pedidos: su regla no se enseña. */
  porParejas: boolean;
  pendiente: boolean;
  ejecutar: (accion: () => Promise<{ error?: string; aviso?: string }>) => void;
}) {
  const [formatoSuizo, setFormatoSuizo] = useState(sistema === "suizo");
  const [rondasElegidas, setRondasElegidas] = useState(String(rondasTotales ?? 5));
  const [medioPunto, setMedioPunto] = useState(String(byesMedioPunto));
  const [finales, setFinales] = useState(String(rondasFinalesSinBye));
  return (
    <Tarjeta compacta>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const n = Number(rondasElegidas);
          ejecutar(() =>
            cambiarFormato(
              tournamentId,
              formatoSuizo
                ? porParejas
                  ? { sistema: "suizo", rondas: n }
                  : {
                      sistema: "suizo",
                      rondas: n,
                      byesMedioPunto: Number(medioPunto),
                      rondasFinalesSinBye: Number(finales),
                    }
                : { sistema: "liguilla" }
            )
          );
        }}
      >
        <div className="flex flex-col gap-1">
          <label htmlFor="formato-sistema" className="text-xs font-medium text-tinta">
            Formato
          </label>
          <select
            id="formato-sistema"
            value={formatoSuizo ? "suizo" : "liguilla"}
            onChange={(e) => setFormatoSuizo(e.target.value === "suizo")}
            disabled={pendiente}
            className="rounded-lg border border-borde bg-tarjeta px-2 py-1.5 text-sm text-tinta"
          >
            <option value="suizo">Suizo</option>
            <option value="liguilla">Liguilla</option>
          </select>
        </div>
        {formatoSuizo && (
          <div className="flex flex-col gap-1">
            <label htmlFor="formato-rondas" className="text-xs font-medium text-tinta">
              Rondas
            </label>
            <input
              id="formato-rondas"
              type="number"
              min={1}
              max={15}
              required
              value={rondasElegidas}
              onChange={(e) => setRondasElegidas(e.target.value)}
              disabled={pendiente}
              className="w-20 rounded-lg border border-borde bg-tarjeta px-2 py-1.5 text-sm text-tinta"
            />
          </div>
        )}
        {/* LA REGLA DEL DESCANSO PEDIDO (0060): cuántos de medio punto tiene cada uno y en
            cuántas rondas finales no puntúan. Lo decide la junta en cada torneo. */}
        {formatoSuizo && !porParejas && (
          <div className="flex flex-col gap-1">
            <label htmlFor="formato-byes" className="text-xs font-medium text-tinta">
              Descansos de ½
            </label>
            <input
              id="formato-byes"
              type="number"
              min={0}
              max={15}
              required
              value={medioPunto}
              onChange={(e) => setMedioPunto(e.target.value)}
              disabled={pendiente}
              className="w-20 rounded-lg border border-borde bg-tarjeta px-2 py-1.5 text-sm text-tinta"
            />
          </div>
        )}
        {formatoSuizo && !porParejas && (
          <div className="flex flex-col gap-1">
            <label htmlFor="formato-finales" className="text-xs font-medium text-tinta">
              Últimas rondas sin ½
            </label>
            <input
              id="formato-finales"
              type="number"
              min={0}
              max={15}
              required
              value={finales}
              onChange={(e) => setFinales(e.target.value)}
              disabled={pendiente}
              className="w-20 rounded-lg border border-borde bg-tarjeta px-2 py-1.5 text-sm text-tinta"
            />
          </div>
        )}
        <Boton variante="secundario" type="submit" className="text-sm" disabled={pendiente}>
          Guardar formato
        </Boton>
      </form>
    </Tarjeta>
  );
}
