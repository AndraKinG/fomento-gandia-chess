import { createAdminClient } from "@/lib/supabase/admin";
import { avisar } from "@/lib/avisos/enviar";
import { equipoVisiblePorId, type EquiposDePrueba } from "@/lib/club/equipos-de-prueba";
import { leerEquiposDePrueba } from "@/lib/club/equipos-de-prueba-bd";
import { formatearFechaMadrid } from "@/lib/fecha-madrid";

export type JornadaVentana = { id: string; fecha_hora: string };
export type DisponibilidadFila = { match_id: string; player_id: string };
export type UsuarioConFicha = { user_id: string; player_id: string };

/** Una jornada de la ventana, ya sin las de equipos de prueba, con lo que hace falta
 *  para describirla en el modo seco. */
export type JornadaAviso = JornadaVentana & { rival: string; equipo: string };

/**
 * Lo que devuelven la petición y el recordatorio. En modo seco `notificados` es 0 y
 * `destinatarios`, `jornadas` y `texto` dicen a cuántos iría, por qué jornadas y con
 * qué texto; de verdad, `notificados` es a cuántos se les guardó el aviso.
 */
export type ResultadoDisponibilidad = {
  notificados: number;
  destinatarios: number;
  jornadas: string[];
  texto: string;
  seco: boolean;
};

export type OpcionesDisponibilidad = { seco?: boolean };

/**
 * Pura: dadas las jornadas próximas, las respuestas de disponibilidad ya
 * registradas y los usuarios candidatos (con ficha vinculada), devuelve los
 * `user_id` a los que hay que recordar que les falta contestar — es decir,
 * a quien le falte al menos una jornada de la lista por responder.
 *
 * Fuera de alcance a propósito (se resuelve en otras capas):
 * - Que el usuario tenga o no suscripción push, y si le toca recibirla: eso
 *   lo decide `debePush()` dentro de `avisar()`, uno por uno, con las
 *   suscripciones y el silencio del socio. Esta función ni lo mira: a todos
 *   los que devuelve se les guarda el aviso en la bandeja igual, tengan o no
 *   push.
 * - Que el usuario tenga ficha (`player_id`) vinculada, activa y de verdad: el
 *   array `usuarios` que llega aquí ya viene filtrado aguas arriba
 *   (`fichasQueReciben`).
 */
export function calcularDestinatariosRecordatorio(
  jornadas: JornadaVentana[],
  disponibilidades: DisponibilidadFila[],
  usuarios: UsuarioConFicha[]
): string[] {
  const respondidas = new Set(
    disponibilidades.map((d) => `${d.match_id}:${d.player_id}`)
  );
  return usuarios
    .filter((u) => jornadas.some((j) => !respondidas.has(`${j.id}:${u.player_id}`)))
    .map((u) => u.user_id);
}

/** Lista de fechas únicas (día legible en Madrid) de un conjunto de jornadas, unidas con "y". */
function textoFechas(jornadas: JornadaVentana[]): string {
  const fechas = Array.from(
    new Set(
      jornadas.map((j) =>
        formatearFechaMadrid(j.fecha_hora, { day: "2-digit", month: "long", year: "numeric" })
      )
    )
  );
  return fechas.join(" y ");
}

/** "Fomento de Gandia B – Sueca · sáb, 09 ene, 17:00", para el modo seco. */
function describirJornada(j: JornadaAviso): string {
  const cuando = formatearFechaMadrid(j.fecha_hora, {
    weekday: "short", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit",
  });
  return `${j.equipo} – ${j.rival} · ${cuando}`;
}

/** Un embed de PostgREST es un objeto (1:1) o una lista (1:N): aquí, el primero. */
type Embed<T> = T | T[] | null | undefined;
function primero<T>(valor: Embed<T>): T | null {
  if (valor == null) return null;
  return Array.isArray(valor) ? (valor[0] ?? null) : valor;
}

type FilaPerfil = {
  id: string;
  player_id: string | null;
  players: Embed<{ activo: boolean | null; de_prueba: boolean | null }>;
};

/**
 * Pura: de las filas de `profiles` (con su ficha embebida), los socios a los que se
 * les pide la disponibilidad: ficha vinculada, ACTIVA y que NO es de prueba.
 *
 * Una baja no juega, así que preguntarle "¿Puedes jugar?" es ruido; una ficha de prueba
 * no es un socio (spec 2026-12-03, punto 6). Si la ficha no se pudo leer (embed vacío)
 * se deja fuera: mejor no avisar a uno que avisar a una baja.
 */
export function fichasQueReciben(filas: readonly FilaPerfil[]): UsuarioConFicha[] {
  return filas.flatMap((p) => {
    const ficha = primero(p.players);
    if (!p.player_id || !ficha) return [];
    if (ficha.activo !== true || ficha.de_prueba === true) return [];
    return [{ user_id: p.id, player_id: p.player_id }];
  });
}

type FilaJornada = {
  id: string;
  team_id: string;
  fecha_hora: string | null;
  rival: string;
  teams: Embed<{ nombre: string }>;
};

/**
 * Pura: las jornadas de la ventana que cuentan para pedir y recordar — con fecha y de
 * equipos de verdad. Las de un equipo de prueba (0055) no se le piden a nadie: el ensayo
 * no puede mandar un "¿Puedes jugar?" a todo el club. Si no se sabe qué equipos son de
 * prueba (`null`), ninguna: mejor no pedir esta vez que pedir la del ensayo.
 */
export function jornadasReales(
  filas: readonly FilaJornada[],
  equiposDePrueba: EquiposDePrueba
): JornadaAviso[] {
  return filas.flatMap((j) => {
    const equipo = primero(j.teams);
    if (typeof j.fecha_hora !== "string") return [];
    if (!equipoVisiblePorId(j.team_id, equiposDePrueba, false)) return [];
    return [
      { id: j.id, fecha_hora: j.fecha_hora, rival: j.rival, equipo: equipo?.nombre ?? "Equipo" },
    ];
  });
}

/**
 * Socios a los que se les pide la disponibilidad (ver `fichasQueReciben`).
 *
 * NO filtra por suscripción push: a quien no tiene push se le guarda igual el aviso en
 * la bandeja; quién recibe además el push lo decide `debePush()` dentro de `avisar()`.
 */
async function usuariosConFicha(
  admin: ReturnType<typeof createAdminClient>
): Promise<UsuarioConFicha[]> {
  const { data: profiles } = await admin
    .from("profiles")
    .select("id, player_id, players(activo, de_prueba)")
    .not("player_id", "is", null);
  return fichasQueReciben((profiles ?? []) as unknown as FilaPerfil[]);
}

/** Jornadas pendientes de equipos de verdad cuya fecha cae en los próximos `diasVentana` días. */
async function jornadasProximas(
  admin: ReturnType<typeof createAdminClient>,
  diasVentana: number
): Promise<JornadaAviso[]> {
  const ahora = new Date();
  const limite = new Date(ahora.getTime() + diasVentana * 24 * 60 * 60 * 1000);
  // Qué equipos son de prueba (0055) se lee aparte: sin la 0055 son ninguno; con otro
  // fallo, no se sabe y no se pide nada (ver `jornadasReales`).
  const [{ data }, equiposDePrueba] = await Promise.all([
    admin
      .from("matches")
      .select("id, team_id, fecha_hora, rival, teams(nombre)")
      .eq("estado", "pendiente")
      .gte("fecha_hora", ahora.toISOString())
      .lte("fecha_hora", limite.toISOString())
      .order("fecha_hora"),
    leerEquiposDePrueba(admin),
  ]);
  return jornadasReales((data ?? []) as unknown as FilaJornada[], equiposDePrueba);
}

type AvisoDisponibilidad = {
  tipo: "disponibilidad_peticion" | "disponibilidad_recordatorio";
  titulo: string;
  cuerpo: string;
  url: string;
};

function avisoDe(
  tipo: AvisoDisponibilidad["tipo"],
  jornadas: JornadaVentana[]
): AvisoDisponibilidad {
  return {
    tipo,
    titulo: "¿Puedes jugar?",
    cuerpo: `Jornada del ${textoFechas(jornadas)}: marca tu disponibilidad`,
    url: "/club/disponibilidad",
  };
}

/**
 * El ÚLTIMO paso, y el único que escribe: en seco no se llama a `avisar()` (ni se
 * guarda en la bandeja ni sale ningún push), solo se describe lo que se haría.
 */
async function entregar(
  destinatarios: string[],
  jornadas: JornadaAviso[],
  aviso: AvisoDisponibilidad | null,
  seco: boolean
): Promise<ResultadoDisponibilidad> {
  const resumen = {
    destinatarios: aviso ? destinatarios.length : 0,
    jornadas: jornadas.map(describirJornada),
    texto: aviso ? `${aviso.titulo} ${aviso.cuerpo}` : "",
    seco,
  };
  if (seco || !aviso || destinatarios.length === 0) return { notificados: 0, ...resumen };
  const { guardados } = await avisar(destinatarios, aviso);
  return { notificados: guardados, ...resumen };
}

/**
 * Petición semanal de disponibilidad: a los socios con ficha activa y de verdad, para
 * las jornadas pendientes de equipos de verdad de los próximos `diasVentana` días (7 en
 * producción y en el botón de Admin; se amplía en modo de prueba desde la ruta del cron).
 *
 * `{ seco: true }` no guarda ni manda nada: dice a cuántos iría, por qué jornadas y con
 * qué texto (`?forzar=pedir&seco=1` en el cron).
 */
export async function pedirDisponibilidadSemana(
  diasVentana = 7,
  opciones: OpcionesDisponibilidad = {}
): Promise<ResultadoDisponibilidad> {
  const seco = opciones.seco === true;
  const admin = createAdminClient();
  const jornadas = await jornadasProximas(admin, diasVentana);
  if (jornadas.length === 0) return entregar([], [], null, seco);

  const usuarios = await usuariosConFicha(admin);
  return entregar(
    usuarios.map((u) => u.user_id),
    jornadas,
    avisoDe("disponibilidad_peticion", jornadas),
    seco
  );
}

/**
 * Recordatorio: SOLO a los socios (los mismos que en la petición) cuyo player no tiene
 * fila de `availability` para alguna jornada de los próximos `diasVentana` días (4 en
 * producción). `{ seco: true }` igual que en la petición.
 */
export async function recordarPendientes(
  diasVentana = 4,
  opciones: OpcionesDisponibilidad = {}
): Promise<ResultadoDisponibilidad> {
  const seco = opciones.seco === true;
  const admin = createAdminClient();
  const jornadas = await jornadasProximas(admin, diasVentana);
  if (jornadas.length === 0) return entregar([], [], null, seco);

  const [{ data: disponibilidades }, usuarios] = await Promise.all([
    admin
      .from("availability")
      .select("match_id, player_id")
      .in(
        "match_id",
        jornadas.map((j) => j.id)
      ),
    usuariosConFicha(admin),
  ]);

  const destinatarios = calcularDestinatariosRecordatorio(
    jornadas,
    (disponibilidades ?? []) as DisponibilidadFila[],
    usuarios
  );
  return entregar(
    destinatarios,
    jornadas,
    avisoDe("disponibilidad_recordatorio", jornadas),
    seco
  );
}
