import { createAdminClient } from "@/lib/supabase/admin";
import { parseOrdenFuerzaFACV, URL_OF_CLUB } from "@/lib/import/facv-orden-fuerza";
import { fetchConLimite, motivoHttp } from "@/lib/import/red";
import {
  avisoCruceAproximado,
  buscarFichaDelOrden,
  fideCompatible,
  indicePorNombre,
} from "@/lib/import/cruzar-nombres";
import { avisosBajasEnOrden } from "@/lib/import/bajas-en-orden";
import { leerOrdenesAnteriores } from "@/lib/import/ordenes-anteriores";
import { AVISO_FACV_ORDEN_VIEJO, esOrdenDeOtraTemporada } from "@/lib/temporada-nueva";

/**
 * Lógica interna (sin gate de autorización) que descarga la página pública
 * del orden de fuerza oficial FACV del club, la parsea y sincroniza
 * `force_order` de la temporada activa: crea jugadores que no existan,
 * actualiza número/bis/elo_oficial de los que ya estén en la temporada y
 * avisa (sin borrar) de los que ya no aparecen en la página.
 *
 * SI LA FACV ENSEÑA EL ORDEN DE UNA TEMPORADA ANTERIOR, NO SE APLICA NADA y se devuelve
 * `ordenDeOtraTemporada: true` con `AVISO_FACV_ORDEN_VIEJO` (revisión final del
 * Interclubs 2027, ver `esOrdenDeOtraTemporada`). Esta sincronización nunca borra filas,
 * así que un orden viejo metido en la temporada nueva se quedaba para siempre. Con la
 * temporada vacía, el día que la FACV publique el nuevo entra entero, sin choques.
 *
 * NO exportar directamente desde una acción de servidor sin comprobar antes
 * que quien invoca es admin (ver `src/app/admin/orden-fuerza/actions.ts`).
 */
export async function sincronizarOrdenFuerzaFACVCore(
  opciones: {
    /**
     * Saltarse la comprobación de "orden de la temporada pasada". SOLO para el botón del
     * admin con la casilla marcada (la FACV ya publicó y se parece mucho al anterior). El
     * cron y "Abrir temporada" nunca lo pasan.
     */
    importarAunqueParezcaViejo?: boolean;
  } = {}
): Promise<{
  creados: number;
  actualizados: number;
  avisos?: string[];
  /** La FACV aún enseña el orden de una temporada anterior: no se ha tocado nada. */
  ordenDeOtraTemporada?: boolean;
  error?: string;
}> {
  try {
    const pagina = await fetchConLimite(URL_OF_CLUB, {
      headers: { "user-agent": "Mozilla/5.0" },
    });
    if (!pagina.ok) {
      return {
        creados: 0,
        actualizados: 0,
        error: `No se pudo descargar la página del orden de fuerza (${motivoHttp(pagina.status)})`,
      };
    }

    const filas = parseOrdenFuerzaFACV(await pagina.text());
    if (filas.length === 0) {
      return {
        creados: 0,
        actualizados: 0,
        error: "La página no contiene el orden de fuerza (¿rediseño de la web FACV?)",
      };
    }

    const admin = createAdminClient();

    const { data: season, error: seasonErr } = await admin
      .from("seasons").select("id").eq("activa", true).maybeSingle();
    if (seasonErr) {
      return {
        creados: 0,
        actualizados: 0,
        error: `No se pudo leer la temporada activa: ${seasonErr.message}`,
      };
    }
    if (!season) {
      return {
        creados: 0,
        actualizados: 0,
        error:
          'No hay ninguna temporada activa: ábrela con "Abrir temporada nueva" (Admin → ELO de los socios)',
      };
    }

    // Filas ya existentes en force_order de la temporada activa, indexadas por
    // player_id, para poder decidir insert vs. update sin una consulta por fila.
    const { data: existentes } = await admin
      .from("force_order")
      .select("id, player_id, numero, bis_index, elo_oficial, players(nombre, de_prueba)")
      .eq("season_id", season.id);
    const existentesPorJugador = new Map(
      (existentes ?? []).map((e) => [e.player_id as string, e])
    );
    const vistos = new Set<string>();

    // Índice de TODAS las fichas por conjunto de palabras del nombre, para poder
    // reconocer a alguien cuya ficha está escrita en el otro formato.
    //
    // POR QUÉ HACE FALTA: hasta ahora este importador resolvía la ficha por `fide_id`
    // y, si no, por nombre EXACTO. Y en `players` conviven dos formatos —"Apellidos,
    // Nombre" del propio orden de fuerza y "Nombre Apellidos" de las fichas creadas a
    // mano— así que una ficha manual de alguien todavía sin federar se quedaba sin
    // reconocer en cuanto la FACV lo publicaba: el importador creaba una SEGUNDA ficha
    // y ese socio acababa con dos, una con su cuenta vinculada y sus partidas y otra en
    // el orden de fuerza. Con el índice se funden solas.
    // Con el `alias` (migración 0035): sus palabras cuentan al cruzar, igual que en las
    // actas — la ficha hecha a mano puede ir con el nombre de uso y la FACV con el de pila.
    // Sin los invitados de los torneos del club (0061): si uno aparece en un orden de
    // fuerza es que se ha hecho socio, y su ficha de socio se crea aparte.
    const { data: todasLasFichas } = await admin
      .from("players").select("id, nombre, alias, fide_id, activo").eq("invitado", false);
    const indicePorPalabras = indicePorNombre(
      (todasLasFichas ?? []).map((p) => ({
        id: p.id as string,
        nombre: p.nombre as string,
        alias: (p.alias as string | null) ?? null,
      }))
    );
    const nombrePorFicha = new Map(
      (todasLasFichas ?? []).map((p) => [p.id as string, p.nombre as string])
    );
    // El FIDE de cada ficha, para no cruzar por nombre con una que ya tiene OTRO FIDE
    // (ver `buscarFichaDelOrden`).
    const fidePorFicha = new Map(
      (todasLasFichas ?? []).map((p) => [p.id as string, (p.fide_id as string | null) ?? null])
    );

    let creados = 0;
    let actualizados = 0;
    // Cada cruce por nombre aproximado se avisa, para que el admin lo compruebe.
    const avisosCruce: string[] = [];

    // Paso 1: resolver (o crear) el jugador de cada fila de la página FACV.
    // Se separa del upsert de force_order (paso 2, dos fases) para poder
    // liberar posiciones antes de aplicar ningún valor final.
    type FilaResuelta = {
      fila: (typeof filas)[number];
      playerId: string;
      existente: NonNullable<typeof existentes>[number] | undefined;
    };
    const resueltas: FilaResuelta[] = [];

    for (const fila of filas) {
      // a. Resolver el jugador: por fide_id, si no por nombre exacto, si no por
      // conjunto de palabras del nombre, y si no, crearlo.
      let playerId: string | null = null;
      if (fila.fideId) {
        const { data } = await admin
          .from("players").select("id").eq("fide_id", fila.fideId).maybeSingle();
        playerId = data?.id ?? null;
      }
      if (!playerId) {
        const { data, error: lookupErr } = await admin
          .from("players").select("id, fide_id").eq("nombre", fila.nombre).eq("invitado", false).maybeSingle();
        if (lookupErr) {
          // maybeSingle() sólo devuelve error cuando hay más de una fila:
          // nombre duplicado en la BD. No decidimos automáticamente cuál es
          // "el" jugador — cortamos para evitar crear/enlazar un duplicado
          // silencioso; se resuelve a mano (fusionar o desambiguar nombres).
          return {
            creados,
            actualizados,
            error: `Nombre duplicado en la base de datos: ${fila.nombre} — resuélvelo manualmente`,
          };
        }
        // Mismo nombre pero OTRO FIDE: son dos personas, no se cruza (se crea abajo).
        playerId =
          data && fideCompatible(fila.fideId, (data.fide_id as string | null) ?? null)
            ? (data.id as string)
            : null;
      }
      // c. Por conjunto de palabras del nombre, que reconoce el otro formato. El
      // índice ya descarta las claves ambiguas, así que esto nunca elige entre dos. Con
      // FIDE en la fila: clave exacta, o aproximada si UNA sola ficha sin FIDE casa (y
      // se avisa), nunca una ficha con otro FIDE (`buscarFichaDelOrden`) — justo debajo
      // se le estampa ese FIDE a la ficha.
      if (!playerId) {
        const cruce = buscarFichaDelOrden(fila.nombre, fila.fideId, indicePorPalabras, fidePorFicha);
        playerId = cruce?.id ?? null;
        if (cruce?.aproximada) {
          avisosCruce.push(
            avisoCruceAproximado(fila.nombre, nombrePorFicha.get(cruce.id) ?? cruce.id)
          );
        }
      }
      if (!playerId) {
        const { data: creado, error: createErr } = await admin
          .from("players")
          .insert({ nombre: fila.nombre, fide_id: fila.fideId })
          .select("id").single();
        if (createErr) {
          return { creados, actualizados, error: `${fila.nombre}: ${createErr.message}` };
        }
        playerId = creado.id;
      }
      // Si la ficha se reconoció por nombre y la FACV ya le da un `fide_id` que la
      // ficha no tenía, se le guarda: es lo que hará que la próxima vez se resuelva por
      // id y no dependa de cómo esté escrito el nombre.
      if (playerId && fila.fideId) {
        await admin
          .from("players")
          .update({ fide_id: fila.fideId })
          .eq("id", playerId)
          .is("fide_id", null);
      }

      // playerId está garantizado no-nulo aquí: o se resolvió arriba o se creó.
      const idJugador = playerId as string;
      vistos.add(idJugador);
      resueltas.push({ fila, playerId: idJugador, existente: existentesPorJugador.get(idJugador) });
    }

    // Paso 1b: ¿es el orden de una temporada anterior? Entonces la FACV aún no ha
    // publicado el nuevo y NO SE APLICA NADA (ver la cabecera). Si no se puede comparar,
    // tampoco: sin saberlo, se podría meter el orden viejo. Las fichas que el paso 1
    // haya reconocido son todas de antes (un orden viejo no trae a nadie nuevo).
    const anteriores = await leerOrdenesAnteriores(admin, season.id as string);
    if ("error" in anteriores) {
      return {
        creados,
        actualizados,
        error:
          `No se pudo comparar con el orden de las temporadas anteriores (${anteriores.error}); ` +
          "no se ha importado nada",
      };
    }
    const deLaPagina = resueltas.map((r) => ({
      player_id: r.playerId,
      numero: r.fila.numero,
      bis_index: r.fila.bisIndex,
    }));
    if (!opciones.importarAunqueParezcaViejo && esOrdenDeOtraTemporada(deLaPagina, anteriores.ordenes)) {
      return { creados: 0, actualizados: 0, avisos: [AVISO_FACV_ORDEN_VIEJO], ordenDeOtraTemporada: true };
    }

    // Paso 2, fase 1: liberar posiciones. Existe una restricción
    // unique(season_id, numero, bis_index) DEFERRABLE, pero cada llamada a
    // PostgREST es su propia transacción, así que la deferencia no ayuda: un
    // simple bucle de updates fila a fila choca (23505) en cuanto el nuevo
    // orden FACV reordena posiciones ya ocupadas por otras filas existentes
    // (p. ej. un swap A<->B). Para evitarlo, primero se mueve toda fila de
    // force_order YA EXISTENTE cuya posición vaya a cambiar a una franja de
    // cuarentena garantizada libre (numero = 10000 + numero_actual, mismo
    // bis_index) — el orden de fuerza real nunca llega a 10000 posiciones.
    // Sólo entonces (fase 2 más abajo) se aplican los valores finales.
    //
    // Si una ejecución anterior falló a mitad de la fase 2, puede haber
    // quedado alguna fila en la franja 10000+ (feo pero recuperable). Un
    // reintento la detecta (numero >= 10000, no se reenvía a cuarentena) y
    // la fase 2 sigue localizándola por su id/player_id, no por numero, así
    // que le aplica igual el valor final correcto.
    for (const { fila, existente } of resueltas) {
      if (!existente) continue;
      const cambiaPosicion =
        existente.numero !== fila.numero || existente.bis_index !== fila.bisIndex;
      if (!cambiaPosicion || existente.numero >= 10000) continue;
      const { error: cuarentenaErr } = await admin
        .from("force_order")
        .update({ numero: 10000 + existente.numero })
        .eq("id", existente.id);
      if (cuarentenaErr) {
        return { creados, actualizados, error: cuarentenaErr.message };
      }
    }

    // Paso 2, fase 2: aplicar los valores finales. Con las posiciones
    // conflictivas ya liberadas en la fase 1, cada update/insert sólo puede
    // chocar (23505) en casos realmente patológicos (dos filas finales
    // apuntando a la misma posición, error de datos de la propia FACV): no
    // se resuelve automáticamente, se corta y se pide reimportar tras
    // limpiar el orden anterior.
    for (const { fila, playerId: idJugador, existente } of resueltas) {
      if (existente) {
        const cambia =
          existente.numero !== fila.numero ||
          existente.bis_index !== fila.bisIndex ||
          existente.elo_oficial !== fila.eloOficial;
        if (cambia) {
          const { error: updateErr } = await admin
            .from("force_order")
            .update({
              numero: fila.numero,
              bis_index: fila.bisIndex,
              elo_oficial: fila.eloOficial,
            })
            .eq("id", existente.id);
          if (updateErr) {
            if (updateErr.code === "23505") {
              return {
                creados,
                actualizados,
                error:
                  "Colisión de posiciones al reordenar el orden de fuerza; " +
                  "re-importa tras limpiar el orden anterior",
              };
            }
            return { creados, actualizados, error: updateErr.message };
          }
          actualizados++;
        }
      } else {
        const { error: insertErr } = await admin.from("force_order").insert({
          season_id: season.id,
          player_id: idJugador,
          numero: fila.numero,
          bis_index: fila.bisIndex,
          elo_oficial: fila.eloOficial,
        });
        if (insertErr) {
          if (insertErr.code === "23505") {
            return {
              creados,
              actualizados,
              error:
                "Colisión de posiciones al reordenar el orden de fuerza; " +
                "re-importa tras limpiar el orden anterior",
            };
          }
          return { creados, actualizados, error: insertErr.message };
        }
        creados++;
      }
    }

    const avisos: string[] = [...avisosCruce];
    // c. Socios DE BAJA que la FACV trae en el orden: no se reactivan solos, se le
    // dice al admin (solo los que entran ahora, ver `avisosBajasEnOrden`). Es lo que
    // enseña "Abrir temporada nueva", que pasa por aquí.
    avisos.push(
      ...avisosBajasEnOrden(
        resueltas.map((r) => r.playerId),
        new Map(
          (todasLasFichas ?? []).map((p) => [
            p.id as string,
            { nombre: p.nombre as string, activo: p.activo !== false },
          ])
        ),
        new Set(existentesPorJugador.keys())
      )
    );
    // d. Avisar (sin borrar) de las filas de la temporada que ya no aparecen
    // en la página FACV: decisión humana sobre qué hacer con esos jugadores.
    // Sin las fichas de prueba (las del ensayo, 901-910): la FACV nunca las trae, y
    // avisar cada semana de que "ya no aparecen" sería ruido.
    for (const [playerId, fila] of existentesPorJugador) {
      if (vistos.has(playerId)) continue;
      const jugador = fila.players as unknown as { nombre: string; de_prueba?: boolean | null } | null;
      if (jugador?.de_prueba === true) continue;
      const posicion = `${fila.numero}${fila.bis_index ? "bis" : ""}`;
      avisos.push(
        `${jugador?.nombre ?? "Jugador desconocido"} (nº ${posicion}) ya no aparece en la página FACV`
      );
    }

    return { creados, actualizados, ...(avisos.length ? { avisos } : {}) };
  } catch {
    return { creados: 0, actualizados: 0, error: "Error al procesar el orden de fuerza FACV" };
  }
}
