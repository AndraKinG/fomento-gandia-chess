"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { esCapitanDeMatch } from "@/lib/auth/es-capitan";
import { sesionVerificada } from "@/lib/auth/sesion";
import {
  cargarContextoValidacion,
  mensajeErrorContexto,
  type MatchInfo,
} from "@/lib/convocatorias/contexto-bd";
import { SIN_ORDEN_DE_FUERZA } from "@/lib/convocatorias/orden";
import {
  cambiosDeConvocatoria,
  convocadosDeTableros,
  etiquetaJornada,
  faltaColumnaConvocadosAnteriores,
  mismaConvocatoria,
  quitadosAlRepublicar,
  textoRetirada,
  textoYaNoConvocado,
} from "@/lib/convocatorias/avisos";
import { validar, type Infraccion, type TableroPropuesto } from "@/lib/validador";
import { colorDeTablero } from "@/lib/validador/colores";
import { avisar } from "@/lib/avisos/enviar";
import { formatearFechaMadrid } from "@/lib/fecha-madrid";
import { registrarError } from "@/lib/errores/registrar";
import { liberarCochesTrasPublicar } from "@/lib/coches/servidor";

// SOLO SERVIDOR: server actions de convocatoria (Task 5, Fase 1C). Cada
// action re-verifica el permiso ANTES de tocar BD (capitán del equipo de la
// jornada o admin); la RLS de `lineups`/`lineup_boards` (migración 0005) es
// la barrera DURA que no depende de este chequeo — estas comprobaciones son
// defensa en profundidad, no la única puerta.
//
// OJO: en un fichero "use server" TODA exportación es una acción llamable desde el
// navegador. Los ayudantes de abajo no se exportan a propósito.

type ResultadoBorrador = { ok?: boolean; error?: string; infracciones: Infraccion[] };
type ResultadoPublicar = {
  ok?: boolean;
  error?: string;
  infracciones?: Infraccion[];
  notificados?: number;
};
type ResultadoDespublicar = { ok?: boolean; error?: string; notificados?: number };

type ClienteSupabase = Awaited<ReturnType<typeof createServerSupabase>>;

/** Capitán del equipo de la jornada o admin: gate común a las 3 actions. */
async function puedeGestionar(matchId: string): Promise<boolean> {
  // SESIÓN VERIFICADA ANTES QUE NADA (auditoría del 2026-12-07): `esCapitanDeMatch`
  // pregunta a la base con el token, que comprueba firma y caducidad pero NO si la sesión
  // se cerró; con el `||`, `esAdmin()` (que sí verifica) no llegaba a ejecutarse para un
  // capitán. Un token de una sesión cerrada servía hasta 1 h para publicar convocatorias.
  const sesion = await sesionVerificada();
  if (!sesion) return false;
  return sesion.esAdmin || (await esCapitanDeMatch(matchId));
}

function revalidarJornada(teamId: string, matchId: string): void {
  revalidatePath(`/club/equipos/${teamId}/convocatoria/${matchId}`);
  revalidatePath(`/club/jornadas/${matchId}`);
}

/** Lo que llega del navegador no es de fiar: forma mínima antes de validar nada. */
function tablerosBienFormados(tableros: unknown): tableros is TableroPropuesto[] {
  return (
    Array.isArray(tableros) &&
    tableros.every(
      (t) =>
        typeof t === "object" &&
        t !== null &&
        Number.isInteger((t as TableroPropuesto).tablero) &&
        typeof (t as TableroPropuesto).playerId === "string"
    )
  );
}

/**
 * Perfil de usuario (`profiles.id`) de cada ficha, solo de quienes tienen la app
 * vinculada (`profiles.player_id`). Cliente ADMIN: la RLS de `profiles` solo deja a
 * un capitán normal leer la suya propia.
 */
async function perfilesDeFichas(playerIds: string[]): Promise<Map<string, string>> {
  if (playerIds.length === 0) return new Map();
  const admin = createAdminClient();
  const { data: profiles } = await admin.from("profiles").select("id, player_id").in("player_id", playerIds);
  return new Map(
    (profiles ?? [])
      .filter((p): p is { id: string; player_id: string } => Boolean(p.player_id))
      .map((p) => [p.player_id, p.id])
  );
}

/** "Fomento de Gandia B @ Alzira (09 de enero)": cómo se nombra la jornada en los avisos. */
function jornadaDeAviso(match: MatchInfo): string {
  return etiquetaJornada({
    equipoNombre: match.equipoNombre,
    esLocal: match.esLocal,
    rival: match.rival,
    fechaTexto: match.fechaHora ? formatearFechaMadrid(match.fechaHora, { day: "2-digit", month: "long" }) : null,
  });
}

/**
 * Mapea cada tablero convocado a un aviso, si el jugador tiene un perfil de
 * usuario vinculado (`profiles.player_id`). El aviso queda SIEMPRE en su
 * bandeja (`avisar()`); que además le llegue como push depende de si tiene
 * suscripción y no lo tiene silenciado (`debePush()`, y la convocatoria
 * ignora el silencio: ver `NO_SILENCIABLES` en `politica.ts`).
 */
async function notificarConvocados(
  tableros: TableroPropuesto[],
  match: MatchInfo,
  matchId: string
): Promise<number> {
  if (tableros.length === 0) return 0;

  const userIdPorPlayerId = await perfilesDeFichas(tableros.map((t) => t.playerId));

  const destinatarios = tableros
    .map((t) => ({ tablero: t, userId: userIdPorPlayerId.get(t.playerId) }))
    .filter((x): x is { tablero: TableroPropuesto; userId: string } => Boolean(x.userId));
  if (destinatarios.length === 0) return 0;

  // Revisión final 1C, item 7d: la hora (no solo el día) y el rival/sede
  // entran en el cuerpo del push — ver
  // docs/superpowers/plans/2026-07-15-fase-1c-validador-convocatorias.md
  // ("Convocado con el {equipo} · Tablero {n} · {♙/♟} {color} · {fecha}
  // {sede/rival}"). Antes solo se mostraba el día, sin hora ni rival/sede: el
  // convocado tenía que abrir la app para saber la hora y dónde se juega.
  const fecha = formatearFechaMadrid(match.fechaHora, {
    day: "2-digit",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });
  const rivalYSede = `${match.esLocal ? "vs" : "@"} ${match.rival}${match.sede ? ` · ${match.sede}` : ""}`;

  // Una llamada por destinatario, a propósito: cada uno recibe su propio
  // tablero, color e icono en el cuerpo, así que no se puede juntar en una
  // sola llamada en lote sin perder esa personalización.
  await Promise.allSettled(
    destinatarios.map(({ tablero, userId }) => {
      const color = colorDeTablero(tablero.tablero, match.esLocal);
      const icono = color === "blancas" ? "♙" : "♟";
      const colorTexto = color === "blancas" ? "Blancas" : "Negras";
      return avisar([userId], {
        tipo: "convocatoria",
        titulo: `Convocado con el ${match.equipoNombre}`,
        cuerpo: `Tablero ${tablero.tablero} · ${icono} ${colorTexto} · ${fecha} · ${rivalYSede}`,
        url: `/club/jornadas/${matchId}`,
      });
    })
  );

  return destinatarios.length;
}

/**
 * Avisa "Ya no estás convocado" a quien estaba en la versión publicada anterior
 * (`lineups.convocados_anteriores`, la guarda `despublicarConvocatoria`) y no está en la
 * nueva, y deja la columna otra vez a `null`. Solo se llama con la publicación ya
 * confirmada. Nunca hace fallar la publicación: sin la columna (0056 sin aplicar) o si la
 * lectura falla, no se avisa a nadie de "ya no".
 *
 * Mismo tipo, título y enlace que los demás avisos de convocatoria ("convocatoria": no
 * se silencia) y mismo cruce ficha -> cuenta (`perfilesDeFichas`).
 */
async function avisarQuitados(
  lineupId: string,
  publicados: TableroPropuesto[],
  match: MatchInfo,
  matchId: string
): Promise<number> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("lineups")
    .select("convocados_anteriores")
    .eq("id", lineupId)
    .maybeSingle();
  if (error) {
    if (!faltaColumnaConvocadosAnteriores(error)) {
      console.error("[convocatoria] no se pudo leer convocados_anteriores", error.message);
    }
    return 0;
  }
  const anteriores = (data?.convocados_anteriores ?? null) as string[] | null;
  if (anteriores === null) return 0;

  const quitados = quitadosAlRepublicar(anteriores, publicados);
  const perfiles = await perfilesDeFichas(quitados);
  const destinatarios = quitados.map((id) => perfiles.get(id)).filter((id): id is string => Boolean(id));
  await avisar(destinatarios, {
    tipo: "convocatoria",
    titulo: `Ya no estás convocado · ${match.equipoNombre}`,
    cuerpo: textoYaNoConvocado(jornadaDeAviso(match)),
    url: `/club/jornadas/${matchId}`,
  });

  // Usada: a `null`. `.eq("estado", "publicada")`: si alguien la ha despublicado justo
  // ahora, esa retirada ya ha guardado SU lista y no se pisa.
  const { error: limpiarError } = await admin
    .from("lineups")
    .update({ convocados_anteriores: null })
    .eq("id", lineupId)
    .eq("estado", "publicada");
  if (limpiarError) {
    console.error("[convocatoria] no se pudo vaciar convocados_anteriores", limpiarError.message);
  }
  return destinatarios.length;
}

/**
 * Escribe `tableros` como borrador de la convocatoria de `matchId` con la sesión del
 * capitán (la RLS y el blindaje de la 0055 le dejan tocar un borrador, no una
 * publicada). Compartido por `guardarBorrador` y `publicarConvocatoria`.
 * `siYaPublicada` es el error que se devuelve si la convocatoria ya está publicada:
 * cada acción lo cuenta a su manera.
 */
async function escribirBorrador(
  supabase: ClienteSupabase,
  matchId: string,
  tableros: TableroPropuesto[],
  siYaPublicada: string
): Promise<{ lineupId: string } | { error: string }> {
  // Si ya hay una convocatoria PUBLICADA, guardar un borrador aquí la
  // demovería en silencio (el capitán vería "guardado" sin darse cuenta de
  // que acaba de despublicar). Se exige el flujo explícito de despublicar.
  const { data: lineupExistente, error: lineupExistenteError } = await supabase
    .from("lineups")
    .select("id, estado")
    .eq("match_id", matchId)
    .maybeSingle();
  if (lineupExistenteError) return { error: lineupExistenteError.message };
  if (lineupExistente?.estado === "publicada") return { error: siYaPublicada };

  // Se crea solo si no existe. Antes era un upsert con estado 'borrador', y si otra
  // persona publicaba justo entre la lectura de arriba y el upsert, el upsert la
  // devolvía a borrador sin que nadie se enterase (el blindaje deja pasar
  // publicada -> borrador).
  let lineupId: string;
  if (lineupExistente) {
    lineupId = lineupExistente.id as string;
  } else {
    const { data: creada, error: crearError } = await supabase
      .from("lineups")
      .insert({ match_id: matchId, estado: "borrador" })
      .select("id")
      .single();
    if (crearError?.code === "23505") {
      return { error: "Otra persona acaba de empezar esta convocatoria. Recarga la página." };
    }
    if (crearError || !creada) {
      return { error: crearError?.message ?? "No se pudo guardar el borrador" };
    }
    lineupId = creada.id as string;
  }

  // Reemplazo de tableros: sin una función de BD, borrar+insertar no es
  // atómico (una caída entre medias deja la convocatoria vacía). A escala de
  // club se acepta el riesgo de la ventana, pero se hace recuperable: se
  // guardan los tableros PREVIOS antes de borrar y, si el insert de los nuevos
  // falla, se restauran para no dejar el borrador vacío. Es un BORRADOR (los
  // socios no lo ven) y publicar comprueba después que lo publicado es lo
  // validado (ver `publicarConvocatoria`).
  const { data: tablerosPrevios, error: tablerosPreviosError } = await supabase
    .from("lineup_boards")
    .select("tablero, player_id")
    .eq("lineup_id", lineupId);
  if (tablerosPreviosError) return { error: tablerosPreviosError.message };

  const { error: deleteError } = await supabase.from("lineup_boards").delete().eq("lineup_id", lineupId);
  if (deleteError) return { error: deleteError.message };

  if (tableros.length > 0) {
    const filas = tableros.map((t) => ({ lineup_id: lineupId, tablero: t.tablero, player_id: t.playerId }));
    const { error: insertError } = await supabase.from("lineup_boards").insert(filas);
    if (insertError) {
      const filasPrevias = (tablerosPrevios ?? []).map((b) => ({
        lineup_id: lineupId,
        tablero: b.tablero,
        player_id: b.player_id,
      }));
      if (filasPrevias.length > 0) {
        const { error: restoreError } = await supabase.from("lineup_boards").insert(filasPrevias);
        if (restoreError) {
          return {
            error: `${insertError.message} — además falló restaurar la convocatoria anterior; el capitán debe volver a guardarla`,
          };
        }
      }
      return { error: insertError.message };
    }
  }

  return { lineupId };
}

/**
 * Guarda (o actualiza) el borrador de convocatoria de `matchId`. Corre el
 * validador COMPLETO (núcleo + contexto): SOLO los errores "estructurales"
 * (tablero duplicado/fuera de rango, jugador duplicado o desconocido)
 * bloquean el guardado — son inconsistencias de datos, no infracciones del
 * RGC, y un borrador a medio montar (con infracciones reglamentarias
 * pendientes de resolver) debe poder seguir guardándose para continuar
 * editando. El resto de infracciones se devuelven siempre para que el
 * editor en vivo (Task 6) las muestre.
 */
export async function guardarBorrador(
  matchId: string,
  tableros: TableroPropuesto[]
): Promise<ResultadoBorrador> {
  if (!(await puedeGestionar(matchId))) {
    return { error: "No autorizado", infracciones: [] };
  }
  if (!tablerosBienFormados(tableros)) {
    return { error: "La convocatoria no tiene un formato válido", infracciones: [] };
  }

  let contexto;
  try {
    contexto = await cargarContextoValidacion(matchId);
  } catch (e) {
    return { error: mensajeErrorContexto(e), infracciones: [] };
  }
  const { orden, config, ctx, match } = contexto;

  // El encuentro jugado congela la convocatoria: es el registro histórico de
  // lo realmente alineado (ver `despublicarConvocatoria`) y ni siquiera un
  // borrador nuevo puede pisarlo.
  if (match.estado === "jugado") {
    return {
      error: "El encuentro ya está jugado; la convocatoria no se puede modificar",
      infracciones: [],
    };
  }
  // Sin orden de fuerza (temporada recién abierta, la FACV aún no lo ha publicado) no
  // hay a quién convocar: se dice claro en vez de rechazar a todos como "desconocidos".
  if (orden.length === 0) return { error: SIN_ORDEN_DE_FUERZA, infracciones: [] };

  const infracciones = validar(orden, tableros, config, ctx);

  const estructurales = infracciones.filter(
    (i) => i.nivel === "error" && i.articulo === "estructural"
  );
  if (estructurales.length > 0) {
    return {
      error: `No se puede guardar: ${estructurales.length} infracciones estructurales`,
      infracciones,
    };
  }

  const supabase = await createServerSupabase();
  const guardado = await escribirBorrador(
    supabase,
    matchId,
    tableros,
    "La convocatoria está publicada; despublícala antes de editarla"
  );
  if ("error" in guardado) return { error: guardado.error, infracciones };

  revalidarJornada(match.teamId, matchId);
  return { ok: true, infracciones };
}

/**
 * Publica EXACTAMENTE los tableros que el capitán tiene en pantalla (Interclubs 2027:
 * antes publicaba el último borrador guardado, y si no se había pulsado "Guardar
 * borrador" se publicaba otra cosa de la que se veía).
 *
 * Pasos: re-valida TODO en el servidor sobre `tableros` (la UI nunca es la única
 * barrera); si no hay ningún `error`, los escribe como borrador con la sesión del
 * capitán; pasa a 'publicada' con el cliente admin SOLO si sigue en borrador; relee lo
 * que quedó en la base y, si no es lo validado (otra persona guardó a la vez), lo
 * devuelve a borrador sin avisar a nadie; y por fin avisa a cada convocado con lo que
 * de verdad quedó publicado.
 *
 * Avisos: a todos los de la convocatoria. Volver a publicar pasa siempre por
 * despublicar (que avisa a todos de la retirada y guarda quién estaba en
 * `convocados_anteriores`, 0056); a los que estaban y ya no están, además, "Ya no estás
 * convocado". Ver la cabecera de `src/lib/convocatorias/avisos.ts`.
 */
export async function publicarConvocatoria(
  matchId: string,
  tableros: TableroPropuesto[]
): Promise<ResultadoPublicar> {
  if (!(await puedeGestionar(matchId))) {
    return { error: "No autorizado" };
  }
  if (!tablerosBienFormados(tableros)) {
    return { error: "La convocatoria no tiene un formato válido" };
  }
  if (tableros.length === 0) {
    return { error: "No se puede publicar una convocatoria vacía" };
  }

  let contexto;
  try {
    contexto = await cargarContextoValidacion(matchId);
  } catch (e) {
    return { error: mensajeErrorContexto(e) };
  }
  const { orden, config, ctx, match } = contexto;

  // Mismo guard que guardarBorrador: el encuentro jugado congela la
  // convocatoria (es el registro histórico de lo realmente alineado), no
  // se puede publicar una nueva versión sobre él.
  if (match.estado === "jugado") {
    return { error: "El encuentro ya está jugado" };
  }
  if (orden.length === 0) return { error: SIN_ORDEN_DE_FUERZA };

  const infracciones = validar(orden, tableros, config, ctx);
  const errores = infracciones.filter((i) => i.nivel === "error");
  if (errores.length > 0) {
    return { error: `No se puede publicar: ${errores.length} infracciones`, infracciones };
  }

  // 1. Los tableros de pantalla, como borrador. Si la convocatoria ya está publicada,
  // la ha publicado otra persona (el editor solo ofrece "Publicar" en borrador).
  const otraPersona = "Otra persona acaba de publicar esta convocatoria. Recarga la página.";
  const supabase = await createServerSupabase();
  const guardado = await escribirBorrador(supabase, matchId, tableros, otraPersona);
  if ("error" in guardado) return { error: guardado.error };

  // 2. Borrador -> publicada. Blindaje BD (0007, ampliado en la 0055): un trigger
  // rechaza esa transición salvo con el service_role, así que la hace el cliente
  // admin, DESPUÉS de validar. `.eq("estado", "borrador")`: si dos personas publican a
  // la vez, solo una toca la fila y solo esa avisa (antes salían dos tandas de avisos).
  const admin = createAdminClient();
  const { data: publicadas, error: updateError } = await admin
    .from("lineups")
    .update({ estado: "publicada", publicada_at: new Date().toISOString() })
    .eq("id", guardado.lineupId)
    .eq("estado", "borrador")
    .select("id");
  if (updateError) return { error: updateError.message };
  if (!publicadas || publicadas.length === 0) return { error: otraPersona };

  // 3. Lo publicado tiene que ser lo validado. Entre el paso 1 y el 2, otro capitán (o
  // un admin) pudo guardar SU borrador encima; guardar solo exige que no haya errores
  // estructurales, así que se habría publicado una convocatoria sin validar y avisado
  // con otra. Si no coincide: vuelta a borrador y ningún aviso.
  const { data: filasPublicadas, error: releerError } = await admin
    .from("lineup_boards")
    .select("tablero, player_id")
    .eq("lineup_id", guardado.lineupId);
  const publicados: TableroPropuesto[] = (filasPublicadas ?? []).map((b) => ({
    tablero: b.tablero as number,
    playerId: b.player_id as string,
  }));
  if (releerError || !mismaConvocatoria(tableros, publicados)) {
    const { data: devueltas, error: devolverError } = await admin
      .from("lineups")
      .update({ estado: "borrador" })
      .eq("id", guardado.lineupId)
      .eq("estado", "publicada")
      .select("id");
    revalidarJornada(match.teamId, matchId);
    // Si no se pudo devolver a borrador (o no tocó la fila), no se sabe en qué estado
    // ha quedado: nada de decir "sigue en borrador". Al capitán, la verdad; al
    // propietario, a Admin → Errores (sin ids ni nombres: la ruta la normaliza
    // `prepararError`).
    if (devolverError || !devueltas || devueltas.length === 0) {
      await registrarError({
        origen: "servidor",
        mensaje: `Convocatoria: lo publicado no cuadraba con lo validado y no se pudo devolver a borrador (${
          devolverError?.message ?? "no tocó ninguna fila"
        })`,
        ruta: `/club/equipos/${match.teamId}/convocatoria/${matchId}`,
      });
      return { error: "No se pudo confirmar la convocatoria. Recarga la página y revisa si está publicada." };
    }
    return {
      error: releerError
        ? "No se pudo comprobar la convocatoria publicada; sigue en borrador. Vuelve a intentarlo."
        : "Otra persona ha cambiado la convocatoria mientras la publicabas; sigue en borrador. Recarga la página y revísala.",
    };
  }

  // 4. Avisos con lo que de verdad quedó publicado (igual a lo de pantalla, comprobado
  // arriba). Sin versión anterior, `cambiosDeConvocatoria` da a todos como nuevos: a
  // todos se les manda su convocatoria (también a los que repiten, que acaban de
  // recibir la retirada).
  const { nuevos } = cambiosDeConvocatoria(null, publicados);
  const notificados = await notificarConvocados(
    publicados.filter((t) => nuevos.includes(t.playerId)),
    match,
    matchId
  );

  // 4b. Quien estaba en la versión publicada anterior y ya no está: "Ya no estás
  // convocado" (0056). Los que siguen reciben solo su convocatoria (paso 4). Nunca hace
  // fallar la publicación ni se salta los coches del paso 5: la convocatoria ya está
  // publicada y un aviso perdido es menos grave que una plaza de coche sin liberar.
  try {
    await avisarQuitados(guardado.lineupId, publicados, match, matchId);
  } catch (e) {
    console.error("[convocatoria] aviso a quien sale", e);
  }

  // 5. Coches de la jornada (Interclubs 2027): quien ya no es convocado ni capitán pierde
  // su plaza y se avisa al conductor (`limpiezaTrasPublicar`). Con el cliente admin DENTRO
  // de esa función, porque la RLS de la 0010 no deja al capitán borrar el asiento de otro;
  // se llega aquí solo tras `puedeGestionar` (capitán de esta jornada o admin) y con la
  // publicación ya confirmada. Nunca hace fallar la publicación.
  await liberarCochesTrasPublicar(matchId);

  revalidarJornada(match.teamId, matchId);
  return { ok: true, notificados };
}

/**
 * Vuelve la convocatoria a borrador (para que el capitán la corrija tras
 * publicarla) y avisa a todos los que estaban convocados de que se ha retirado
 * (Interclubs 2027). Solo permitido si la jornada aún no está jugada: una vez
 * jugado el encuentro, la convocatoria publicada es el registro histórico
 * de lo realmente alineado y no debe poder retirarse.
 *
 * Item 4 (revisión final 1C): TAMPOCO se permite si ya hay resultados
 * anotados por tablero (`board_results`), aunque el encuentro siga en
 * 'pendiente' (p. ej. el capitán anotó algún resultado suelto antes de que
 * FACV/el resto de tableros confirmen el estado 'jugado'). `guardarBorrador`
 * reemplaza SIEMPRE los tableros de la convocatoria (borra + inserta,
 * `ON DELETE CASCADE` hasta `board_results`): despublicar y luego guardar un
 * borrador con otra alineación borraría en cascada resultados ya anotados
 * por el capitán sin avisarle.
 */
export async function despublicarConvocatoria(matchId: string): Promise<ResultadoDespublicar> {
  if (!(await puedeGestionar(matchId))) {
    return { error: "No autorizado" };
  }

  let contexto;
  try {
    contexto = await cargarContextoValidacion(matchId);
  } catch (e) {
    return { error: mensajeErrorContexto(e) };
  }
  const { match } = contexto;
  if (match.estado === "jugado") {
    return { error: "No se puede despublicar: la jornada ya está jugada" };
  }

  const supabase = await createServerSupabase();
  const { data: lineup, error: lineupError } = await supabase
    .from("lineups")
    .select("id, estado, lineup_boards(id, tablero, player_id)")
    .eq("match_id", matchId)
    .maybeSingle();
  if (lineupError) return { error: lineupError.message };
  if (!lineup) return { error: "No hay convocatoria para despublicar" };
  if (lineup.estado !== "publicada") return { error: "La convocatoria no está publicada. Recarga la página." };

  type BoardFila = { id: string; tablero: number; player_id: string };
  const boards = (lineup.lineup_boards ?? []) as unknown as BoardFila[];
  const idsTablero = boards.map((b) => b.id);
  if (idsTablero.length > 0) {
    const { data: resultados, error: resultadosError } = await supabase
      .from("board_results")
      .select("lineup_board_id")
      .in("lineup_board_id", idsTablero);
    if (resultadosError) return { error: resultadosError.message };
    if ((resultados ?? []).length > 0) {
      return { error: "La convocatoria tiene resultados anotados; no se puede despublicar" };
    }
  }

  // Blindaje BD: mismo motivo que en `publicarConvocatoria` — el cliente admin es el
  // único que escribe la transición de estado de `lineups`, para que funcione igual
  // antes y después de las migraciones 0007/0055. Esta action tiene sus propios guards
  // arriba (jornada no jugada, sin resultados anotados) antes de escribir.
  // `.eq("estado", "publicada")`: con un doble clic (o dos personas a la vez) solo una
  // la retira, y la retirada se avisa una sola vez.
  //
  // En la misma escritura se guarda quién estaba (`convocados_anteriores`, 0056): al
  // volver a publicar, `publicarConvocatoria` avisa "Ya no estás convocado" a los que
  // salgan. Si la columna aún no existe (0056 sin aplicar), se retira sin guardarlo y al
  // republicar no habrá ese aviso; la retirada no falla por eso.
  const admin = createAdminClient();
  const retirar = (conAnteriores: boolean) =>
    admin
      .from("lineups")
      .update(
        conAnteriores
          ? { estado: "borrador", convocados_anteriores: convocadosDeTableros(boards) }
          : { estado: "borrador" }
      )
      .eq("id", lineup.id)
      .eq("estado", "publicada")
      .select("id");
  let { data: retiradas, error } = await retirar(true);
  if (faltaColumnaConvocadosAnteriores(error)) ({ data: retiradas, error } = await retirar(false));
  if (error) return { error: error.message };
  if (!retiradas || retiradas.length === 0) {
    return { error: "Otra persona acaba de despublicar esta convocatoria. Recarga la página." };
  }

  // Aviso a todos los que estaban (los tableros siguen en la base: el borrador nace
  // con la convocatoria que se acaba de retirar). Tipo "convocatoria": no se silencia
  // (`NO_SILENCIABLES`), igual que el de estar convocado — quien recibió aquel tiene
  // que enterarse de que ya no vale.
  const { quitados } = cambiosDeConvocatoria(
    boards.map((b) => ({ tablero: b.tablero, playerId: b.player_id })),
    []
  );
  const perfiles = await perfilesDeFichas(quitados);
  const destinatarios = quitados
    .map((id) => perfiles.get(id))
    .filter((id): id is string => Boolean(id));
  await avisar(destinatarios, {
    tipo: "convocatoria",
    titulo: `Convocatoria retirada · ${match.equipoNombre}`,
    cuerpo: textoRetirada(jornadaDeAviso(match)),
    url: `/club/jornadas/${matchId}`,
  });

  revalidarJornada(match.teamId, matchId);
  return { ok: true, notificados: destinatarios.length };
}
