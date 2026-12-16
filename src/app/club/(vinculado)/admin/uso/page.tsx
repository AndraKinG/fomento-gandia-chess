import { redirect } from "next/navigation";
import { sesionActual } from "@/lib/auth/sesion";
import { createServerSupabase } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { Cabecera } from "@/components/ui/Cabecera";
import { Dato } from "./Dato";
import { EnLineaAhora } from "./EnLineaAhora";
import { Tarjeta } from "@/components/ui/Tarjeta";
import { Contenedor } from "@/components/ui/Contenedor";
import { Pestana, Pestanas } from "@/components/ui/Pestanas";
import { EstadoVacio } from "@/components/ui/EstadoVacio";
import { nombreDeFila, nombreVisible } from "@/lib/club/nombre-socio";
import { formatearFechaMadrid } from "@/lib/fecha-madrid";
import { embudo, sinEntrarDesde, tramos } from "@/lib/uso/panel";
import { Embudo } from "./Embudo";
import { ListaNombres } from "./ListaNombres";
import { Tendencia } from "./Tendencia";
import { BarrasActivos } from "./BarrasActivos";
import { BarrasZonas, type GrupoZonas } from "./BarrasZonas";
import {
  agruparUso,
  conUnDecimal,
  MINUTOS_POR_LATIDO,
  mediaConectados,
  porcentajeDelClub,
  tiempoDeUso,
  tiempoPorSocio,
  type Periodo,
  type UsoDia,
} from "@/lib/uso/agrupar";

/**
 * El panel de datos de uso, solo para el admin (la página lo comprueba ella misma,
 * además del layout de /club/admin).
 *
 * TRES BLOQUES, y el orden es el de las preguntas que se hacen de verdad
 * (reordenado el 2026-08-12 a petición del propietario, que pidió "datos más
 * útiles y todo mejor estructurado"):
 *
 * 1. **¿Cuánto club hay dentro?** Adopción: cuentas, notificaciones, quién tiene
 *    cuenta, quién ha entrado (en los últimos 12 meses) y quién tiene avisos. No depende del periodo — es una foto de hoy.
 * 2. **¿Se está usando?** Las cifras del periodo en curso, en grande.
 * 3. **¿Va a mejor o a peor?** La tabla, para comparar periodos.
 *
 * QUÉ ENSEÑA Y QUÉ NO: contadores agregados del latido (ver la decisión de
 * privacidad en la migración 0032) más la actividad que YA estaba en la base con
 * su fecha, agregada al consultarla por `recuento_uso`. De cada socio solo se
 * sabe "entró tal día", nunca a qué hora ni qué miró.
 *
 * CUÁNTO SE MIRA HACIA ATRÁS según el periodo: 14 días, 12 semanas o 12 meses.
 */

/**
 * Cuánto se mira hacia atrás y cuántas filas se enseñan.
 *
 * SON DOS NÚMEROS Y NO UNO, y esa es la corrección: se pedían 84 días para enseñar 12
 * semanas, pero 84 días caen sobre TRECE semanas del calendario —la primera, cortada
 * por la mitad—. La tabla decía "Últimas 12 semanas" y traía 13 filas, y la de arriba
 * del todo era media semana enseñada como si fuera entera, o sea el peor dato de la
 * tabla siendo mentira. Igual en meses (366 días tocan 13 meses) y en días (la ventana
 * incluye hoy, así que eran 15). Ahora se pide de más a propósito y se corta a lo que
 * dice el título.
 */
const VENTANAS: Record<Periodo, { dias: number; filas: number; titulo: string }> = {
  dia: { dias: 14, filas: 14, titulo: "Últimos 14 días" },
  semana: { dias: 7 * 13, filas: 12, titulo: "Últimas 12 semanas" },
  mes: { dias: 400, filas: 12, titulo: "Últimos 12 meses" },
};

function esPeriodo(v: string | undefined): v is Periodo {
  return v === "dia" || v === "semana" || v === "mes";
}

/** Etiqueta corta para debajo de las barras del gráfico. */
function etiquetaCorta(clave: string, periodo: Periodo): string {
  const f = new Date(`${clave}T00:00:00`);
  if (periodo === "mes") return f.toLocaleDateString("es-ES", { month: "short" });
  if (periodo === "dia") return String(f.getDate());
  return f.toLocaleDateString("es-ES", { day: "numeric", month: "short" });
}

const MS_DIA = 86_400_000;

/** El día siguiente (UTC) como instante ISO: límite EXCLUSIVO del tramo. */
function inicioDelDiaSiguiente(dia: string): string {
  return new Date(Date.parse(`${dia}T00:00:00Z`) + MS_DIA).toISOString();
}

type Tramo = { desde: string; hasta: string };

/**
 * Cuántas filas de `tabla` caen en el tramo (`>= desde` y `< hasta + 1 día`, en UTC).
 * Solo cuenta, no trae filas: `head: true`. Con la clave de servicio porque varias de
 * estas tablas tienen RLS que no deja a un admin contar las filas de los demás.
 */
async function contar(
  admin: ReturnType<typeof createAdminClient>,
  tabla: string,
  columna: string,
  tramo: Tramo,
  filtro?: { columna: string; valor: string } | { columna: string; en: readonly string[] }
): Promise<number | null> {
  let q = admin
    .from(tabla)
    .select("*", { count: "exact", head: true })
    .gte(columna, `${tramo.desde}T00:00:00Z`)
    .lt(columna, inicioDelDiaSiguiente(tramo.hasta));
  if (filtro) q = "en" in filtro ? q.in(filtro.columna, [...filtro.en]) : q.eq(filtro.columna, filtro.valor);
  const { count, error } = await q;
  // NO SE TRAGA EL ERROR: un fallo no es un 0 (un 0 diría "nadie lo usa"). Se apunta
  // en el log y la fila sale con "—" y "no se pudo contar".
  if (error) {
    console.error(`[uso] no se pudo contar ${tabla}.${columna}: ${error.message}`);
    return null;
  }
  return count ?? 0;
}

/**
 * Lee TODAS las filas de una consulta, de mil en mil: PostgREST corta en 1000 sin
 * avisar, y en un club que crece eso recortaría el panel en silencio. La consulta debe
 * llevar un orden ESTABLE (si no, una página puede repetir o saltarse filas). Devuelve
 * una sola promesa para que siga dentro del `Promise.all`.
 */
async function leerTodas(
  pagina: (desde: number, hasta: number) => PromiseLike<{
    data: Record<string, unknown>[] | null;
    error: { message: string } | null;
  }>
): Promise<Record<string, unknown>[]> {
  const filas: Record<string, unknown>[] = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await pagina(i, i + 999);
    if (error) throw new Error(`Panel de uso: ${error.message}`);
    filas.push(...(data ?? []));
    // Se para en una página VACÍA, no suponiendo que el tamaño de página es 1000: si el
    // servidor devolviera menos por página, cortar por "menos de 1000" perdería filas.
    if ((data ?? []).length === 0) return filas;
  }
}

/**
 * Cuántos valores DISTINTOS de `columnaId` hay en las filas del tramo (se leen paginadas,
 * es un conjunto pequeño). `null` si la lectura falla: un fallo no es un 0.
 */
async function sociosDistintos(
  admin: ReturnType<typeof createAdminClient>,
  tabla: string,
  columnaId: string,
  columnaFecha: string,
  tramo: Tramo
): Promise<number | null> {
  try {
    const filas = await leerTodas((i, f) =>
      admin
        .from(tabla)
        .select(columnaId)
        .gte(columnaFecha, `${tramo.desde}T00:00:00Z`)
        .lt(columnaFecha, inicioDelDiaSiguiente(tramo.hasta))
        .order(columnaId)
        .range(i, f) as unknown as PromiseLike<{
        data: Record<string, unknown>[] | null;
        error: { message: string } | null;
      }>
    );
    return new Set(filas.map((r) => r[columnaId])).size;
  } catch (e) {
    console.error(`[uso] no se pudo contar ${tabla}.${columnaId}: ${e instanceof Error ? e.message : e}`);
    return null;
  }
}

/** Cada área de "qué se usa": tabla y columna con la fecha en que ocurre. */
const AREAS = [
  { grupo: "Interclubs", etiqueta: "Convocatorias publicadas", tabla: "lineups", columna: "publicada_at" },
  { grupo: "Torneos del club", etiqueta: "Inscripciones", tabla: "club_tournament_players", columna: "created_at" },
  // `propuesto_en` NO sirve: el trigger de la 0057 lo borra al confirmar o rechazar.
  // Lo que queda es la firma: resultados que los jugadores dieron por buenos.
  { grupo: "Torneos del club", etiqueta: "Resultados apuntados por los jugadores", tabla: "club_pairings", columna: "firmado_en", filtro: { columna: "firma", en: ["rival", "solo"] } },
  { grupo: "Partidas", etiqueta: "En vivo", tabla: "live_games", columna: "creada_en" },
  { grupo: "Partidas", etiqueta: "Retos", tabla: "challenges", columna: "creado_en" },
  { grupo: "Partidas", etiqueta: "Subidas", tabla: "games", columna: "created_at" },
  { grupo: "Chat e IA", etiqueta: "Mensajes de chat", tabla: "live_chat", columna: "creado_en" },
  // La IA no se cuenta aquí: sale de sumar `uso_diario.mensajes_ia`.
  { grupo: "Noticias", etiqueta: "Propuestas", tabla: "noticias", columna: "created_at", filtro: { columna: "origen", valor: "propuesta" } },
  { grupo: "Noticias", etiqueta: "Publicadas", tabla: "noticias", columna: "publicada_en" },
] as const;

function etiqueta(clave: string, periodo: Periodo): string {
  const f = new Date(`${clave}T00:00:00`);
  if (periodo === "mes") {
    return f.toLocaleDateString("es-ES", { month: "long", year: "numeric" });
  }
  const dia = f.toLocaleDateString("es-ES", { day: "numeric", month: "short" });
  return periodo === "semana" ? `Sem. del ${dia}` : dia;
}

export default async function UsoPage({
  searchParams,
}: {
  searchParams: Promise<{ periodo?: string }>;
}) {
  // La puerta del layout NO basta: en Next 16 un layout no impide que la página se
  // renderice en una petición RSC suelta, y esta página lee nombres de socios con la
  // clave de servicio. Por eso la comprobación de admin se repite aquí.
  const sesion = await sesionActual();
  if (!sesion?.esAdmin) redirect("/club");

  const { periodo: pedido } = await searchParams;
  const periodo: Periodo = esPeriodo(pedido) ? pedido : "dia";
  const ventana = VENTANAS[periodo];

  const desde = new Date();
  desde.setDate(desde.getDate() - ventana.dias);
  const desdeIso = desde.toISOString().slice(0, 10);

  // El recuento va con la clave de servicio: las funciones de la 0032 tienen el
  // EXECUTE revocado a los clientes. La puerta de admin está arriba.
  const admin = createAdminClient();
  const supabase = await createServerSupabase();

  // Hoy EN UTC, como `uso_socios_dia.dia` (lo escribe `current_date` de Supabase).
  const hoy = new Date().toISOString().slice(0, 10);
  const { actual: tramoActual, anterior: tramoAnterior } = tramos(hoy, periodo);

  const [
    { data: recuento },
    { data: diario },
    actividad,
    { count: cuentasTotales },
    { count: cuentasDePrueba },
    { count: vinculadas },
    { count: fichas },
    todosLosDias,
    { data: deHoy },
    { data: sociosActivos, error: errorSocios },
    { data: avisosCuentas },
    { data: ultimasBajas, error: errorBajas },
    [dispActual, dispAnterior],
    conteos,
  ] = await Promise.all([
    admin.rpc("recuento_uso", { desde: desdeIso }),
    admin.from("uso_diario").select("dia, visitas, latidos, mensajes_ia").gte("dia", desdeIso),
    // Paginado y con orden estable: 400 días (mes) × ~46 socios pasa de las 1000 filas.
    leerTodas((i, f) =>
      admin
        .from("uso_socios_dia")
        .select("dia, profile_id, mensajes_ia")
        .gte("dia", desdeIso)
        .order("dia", { ascending: false })
        .order("profile_id")
        .range(i, f)
    ),
    supabase.from("profiles").select("id", { count: "exact", head: true }),
    // LAS CUENTAS DE PRUEBA NO SON EL CLUB (migración 0040): su latido ya no se
    // apunta, pero los denominadores de aquí se cuentan en esta pantalla, así que
    // hay que descontarlas también aquí o el "% del club" saldría bajo por una
    // cuenta que no es de nadie. `!inner` porque el filtro va sobre la ficha.
    supabase
      .from("profiles")
      .select("id, players!inner(de_prueba)", { count: "exact", head: true })
      .eq("players.de_prueba", true),
    supabase
      .from("profiles")
      .select("id, players!inner(de_prueba)", { count: "exact", head: true })
      .eq("players.de_prueba", false),
    supabase
      .from("players")
      .select("id", { count: "exact", head: true })
      .eq("activo", true)
      .eq("de_prueba", false)
      .eq("invitado", false), // sin invitados (0061): no son del club
    // TODA la historia de quién ha entrado (con `dia`, para la ÚLTIMA visita de cada
    // cuenta), paginada: pasa de las mil filas que PostgREST devuelve de una vez.
    leerTodas((i, f) =>
      admin
        .from("uso_socios_dia")
        .select("profile_id, dia")
        .order("dia", { ascending: false })
        .order("profile_id")
        .range(i, f)
    ),
    // QUIÉN HA ENTRADO HOY, por nombre (lo pidió el propietario el 2026-08-13). El dato
    // ya existía —`uso_socios_dia` tiene una fila por socio y día desde la 0032— y solo
    // faltaba enseñarlo. Sigue sin haber horas ni pantallas: es "hoy ha entrado", no un
    // registro de lo que hace cada uno.
    //
    // `dia` lo escribe Postgres con `current_date`, que en Supabase va en UTC, así que
    // aquí se pide la fecha en UTC y no la de Madrid: buscar la de Madrid dejaría fuera
    // a quien entre entre medianoche y las 2:00.
    admin
      .from("uso_socios_dia")
      .select("profile_id, visitas, latidos")
      .eq("dia", hoy),
    // Los socios activos con su cuenta (si la tienen). `profiles.player_id` es único,
    // así que PostgREST devuelve un objeto (o null); se tolera también un array. Las
    // fichas de prueba e invitados quedan fuera, y con ellas sus cuentas.
    admin
      .from("players")
      .select("id, nombre, apodo, profiles(id)")
      .eq("activo", true)
      .eq("de_prueba", false)
      .eq("invitado", false),
    // Cuentas con avisos (una o varias suscripciones por cuenta): se cruza luego con
    // las cuentas de socios activos.
    admin.from("push_subscriptions").select("user_id"),
    // Las 5 últimas bajas. Las que no tienen fecha (anteriores a la 0065) van al final.
    admin
      .from("players")
      .select("id, nombre, apodo, baja_en, baja_por")
      .eq("activo", false)
      .eq("de_prueba", false)
      .eq("invitado", false)
      .order("baja_en", { ascending: false, nullsFirst: false })
      .order("nombre")
      .limit(5),
    // Socios DISTINTOS que contestaron la disponibilidad en cada tramo: la acción guarda
    // una fila de `availability` por jornada, así que contar filas contaría ~10 por socio.
    Promise.all([
      sociosDistintos(admin, "availability", "player_id", "updated_at", tramoActual),
      sociosDistintos(admin, "availability", "player_id", "updated_at", tramoAnterior),
    ]),
    // "Qué se usa": un recuento por área en el tramo actual y otro en el anterior.
    Promise.all(
      AREAS.map(async (a) => {
        const filtro = "filtro" in a ? a.filtro : undefined;
        const [actual, anterior] = await Promise.all([
          contar(admin, a.tabla, a.columna, tramoActual, filtro),
          contar(admin, a.tabla, a.columna, tramoAnterior, filtro),
        ]);
        return { actual: actual ?? 0, anterior: anterior ?? 0, error: actual === null || anterior === null };
      })
    ),
  ]);

  // "Cuentas creadas" tampoco cuenta las de prueba. Se resta en vez de filtrarse en
  // la consulta porque el total incluye las cuentas SIN ficha (recién registradas,
  // todavía sin vincular) y un `!inner` las dejaría fuera a todas.
  const cuentas = Math.max(0, (cuentasTotales ?? 0) - (cuentasDePrueba ?? 0));

  // Se casan las dos fuentes por día: el recuento trae TODOS los días de la
  // ventana (generate_series), así que es la espina; el diario del latido puede
  // tener huecos (días sin nadie) y se rellena con ceros.
  const latidosPorDia = new Map(
    (diario ?? []).map((f) => [
      f.dia as string,
      { visitas: f.visitas, latidos: f.latidos, mensajesIa: f.mensajes_ia ?? 0 },
    ])
  );
  const dias: UsoDia[] = ((recuento ?? []) as Record<string, unknown>[]).map((f) => ({
    dia: String(f.dia),
    visitas: latidosPorDia.get(String(f.dia))?.visitas ?? 0,
    latidos: latidosPorDia.get(String(f.dia))?.latidos ?? 0,
    nuevos: Number(f.nuevos),
    partidasVivo: Number(f.partidas_vivo),
    retos: Number(f.retos),
    partidasSubidas: Number(f.partidas_subidas),
    mensajesChat: Number(f.mensajes_chat),
    avisos: Number(f.avisos),
    pushEntregados: Number(f.push_entregados),
    mensajesIa: latidosPorDia.get(String(f.dia))?.mensajesIa ?? 0,
  }));

  const pares = actividad.map((a) => ({
    dia: a.dia as string,
    profileId: a.profile_id as string,
    mensajesIa: Number(a.mensajes_ia ?? 0),
  }));

  const todos = agruparUso(dias, pares, periodo);
  const grupos = todos.slice(0, ventana.filas);
  const actual = grupos[0];

  // ---- Embudo, listas y tendencias ----
  const enTramo = (dia: string, t: Tramo) => dia >= t.desde && dia <= t.hasta;
  const activosEnTramo = (t: Tramo) =>
    new Set(pares.filter((p) => enTramo(p.dia, t)).map((p) => p.profileId)).size;
  const sumaDias = (t: Tramo, campo: "nuevos" | "mensajesIa") =>
    dias.filter((d) => enTramo(d.dia, t)).reduce((acc, d) => acc + d[campo], 0);
  // Entran al día y tiempo por socio de cada tramo, en ENTEROS (décimas y minutos):
  // restar decimales daría "+0,30000000000000004".
  const estadisticasTramo = (t: Tramo) => {
    const diasT = dias.filter((d) => enTramo(d.dia, t));
    const porDia = new Map<string, Set<string>>();
    for (const p of pares) {
      if (!enTramo(p.dia, t)) continue;
      const set = porDia.get(p.dia) ?? new Set<string>();
      set.add(p.profileId);
      porDia.set(p.dia, set);
    }
    const sumaDiaria = [...porDia.values()].reduce((acc, x) => acc + x.size, 0);
    const latidos = diasT.reduce((acc, d) => acc + d.latidos, 0);
    const activosT = activosEnTramo(t);
    return {
      entranDecimas: diasT.length > 0 ? Math.round((sumaDiaria * 10) / diasT.length) : 0,
      minutosPorSocio: activosT > 0 ? Math.round((latidos * MINUTOS_POR_LATIDO) / activosT) : 0,
    };
  };
  const estActual = estadisticasTramo(tramoActual);
  const estAnterior = estadisticasTramo(tramoAnterior);
  // La IA del tramo sale de `uso_diario`, que es lo que ya trae `dias` (mensajesIa).
  const iaActual = sumaDias(tramoActual, "mensajesIa");
  const iaAnterior = sumaDias(tramoAnterior, "mensajesIa");

  // Sin la lista de socios no hay embudo: mejor el error que un embudo a cero.
  if (errorSocios) throw new Error(`Panel de uso: ${errorSocios.message}`);
  const socios = (sociosActivos ?? []).map((p) => {
    const embed = p.profiles as unknown as { id: string } | { id: string }[] | null;
    const cuenta = Array.isArray(embed) ? embed[0] : embed;
    return { id: p.id as string, nombre: nombreDeFila(p), profileId: cuenta?.id ?? null };
  });
  const conCuenta = socios.filter((s) => s.profileId !== null) as {
    nombre: string;
    profileId: string;
  }[];

  const ultimaVisita = new Map<string, string>();
  for (const f of todosLosDias) {
    const id = f.profile_id as string;
    const dia = f.dia as string;
    const previa = ultimaVisita.get(id);
    if (!previa || dia > previa) ultimaVisita.set(id, dia);
  }
  const conAvisos = new Set((avisosCuentas ?? []).map((f) => f.user_id as string));

  // DESVÍO A PROPÓSITO: el paso "avisos" cuenta CUENTAS con al menos un dispositivo, no
  // dispositivos (el antiguo "Avisos activados"): con dos móviles una cuenta contaría
  // dos veces y el porcentaje podría pasar del 100 %.
  const pasosEmbudo = embudo({
    socios: socios.length,
    conCuenta: conCuenta.length,
    entraron: conCuenta.filter((c) => ultimaVisita.has(c.profileId)).length,
    conAvisos: conCuenta.filter((c) => conAvisos.has(c.profileId)).length,
  });
  const sinCuenta = socios
    .filter((s) => s.profileId === null)
    .map((s) => ({ clave: s.id, nombre: s.nombre }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  const noEntran = sinEntrarDesde(conCuenta, ultimaVisita, hoy).map((s) => ({
    clave: s.profileId,
    nombre: s.nombre,
    detalle: s.diasSinEntrar === null ? "nunca" : `hace ${s.diasSinEntrar} días`,
  }));

  // Quién dio de baja: el nombre de la ficha de la cuenta que lo hizo.
  const idsBaja = [
    ...new Set((ultimasBajas ?? []).map((b) => b.baja_por as string | null).filter((x): x is string => !!x)),
  ];
  const { data: quienBaja, error: errorQuienBaja } =
    idsBaja.length > 0
      ? await admin.from("profiles").select("id, players(nombre, apodo)").in("id", idsBaja)
      : { data: [] as { id: string; players: unknown }[], error: null };
  // Si falla, solo se omiten los nombres ("por X"): lo demás de la lista sigue valiendo.
  if (errorQuienBaja) console.error(`[uso] no se pudo leer quién dio de baja: ${errorQuienBaja.message}`);
  if (errorBajas) console.error(`[uso] no se pudieron leer las bajas: ${errorBajas.message}`);
  // Solo si la cuenta tiene ficha: sin ella `nombreVisible` daría "Socio", y "por Socio"
  // no dice nada; mejor omitir el "por".
  const nombreDeCuenta = new Map(
    (quienBaja ?? [])
      .filter((p) => p.players)
      .map((p) => [p.id as string, nombreVisible(p.players as { nombre: string; apodo?: string | null })])
  );

  const gruposZonas: GrupoZonas[] = [];
  AREAS.forEach((a, i) => {
    let g = gruposZonas.find((x) => x.titulo === a.grupo);
    if (!g) {
      g = { titulo: a.grupo, filas: [] };
      gruposZonas.push(g);
    }
    // Al abrir el grupo Interclubs va primero la disponibilidad (socios distintos).
    if (a.grupo === "Interclubs" && g.filas.length === 0) {
      g.filas.push({
        etiqueta: "Socios que han contestado la disponibilidad",
        actual: dispActual ?? 0,
        anterior: dispAnterior ?? 0,
        error: dispActual === null || dispAnterior === null,
      });
    }
    g.filas.push({ etiqueta: a.etiqueta, ...conteos[i] });
    // La IA va justo tras el chat, en su mismo grupo.
    if (a.grupo === "Chat e IA") {
      g.filas.push({ etiqueta: "Preguntas a la IA", actual: iaActual, anterior: iaAnterior });
    }
  });

  // Los nombres de quien ha entrado hoy. Se resuelven en una segunda consulta y no con
  // un embed sobre `uso_socios_dia`: esa tabla no tiene relación declarada con
  // `profiles` (la 0032 la dejó suelta a propósito, es un contador), así que PostgREST
  // no puede incrustarla.
  const idsDeHoy = (deHoy ?? []).map((f) => f.profile_id as string);
  const { data: quienes, error: errorQuienes } =
    idsDeHoy.length > 0
      ? await admin.from("profiles").select("id, email, players(nombre, apodo)").in("id", idsDeHoy)
      : { data: [] as { id: string; email: string; players: unknown }[], error: null };
  // Si falla, no salen los nombres de hoy (se apunta en el log): no se inventa nada.
  if (errorQuienes) console.error(`[uso] no se pudo leer quién ha entrado hoy: ${errorQuienes.message}`);

  const visitasPorCuenta = new Map(
    (deHoy ?? []).map((f) => [f.profile_id as string, Number(f.visitas)])
  );
  const hoyHanEntrado = (quienes ?? [])
    .map((p) => ({
      // El correo como respaldo: una cuenta recién creada aún no tiene ficha, y
      // "Socio" repetido tres veces no distingue a nadie.
      nombre: p.players
        ? nombreDeFila(p.players)
        : ((p.email as string) ?? "Cuenta sin ficha"),
      visitas: visitasPorCuenta.get(p.id as string) ?? 0,
    }))
    .sort((a, b) => b.visitas - a.visitas || a.nombre.localeCompare(b.nombre));

  return (
    <main className="min-h-dvh bg-fondo pb-10">
      <Cabecera
        titulo="Datos de uso"
        subtitulo="Cuánto club hay dentro de la app"
        volverA="/club/admin"
        medida="panel"
      />
      <Contenedor medida="panel" className="space-y-6">
        {/* ---- 1. ADOPCIÓN: la foto de hoy, sin depender del periodo ---- */}
        <section className="space-y-2">
          <h2 className="px-1 text-sm font-semibold uppercase tracking-wide text-tinta-suave">
            El club en la app
          </h2>
          {/* LAS COLUMNAS LAS DECIDE LA REJILLA, con un mínimo de 11rem por tarjeta:
              en un móvil estrecho salen a una columna y a todo lo ancho, y en un monitor
              caben cinco o seis, sin escribir un solo breakpoint ni tener que volver a
              acertar el número cada vez que se añade una tarjeta. */}
          <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-3">
            {/* EL ÚNICO DATO EN VIVO del panel, y va primero: es lo que se mira al
                entrar. Sale de la presencia que ya alimenta el círculo verde. */}
            <EnLineaAhora />
            <Dato
              titulo="Cuentas creadas"
              valor={String(cuentas)}
              nota={`de ${fichas ?? 0} socios`}
            />
            <Dato
              titulo="Con ficha vinculada"
              valor={String(vinculadas ?? 0)}
              nota="pueden usarlo todo"
            />
          </div>

          {/* QUIÉN HA ENTRADO HOY, con nombre. Va en este bloque y no en el del periodo
              porque es siempre de hoy, como el resto de la foto de arriba: con el
              selector en "mes" seguiría diciendo lo de hoy y ahí confundiría. */}
          <Tarjeta compacta>
            <p className="text-xs font-semibold uppercase tracking-wide text-tinta-suave">
              Hoy han entrado ({hoyHanEntrado.length})
            </p>
            {hoyHanEntrado.length === 0 ? (
              <p className="mt-1 text-sm text-tinta-suave">Todavía nadie.</p>
            ) : (
              <p className="mt-1 break-words text-sm text-tinta">
                {hoyHanEntrado
                  .map((p) => (p.visitas > 1 ? `${p.nombre} (${p.visitas})` : p.nombre))
                  .join(" · ")}
              </p>
            )}
            <p className="mt-1.5 text-xs text-tinta-suave">
              Entre paréntesis, las veces que ha entrado (una visita cada 5 h como
              máximo). No se guarda a qué hora ni qué pantallas ha visto.
            </p>
          </Tarjeta>

          {/* DEL SOCIO A LA APP: cuántos tienen cuenta, cuántos han entrado, cuántos
              tienen avisos. Los porcentajes son sobre los socios activos. */}
          <Tarjeta>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-tinta-suave">
              De los socios a la app
            </p>
            <Embudo pasos={pasosEmbudo} />
          </Tarjeta>

          <Tarjeta compacta className="space-y-3">
            <ListaNombres
              titulo="Les falta cuenta"
              items={sinCuenta}
              vacio="Todos los socios activos tienen cuenta."
            />
            <ListaNombres
              titulo="No entran desde hace más de 3 semanas"
              items={noEntran}
              vacio="Todas las cuentas han entrado en las últimas 3 semanas."
            />
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-tinta-suave">
                Últimas bajas
              </p>
              {errorBajas ? (
                <p className="mt-1 text-sm text-tinta-suave">No se pudieron leer las bajas.</p>
              ) : (ultimasBajas ?? []).length === 0 ? (
                <p className="mt-1 text-sm text-tinta-suave">Ninguna.</p>
              ) : (
                <ul className="mt-1.5 space-y-1 text-sm text-tinta">
                  {(ultimasBajas ?? []).map((b) => {
                    const quien = b.baja_por ? nombreDeCuenta.get(b.baja_por as string) : null;
                    return (
                      <li key={b.id as string} className="break-words">
                        {nombreDeFila(b)}
                        <span className="text-xs text-tinta-suave">
                          {" · "}
                          {b.baja_en
                            ? formatearFechaMadrid(b.baja_en as string, {
                                day: "numeric",
                                month: "short",
                                year: "numeric",
                              })
                            : "sin fecha registrada"}
                          {quien ? ` · por ${quien}` : ""}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </Tarjeta>
        </section>

        {/* ---- 2. EL PERIODO EN CURSO, en grande ---- */}
        <section className="space-y-2">
          {/* EN MÓVIL, EL TÍTULO ARRIBA Y LAS PESTAÑAS EN SU PROPIA FILA, mismo patrón
              que la cabecera de /club/partidas. Con `justify-between` en una sola fila,
              los tres botones se repartían los 196 px que sobraban al lado del título:
              59 px cada uno, de los que 24 se los come el relleno, así que "Semana"
              pedía 66 y solo tenía 59 — y como las pastillas llevan `whitespace-nowrap`
              a propósito (para no partir el texto en dos líneas), lo que sobraba se
              pintaba FUERA de la pastilla. Medido en un Redmi 9 Pro: 393 px de ancho.
              Con la fila entera para ellas, cada pastilla pasa de 59 a ~120 px. */}
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <h2 className="px-1 text-sm font-semibold uppercase tracking-wide text-tinta-suave">
              {periodo === "dia" ? "Hoy" : periodo === "semana" ? "Esta semana" : "Este mes"}
            </h2>
            <Pestanas>
              {/* "Por día" apunta a la URL LIMPIA, que ya significa día por
                  defecto: así el mismo estado tiene siempre la misma dirección. */}
              <Pestana href="/club/admin/uso" activa={periodo === "dia"}>
                Día
              </Pestana>
              <Pestana href="/club/admin/uso?periodo=semana" activa={periodo === "semana"}>
                Semana
              </Pestana>
              <Pestana href="/club/admin/uso?periodo=mes" activa={periodo === "mes"}>
                Mes
              </Pestana>
            </Pestanas>
          </div>

          {actual && (
            <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-3">
              <Dato
                titulo="Socios activos"
                valor={String(actual.activos)}
                nota={porcentajeDelClub(actual.activos, vinculadas ?? 0) + " de las cuentas"}
                tendencia={
                  <Tendencia
                    actual={activosEnTramo(tramoActual)}
                    anterior={activosEnTramo(tramoAnterior)}
                  />
                }
              />
              <Dato
                titulo="Nuevos"
                tendencia={
                  <Tendencia
                    actual={sumaDias(tramoActual, "nuevos")}
                    anterior={sumaDias(tramoAnterior, "nuevos")}
                  />
                }
                valor={actual.nuevos > 0 ? `+${actual.nuevos}` : "0"}
                nota="entran por primera vez"
              />
              {/* ENTRAN AL DÍA y "socios activos" son dos preguntas distintas: en
                  una semana pueden entrar 10 socios distintos siendo 2 al día. La
                  primera mide alcance; esta, el pulso diario. */}
              <Dato
                titulo="Entran al día"
                tendencia={
                  <Tendencia
                    actual={estActual.entranDecimas}
                    anterior={estAnterior.entranDecimas}
                    formato={(n) => conUnDecimal(n / 10)}
                  />
                }
                valor={conUnDecimal(actual.activosPorDia)}
                nota="de media"
              />
              <Dato
                titulo="Tiempo por socio"
                tendencia={
                  <Tendencia
                    actual={estActual.minutosPorSocio}
                    anterior={estAnterior.minutosPorSocio}
                    formato={(n) => `${n} min`}
                  />
                }
                valor={tiempoPorSocio(actual.latidos, actual.activos)}
                nota={`${tiempoDeUso(actual.latidos)} en total`}
              />
              {/* Se divide entre los días QUE LLEVA el periodo, no entre 7 o 30 fijos:
                  la semana en curso puede llevar dos días, y con el divisor fijo la
                  media salía hasta tres veces más baja de lo que era — justo en la
                  columna con la que se compara contra las semanas ya cerradas. */}
              <Dato
                titulo="Conectados a la vez"
                valor={mediaConectados(actual.latidos, actual.dias)}
                nota="de media"
              />
              {/* EL ASISTENTE (migración 0044). Los mensajes solos engañan —cuarenta
                  pueden ser el club entero o una persona—, así que el dato que decide
                  va debajo: cuántos socios distintos lo han usado. */}
              <Dato
                titulo="Preguntas a la IA"
                tendencia={<Tendencia actual={iaActual} anterior={iaAnterior} />}
                valor={String(actual.mensajesIa)}
                nota={
                  actual.sociosIa === 1 ? "1 socio" : `${actual.sociosIa} socios`
                }
              />
            </div>
          )}

          {/* El gráfico: socios activos por periodo, de más viejo a más nuevo. */}
          {grupos.length > 0 && (
            <Tarjeta>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-tinta-suave">
                Socios activos · {ventana.titulo.toLowerCase()}
              </p>
              <BarrasActivos
                barras={[...grupos].reverse().map((g) => ({
                  etiqueta: etiqueta(g.clave, periodo),
                  corta: etiquetaCorta(g.clave, periodo),
                  activos: g.activos,
                }))}
              />
              <p className="mt-2 text-xs text-tinta-suave">
                Las flechas comparan con el mismo tramo del periodo anterior, hasta donde
                da (el mes anterior puede ser más corto; «Hoy» compara una parte de hoy
                con todo ayer, así que por la mañana tiende a salir ▼).
              </p>
            </Tarjeta>
          )}
        </section>

        {/* ---- 2b. QUÉ SE USA ---- */}
        <section className="space-y-2">
          <h2 className="px-1 text-sm font-semibold uppercase tracking-wide text-tinta-suave">
            Qué se usa
          </h2>
          <Tarjeta>
            <BarrasZonas grupos={gruposZonas} />
          </Tarjeta>
        </section>

        {/* ---- 3. LA TABLA, para comparar periodos ---- */}
        {grupos.length === 0 ? (
          <Tarjeta>
            <EstadoVacio
              icono="📊"
              titulo="Todavía no hay datos"
              detalle="Los contadores se llenan con el uso; los días anteriores a estrenarlos van a cero."
            />
          </Tarjeta>
        ) : (
          <details className="space-y-2">
            <summary className="cursor-pointer px-1 text-sm font-semibold uppercase tracking-wide text-tinta-suave">
              Ver el detalle por periodo · {ventana.titulo.toLowerCase()}
            </summary>
            <div className="mt-2 overflow-hidden rounded-2xl border border-borde bg-tarjeta">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    {/* DOS FILAS DE CABECERA: "Gente" y "Actividad" son dos cosas
                        distintas, y nueve columnas seguidas sin agrupar no se leen. */}
                    <tr className="border-b border-borde text-[11px] uppercase tracking-wide text-tinta-suave">
                      <th className="px-3 pt-2" />
                      <th className="px-3 pt-2 text-center font-semibold" colSpan={4}>
                        Gente
                      </th>
                      <th
                        className="border-l border-borde px-3 pt-2 text-center font-semibold"
                        colSpan={6}
                      >
                        Actividad
                      </th>
                    </tr>
                    <tr className="border-b border-borde text-xs text-tinta-suave">
                      <th className="px-3 pb-2 text-left font-medium">Periodo</th>
                      <th className="px-3 pb-2 text-right font-medium">Activos</th>
                      <th className="px-3 pb-2 text-right font-medium">Nuevos</th>
                      <th className="px-3 pb-2 text-right font-medium">Visitas</th>
                      <th className="px-3 pb-2 text-right font-medium">Tiempo</th>
                      <th className="border-l border-borde px-3 pb-2 text-right font-medium" title="Partidas en vivo">
                        En vivo
                      </th>
                      <th className="px-3 pb-2 text-right font-medium">Retos</th>
                      <th className="px-3 pb-2 text-right font-medium" title="Partidas subidas al repositorio">
                        Subidas
                      </th>
                      <th className="px-3 pb-2 text-right font-medium">Chat</th>
                      <th className="px-3 pb-2 text-right font-medium" title="Preguntas al asistente de IA">
                        IA
                      </th>
                      <th className="px-3 pb-2 text-right font-medium" title="Avisos generados / push entregados">
                        Avisos
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-borde">
                    {grupos.map((g) => (
                      <tr key={g.clave} className="text-tinta">
                        <td className="whitespace-nowrap px-3 py-1.5 text-tinta-suave">
                          {etiqueta(g.clave, periodo)}
                        </td>
                        <Num v={g.activos} />
                        <Num v={g.nuevos} />
                        <Num v={g.visitas} />
                        <td className="whitespace-nowrap px-3 py-1.5 text-right tabular-nums">
                          {g.latidos === 0 ? (
                            <span className="text-tinta-suave">—</span>
                          ) : (
                            tiempoDeUso(g.latidos)
                          )}
                        </td>
                        <td className="border-l border-borde px-3 py-1.5 text-right tabular-nums">
                          {g.partidasVivo === 0 ? (
                            <span className="text-tinta-suave">—</span>
                          ) : (
                            g.partidasVivo
                          )}
                        </td>
                        <Num v={g.retos} />
                        <Num v={g.partidasSubidas} />
                        <Num v={g.mensajesChat} />
                        <Num v={g.mensajesIa} />
                        <td className="whitespace-nowrap px-3 py-1.5 text-right tabular-nums">
                          {g.avisos === 0 ? (
                            <span className="text-tinta-suave">—</span>
                          ) : (
                            `${g.avisos} / ${g.pushEntregados}`
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </details>
        )}

        <p className="px-1 text-xs text-tinta-suave">
          Una <b className="font-semibold">visita</b> es entrar en la app, y de cada
          socio se cuenta como mucho una cada cinco horas: recargar la pantalla no
          infla el número. El <b className="font-semibold">tiempo</b> sale del latido
          de la app (cada 5 min con la pestaña delante), así que los días anteriores a
          estrenarlo van a cero. <b className="font-semibold">En línea ahora</b> no se
          guarda en ningún sitio —dura lo que dura una pestaña abierta—, y por eso no
          está en la tabla: de ayer no se puede saber.{" "}
          <b className="font-semibold">Entran al día</b> es la media de socios distintos
          por día, contando también los días en que no entró nadie. De cada socio solo
          se guarda «entró tal día»: sin horas ni pantallas. En «Socios» y en las
          cifras de gente las cuentas de prueba no cuentan; en «Qué se usa» el recuento
          sale de las propias tablas de la app (lo que se hizo en ese tramo), así que
          sí incluye lo que hagan las cuentas de prueba. «Han entrado» y «nunca» solo
          miran 12 meses atrás: las visitas de más de un año se borran por privacidad.
        </p>
      </Contenedor>
    </main>
  );
}

function Num({ v }: { v: number }) {
  return (
    <td className="px-3 py-1.5 text-right tabular-nums">
      {v === 0 ? <span className="text-tinta-suave">—</span> : v}
    </td>
  );
}
