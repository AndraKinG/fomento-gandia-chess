import Link from "next/link";
import { Tarjeta } from "@/components/ui/Tarjeta";
import { createServerSupabase } from "@/lib/supabase/server";
import { nombreDeFila } from "@/lib/club/nombre-socio";
import { leerTorneoChessPairings } from "@/lib/import/chesspairings-leer";
import { buscarFicha, indicePorNombre } from "@/lib/import/cruzar-nombres";
import { RefrescarCada } from "@/components/club/RefrescarCada";

/**
 * La clasificación y los emparejamientos de un torneo presencial, traídos de la página
 * pública de ChessPairings y pintados AQUÍ.
 *
 * POR QUÉ NO SE MANDA A LA GENTE FUERA: su página está enlazada, pero un socio que abre el
 * torneo del club quiere ver cómo va sin salir de la app — y sobre todo quiere verse a sí
 * mismo. Aquí sus filas salen con **el mote del club** y enlazan a su ficha.
 *
 * SIN CLAVE NI CUENTA: se lee su página pública, así que **el torneo lo puede haber creado
 * cualquiera con su propia cuenta de ChessPairings**. Es lo que pidió el propietario: que
 * organice quien organice, sin pasar por él. Ver `chesspairings-leer.ts`.
 *
 * EL CRUCE CON NUESTRAS FICHAS: primero por **FIDE ID** cuando su tabla de inscritos lo
 * trae —exacto, sin discusión— y si no, por **nombre** con `buscarFicha`, que es el mismo
 * cruce tolerante que resolvió los cuatro nombres mutilados de las actas de chess-results.
 * Hace falta el de nombre porque su columna de FIDE ID viene vacía en los torneos de
 * jugadores sin federar, que en el club son once.
 *
 * SI SU PÁGINA FALLA NO SE ROMPE NADA: se enseña el enlace, que es lo que había antes.
 */

/** "1", "0.5", "0" → lo que se pinta en la mesa, desde las blancas. */
const MARCA: Record<string, string> = { "1": "1–0", "0.5": "½–½", "0": "0–1" };

/**
 * LA MISMA DISTRIBUCIÓN QUE UN TORNEO DE LA APP (2026-12-06, petición del propietario): la
 * ronda va en la columna ancha, debajo de la información del torneo, y la clasificación
 * en la de al lado. Por eso esto son tres piezas —leer una vez, y pintar la ronda y la
 * clasificación donde toque— y no un bloque que lo pone todo a lo ancho.
 */
type Lectura = Awaited<ReturnType<typeof leerTorneoChessPairings>>;
type Socio = { ficha: string; nombre: string };
export type DatosChessPairings = {
  urlPublica: string;
  rutaTorneo: string;
  lectura: Lectura;
  /** El socio del club que hay detrás de uno de sus jugadores, si es uno de los nuestros. */
  socioDe: (idJugador: number | null, nombreSuyo: string) => Socio | null;
};

/** Lee su página y prepara el cruce con nuestras fichas. null si no hay enlace. */
export async function cargarChessPairings({
  urlPublica,
  rutaTorneo,
  ronda,
}: {
  urlPublica: string | null;
  /** La ruta de esta pantalla, para los enlaces de las rondas (`?ronda=N`). */
  rutaTorneo: string;
  /** La ronda pedida en la dirección; sin ella, la en curso. */
  ronda?: number;
}): Promise<DatosChessPairings | null> {
  if (!urlPublica) return null;

  const lectura = await leerTorneoChessPairings(urlPublica, ronda);
  if (lectura.error) {
    return { urlPublica, rutaTorneo, lectura, socioDe: () => null };
  }

  // NUESTROS MOTES. Dos vías de cruce, y las dos hacen falta: el FIDE ID es exacto pero
  // solo lo tienen los federados, y el nombre cubre al resto.
  const supabase = await createServerSupabase();
  const { data: fichas } = await supabase
    .from("players")
    .select("id, nombre, apodo, fide_id")
    .eq("activo", true);
  const porFide = new Map<string, Socio>();
  for (const f of fichas ?? []) {
    if (f.fide_id) {
      porFide.set(String(f.fide_id), { ficha: f.id as string, nombre: nombreDeFila(f) });
    }
  }
  const porNombre = new Map(
    (fichas ?? []).map((f) => [f.id as string, { ficha: f.id as string, nombre: nombreDeFila(f) }])
  );
  const indice = indicePorNombre(
    (fichas ?? []).map((f) => ({ id: f.id as string, nombre: f.nombre as string }))
  );
  /** Los datos de su tabla de inscritos, indexados por el id que usa su página. */
  const fidePorJugador = new Map(
    lectura.inscritos
      .filter((i) => i.idJugador !== null && i.fideId !== null)
      .map((i) => [i.idJugador as number, i.fideId as string])
  );

  const socioDe = (idJugador: number | null, nombreSuyo: string) => {
    const fide = idJugador === null ? undefined : fidePorJugador.get(idJugador);
    if (fide) {
      const porId = porFide.get(fide);
      if (porId) return porId;
    }
    const encontrada = buscarFicha(nombreSuyo, indice);
    return encontrada ? (porNombre.get(encontrada) ?? null) : null;
  };

  return { urlPublica, rutaTorneo, lectura, socioDe };
}

/**
 * La ronda (o el aviso si su página falla), para la columna ancha. Lleva el refresco de
 * cada minuto: es la pieza que se pinta siempre.
 */
export function RondaChessPairings({ datos }: { datos: DatosChessPairings }) {
  const { lectura, urlPublica, rutaTorneo, socioDe } = datos;

  if (lectura.error) {
    // SE DICE QUÉ PASA Y QUÉ HACER: un hueco en blanco donde debería estar la
    // clasificación se lee como que la app está rota.
    const texto =
      lectura.error === "no-existe"
        ? "Ese torneo ya no está en ChessPairings: se ha borrado allí, o el enlace ha cambiado."
        : lectura.error === "vacio"
          ? "Ese enlace no lleva a un torneo con datos. Comprueba que el torneo esté como público en ChessPairings."
          : "No se ha podido conectar con ChessPairings.";
    return (
      <Tarjeta compacta>
        <p className="text-sm text-tinta-suave">{texto}</p>
        <p className="mt-1 text-xs text-tinta-suave">
          Las inscripciones de este torneo siguen aquí. Cambia el enlace o borra el torneo
          si ya no va a jugarse.
        </p>
        <p className="mt-1 text-sm">
          <a
            href={urlPublica}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-acento-texto underline"
          >
            Abrir su página ↗
          </a>
        </p>
      </Tarjeta>
    );
  }

  return (
    <div className="space-y-2">
      {/* SE ACTUALIZA SOLO mientras la pestaña esté delante: el servidor recachea cada
          60 s, pero eso no repinta una pantalla ya abierta. */}
      <RefrescarCada segundos={60} />
      {lectura.emparejamientos.length > 0 && (
        <section className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-tinta-suave">
              {lectura.rondaMostrada ? `Ronda ${lectura.rondaMostrada}` : "Emparejamientos"}
              {lectura.rondaMostrada &&
                lectura.ronda &&
                lectura.rondaMostrada < lectura.ronda && (
                  <span className="ml-2 font-normal normal-case tracking-normal">· jugada</span>
                )}
            </h2>
            {lectura.ronda && lectura.ronda > 1 && (
              <SelectorRonda
                rutaTorneo={rutaTorneo}
                enCurso={lectura.ronda}
                mostrada={lectura.rondaMostrada ?? lectura.ronda}
              />
            )}
          </div>
          <Tarjeta compacta>
            <ul className="divide-y divide-borde">
              {lectura.emparejamientos.map((m) => {
                const b = m.blancas ? socioDe(m.blancas.idJugador, m.blancas.nombre) : null;
                const n = m.negras ? socioDe(m.negras.idJugador, m.negras.nombre) : null;
                return (
                  <li key={m.mesa} className="flex items-center gap-2 py-1.5 text-sm">
                    <span className="w-6 shrink-0 text-xs tabular-nums text-tinta-suave">
                      {m.mesa}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-tinta">
                      {b?.nombre ?? m.blancas?.nombre ?? ""}
                    </span>
                    <span className="shrink-0 tabular-nums text-tinta-suave">
                      {m.esBye ? "descansa" : m.resultado ? MARCA[m.resultado] : "—"}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-right text-tinta">
                      {m.esBye ? "" : (n?.nombre ?? m.negras?.nombre ?? "")}
                    </span>
                  </li>
                );
              })}
            </ul>
          </Tarjeta>
        </section>
      )}
    </div>
  );
}

/** La clasificación y la nota de dónde salen los datos, para la columna de al lado. */
export function ClasificacionChessPairings({ datos }: { datos: DatosChessPairings }) {
  const { lectura, urlPublica, socioDe } = datos;
  if (lectura.error) return null;
  const hayDesempates = lectura.clasificacion.some((f) => f.buc1 !== null || f.sb !== null);

  return (
    <div className="space-y-2">
      <section className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2 px-1">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-tinta-suave">
            Clasificación
          </h2>
          {lectura.ronda && lectura.rondasTotales && (
            <p className="text-xs text-tinta-suave">
              Ronda {lectura.ronda} de {lectura.rondasTotales}
            </p>
          )}
        </div>
        {lectura.clasificacion.length === 0 ? (
          <Tarjeta compacta>
            {/* SE DISTINGUE "AÚN NO HA EMPEZADO" DE "AÚN NO SE HA INSCRITO NADIE": en el
                periodo de inscripción —dos semanas en el social de lentas— decir "la
                habrá en cuanto se juegue la primera ronda" deja al club sin saber si
                alguien se ha apuntado ya, que es justo lo que quiere mirar entonces. */}
            <p className="text-sm text-tinta-suave">
              {lectura.inscritos.length === 0
                ? "Todavía no hay nadie inscrito allí. Aparecerán aquí según se vayan apuntando."
                : `${lectura.inscritos.length} inscritos. La clasificación saldrá al jugarse la primera ronda.`}
            </p>
          </Tarjeta>
        ) : (
          <Tarjeta compacta>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-tinta-suave">
                    <th className="pb-1 pr-2 font-medium">#</th>
                    <th className="pb-1 pr-2 font-medium">Jugador</th>
                    <th className="pb-1 pr-2 text-right font-medium">Pts</th>
                    {/* LOS DESEMPATES SON LOS SUYOS y no se recalculan: los saca su motor
                        con 28 sistemas, y hacer aquí nuestra cuenta sería pedir dos
                        opiniones sobre lo mismo. */}
                    {hayDesempates && (
                      <>
                        <th
                          className="hidden pb-1 pr-2 text-right font-medium sm:table-cell"
                          title="Buchholz cortado"
                        >
                          Buc1
                        </th>
                        <th
                          className="hidden pb-1 text-right font-medium sm:table-cell"
                          title="Sonneborn-Berger"
                        >
                          SB
                        </th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {lectura.clasificacion.map((f) => {
                    const socio = socioDe(f.idJugador, f.nombre);
                    return (
                      <tr key={f.idJugador ?? f.posicion} className="border-t border-borde">
                        <td className="py-1.5 pr-2 tabular-nums text-tinta-suave">
                          {f.posicion}
                        </td>
                        <td className="py-1.5 pr-2 text-tinta">
                          <span className="flex flex-wrap items-baseline gap-x-2">
                            {socio ? (
                              <Link
                                href={`/club/socios/${socio.ficha}`}
                                className="font-semibold text-acento-texto hover:underline"
                              >
                                {socio.nombre}
                              </Link>
                            ) : (
                              <span>{f.nombre}</span>
                            )}
                            {f.rating ? (
                              <span className="text-xs tabular-nums text-tinta-suave">
                                {f.rating}
                              </span>
                            ) : null}
                          </span>
                        </td>
                        <td className="py-1.5 pr-2 text-right font-semibold tabular-nums text-tinta">
                          {f.puntos}
                        </td>
                        {hayDesempates && (
                          <>
                            <td className="hidden py-1.5 pr-2 text-right tabular-nums text-tinta-suave sm:table-cell">
                              {f.buc1 ?? "—"}
                            </td>
                            <td className="hidden py-1.5 text-right tabular-nums text-tinta-suave sm:table-cell">
                              {f.sb ?? "—"}
                            </td>
                          </>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Tarjeta>
        )}
      </section>
      <p className="px-1 text-xs text-tinta-suave">
        Datos de ChessPairings, que es donde se lleva el torneo. Se actualizan cada minuto
        mientras tengas esta pantalla delante.{" "}
        <a
          href={urlPublica}
          target="_blank"
          rel="noopener noreferrer"
          className="text-acento-texto underline"
        >
          Su página oficial ↗
        </a>
      </p>
    </div>
  );
}

/**
 * Los botones para cambiar de ronda: 1 · 2 · 3, hasta la EN CURSO (2026-11-06, petición del
 * propietario). Las que aún no se han emparejado no salen: allí no hay nada que ver.
 *
 * SON ENLACES, NO ESTADO DEL NAVEGADOR: la ronda va en la dirección (`?ronda=2`), así que
 * se puede compartir, "atrás" en el móvil vuelve a la anterior y el refresco de cada minuto
 * (`RefrescarCada`) se queda en la ronda que se estaba mirando. La en curso enlaza a la
 * dirección limpia, que es la que se comparte del torneo.
 *
 * `scroll={false}`: la ronda está a media pantalla; sin esto, cada toque subiría arriba del
 * todo y habría que volver a bajar a buscarla.
 */
function SelectorRonda({
  rutaTorneo,
  enCurso,
  mostrada,
}: {
  rutaTorneo: string;
  enCurso: number;
  mostrada: number;
}) {
  return (
    <nav aria-label="Cambiar de ronda" className="flex flex-wrap gap-1">
      {Array.from({ length: enCurso }, (_, i) => i + 1).map((n) => {
        const activa = n === mostrada;
        return (
          <Link
            key={n}
            href={n === enCurso ? rutaTorneo : `${rutaTorneo}?ronda=${n}`}
            scroll={false}
            aria-current={activa ? "page" : undefined}
            aria-label={`Ronda ${n}${n === enCurso ? " (en curso)" : ""}`}
            className={`min-w-9 rounded-lg px-2.5 py-1 text-center text-sm font-semibold tabular-nums transition duration-100 ${
              activa
                ? "bg-acento-fuerte text-sobre-acento"
                : "border border-borde bg-tarjeta text-tinta-suave hover:bg-tarjeta-suave"
            }`}
          >
            {n}
          </Link>
        );
      })}
    </nav>
  );
}
