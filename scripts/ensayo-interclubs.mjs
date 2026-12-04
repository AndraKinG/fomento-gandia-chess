/**
 * Ensayo general del Interclubs EN LA APP REAL, con un equipo de prueba.
 *
 *   node scripts/ensayo-interclubs.mjs crear --desplegado  (equipo ENSAYO, fichas, cuentas y jornada)
 *   node scripts/ensayo-interclubs.mjs estado              (qué hay, contraseñas y enlaces)
 *   node scripts/ensayo-interclubs.mjs quitar [--forzar]   (lo borra todo, y lo que se hizo con ello)
 *
 * Paso a paso para usarlo: `docs/referencia/ensayo-interclubs.md`.
 *
 * ANTES, Y EN ESTE ORDEN: la migración 0055 aplicada (`teams.de_prueba`; sin ella `crear`
 * se niega) y el código que esconde los equipos de prueba YA SERVIDO por Vercel en
 * producción. Con el código viejo, TODO EL CLUB vería el equipo ENSAYO y el "¿Puedes
 * jugar?" del lunes iría a todos. Por eso `crear` exige `--desplegado`: es decir "sí, ya
 * está desplegado" a propósito.
 *
 * QUÉ CREA (todo marcado como prueba, y nada más):
 * - en la temporada MÁS RECIENTE (sin tocar cuál está activa), el equipo "ENSAYO" con
 *   `de_prueba = true`, 8 tableros, categoría "Ensayo" y sin margen de ELO;
 * - 10 fichas "PRUEBA Ensayo 1"…"PRUEBA Ensayo 10" (`de_prueba = true`, `activo = true`)
 *   en el orden de fuerza de esa temporada con los números 901 a 910 y ELO oficial de
 *   más a menos;
 * - 3 cuentas `@prueba-club.test` (capitán, socio1 y socio2) vinculadas a las fichas 1, 2
 *   y 3 como un socio aprobado (`profiles.player_id`; el rango "jugador" sale de ahí y el
 *   de capitán, de `team_captains`), y la capitanía del equipo para la ficha 1;
 * - una jornada FUERA contra "Rival de ensayo", ronda 99, el próximo sábado a las 17:00
 *   (hora de Madrid), pendiente y sin sede (para probar a escribirla).
 *
 * POR QUÉ NADIE DE VERDAD SE ENTERA: la app esconde los equipos de prueba a quien no es
 * admin ni ficha de prueba, no pide disponibilidad para sus jornadas, no los sincroniza
 * con la FACV ni salen en la crónica, y su convocatoria solo admite fichas de prueba. Este
 * script solo inserta y borra filas: no llama a la app ni manda ningún aviso.
 *
 * LAS CONTRASEÑAS se generan aquí y se guardan SOLO en `scripts/.ensayo-interclubs.json`
 * (gitignorado). `estado` las enseña.
 *
 * `quitar` borra SOLO lo que apunta el manifiesto (por id, nunca por nombre) y lo que se
 * hizo con ello durante el ensayo: coches y plazas DE LA JORNADA DE ENSAYO, disponibilidad,
 * convocatoria y sus tableros, actas, avisos y suscripciones push de las tres cuentas.
 * Si algo falla, lo dice y deja el manifiesto para volver a intentarlo.
 *
 * Y SE NIEGA si las fichas de prueba se usaron FUERA del ensayo (partidas, retos, torneos
 * del club, coches de otros eventos…): borrar la ficha se llevaría eso en cascada, y ahí
 * puede haber socios de verdad. Lo cuenta y no toca nada; con `--forzar` borra igual.
 * Los avisos que reciba una cuenta de VERDAD (la del propietario, si es admin y toca la
 * jornada) no se borran: apuntarán a una jornada que ya no existe; se borran a mano.
 *
 * OJO: la base es la de PRODUCCIÓN. Es para un rato de ensayo, no para dejarlo.
 */
import { existsSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const MANIFIESTO = "scripts/.ensayo-interclubs.json";
const URL_PRODUCCION = "https://fomento-gandia-chess-swart.vercel.app";
const URL_LOCAL = "http://localhost:3000";

const EQUIPO = { nombre: "ENSAYO", categoria: "Ensayo", num_tableros: 8, margen_elo: null };
const RIVAL = "Rival de ensayo";
const RONDA = 99;
const FICHAS = 10;
const PRIMER_NUMERO = 901;
const ELO_ARRIBA = 1800;
const ELO_PASO = 50;
const CUENTAS = [
  { clave: "capitan", email: "ensayo-capitan@prueba-club.test", ficha: 1 },
  { clave: "socio1", email: "ensayo-socio1@prueba-club.test", ficha: 2 },
  { clave: "socio2", email: "ensayo-socio2@prueba-club.test", ficha: 3 },
];

const env = readFileSync(".env.local", "utf8").replace(/^﻿/, "");
const leer = (k) => (env.match(new RegExp("^" + k + "=(.*)$", "m")) || [])[1]?.trim();
const db = createClient(leer("NEXT_PUBLIC_SUPABASE_URL"), leer("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { autoRefreshToken: false, persistSession: false },
});

const comprobar = ({ error }, que) => {
  if (error) throw new Error(`${que}: ${error.message}`);
};
const leerManifiesto = () => {
  try {
    return JSON.parse(readFileSync(MANIFIESTO, "utf8"));
  } catch {
    return null;
  }
};
const guardar = (m) => writeFileSync(MANIFIESTO, JSON.stringify(m, null, 2));

// ---------------------------------------------------------------------------
// Fechas: el próximo sábado a las 17:00 en Madrid, guardado como instante UTC.
// ---------------------------------------------------------------------------

/** Minutos que Madrid va por delante de UTC en ese instante (60 en invierno, 120 en verano). */
function desfaseMadrid(ms) {
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "Europe/Madrid",
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(new Date(ms))
      .map((p) => [p.type, p.value])
  );
  const comoUTC = Date.UTC(+partes.year, +partes.month - 1, +partes.day, +partes.hour, +partes.minute, +partes.second);
  return Math.round((comoUTC - ms) / 60000);
}

/** El instante en que en Madrid son las `hora`:00 del día `y-m-d`. */
function instanteMadrid(y, m, d, hora) {
  const comoUTC = Date.UTC(y, m - 1, d, hora, 0, 0);
  let ms = comoUTC - desfaseMadrid(comoUTC) * 60000;
  // Segunda vuelta por si el cambio de hora cae entre medias.
  ms = comoUTC - desfaseMadrid(ms) * 60000;
  return new Date(ms);
}

/** El próximo sábado (después de hoy, en Madrid) a las 17:00 de Madrid. */
function proximoSabado17() {
  const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date());
  const [y, m, d] = hoy.split("-").map(Number);
  const base = new Date(Date.UTC(y, m - 1, d, 12));
  const diaSemana = base.getUTCDay(); // 0 domingo … 6 sábado
  const faltan = ((6 - diaSemana + 7) % 7) || 7;
  const sabado = new Date(base.getTime() + faltan * 24 * 3600 * 1000);
  return instanteMadrid(sabado.getUTCFullYear(), sabado.getUTCMonth() + 1, sabado.getUTCDate(), 17);
}

const enMadrid = (iso) =>
  new Date(iso).toLocaleString("es-ES", {
    timeZone: "Europe/Madrid",
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });

// ---------------------------------------------------------------------------
// crear
// ---------------------------------------------------------------------------

const ARGUMENTOS = new Set(process.argv.slice(3));

async function crear() {
  if (!ARGUMENTOS.has("--desplegado")) {
    console.log(
      [
        "NO SE HA CREADO NADA.",
        "",
        "Antes de crear el ensayo, el código que esconde los equipos de prueba tiene que estar",
        "ya funcionando en producción. Si no, TODO EL CLUB vería el equipo ENSAYO y el",
        '"¿Puedes jugar?" del lunes les llegaría a todos.',
        "",
        "Comprueba, por este orden:",
        "  1. La migración 0055 está aplicada en el SQL Editor de Supabase.",
        "  2. La rama está subida (push) y unida a main.",
        '  3. En Vercel, el último despliegue de main dice "Ready".',
        "",
        "Cuando las tres cosas sean verdad, lánzalo así:",
        "  node scripts/ensayo-interclubs.mjs crear --desplegado",
      ].join("\n")
    );
    process.exitCode = 1;
    return;
  }
  console.log('Recuerda: solo si Vercel ya sirve el código nuevo (despliegue de main en "Ready").');
  if (existsSync(MANIFIESTO)) {
    throw new Error(`Ya hay un ensayo (${MANIFIESTO}). Usa "estado" para verlo o "quitar" para borrarlo.`);
  }

  // 1. Comprobaciones: nada se escribe hasta que todas pasan.
  const { error: sin0055 } = await db.from("teams").select("de_prueba").limit(1);
  if (sin0055) {
    throw new Error(`No se puede leer teams.de_prueba (${sin0055.message}). Aplica antes la migración 0055.`);
  }
  const { data: temporadas, error: eTemp } = await db
    .from("seasons")
    .select("id, nombre, activa, created_at")
    .order("created_at", { ascending: false })
    .limit(1);
  comprobar({ error: eTemp }, "temporadas");
  const temporada = (temporadas ?? [])[0];
  if (!temporada) throw new Error("No hay ninguna temporada: abre la de 2027 antes del ensayo.");

  const { data: yaEquipo, error: eEq } = await db
    .from("teams")
    .select("id")
    .eq("season_id", temporada.id)
    .eq("nombre", EQUIPO.nombre);
  comprobar({ error: eEq }, "equipo existente");
  if ((yaEquipo ?? []).length > 0) {
    throw new Error(`La temporada "${temporada.nombre}" ya tiene un equipo "${EQUIPO.nombre}". No se toca nada.`);
  }

  const numeros = Array.from({ length: FICHAS }, (_, i) => PRIMER_NUMERO + i);
  const { data: ocupados, error: eNum } = await db
    .from("force_order")
    .select("numero")
    .eq("season_id", temporada.id)
    .eq("bis_index", 0)
    .in("numero", numeros);
  comprobar({ error: eNum }, "números del orden");
  if ((ocupados ?? []).length > 0) {
    throw new Error(
      `En el orden de fuerza de "${temporada.nombre}" ya están ocupados los números ` +
        `${(ocupados ?? []).map((o) => o.numero).join(", ")}. No se toca nada.`
    );
  }

  const fecha = proximoSabado17().toISOString();
  const m = {
    creadoEn: new Date().toISOString(),
    temporada: { id: temporada.id, nombre: temporada.nombre, activa: temporada.activa },
    teamId: null,
    matchId: null,
    fechaJornada: fecha,
    fichas: [],
    ordenIds: [],
    cuentas: {},
  };
  // Se guarda tras CADA paso: si algo falla a medias, `quitar` sabe qué deshacer.
  guardar(m);

  // 2. El equipo.
  const { data: equipo, error: e1 } = await db
    .from("teams")
    .insert({ season_id: temporada.id, ...EQUIPO, de_prueba: true })
    .select("id")
    .single();
  comprobar({ error: e1 }, "equipo");
  m.teamId = equipo.id;
  guardar(m);

  // 3. Las fichas y su sitio en el orden de fuerza.
  for (let i = 1; i <= FICHAS; i++) {
    const { data: ficha, error: e2 } = await db
      .from("players")
      .insert({ nombre: `PRUEBA Ensayo ${i}`, de_prueba: true, activo: true })
      .select("id")
      .single();
    comprobar({ error: e2 }, `ficha ${i}`);
    m.fichas.push(ficha.id);
    guardar(m);

    const { data: fila, error: e3 } = await db
      .from("force_order")
      .insert({
        season_id: temporada.id,
        player_id: ficha.id,
        numero: PRIMER_NUMERO + i - 1,
        bis_index: 0,
        elo_oficial: ELO_ARRIBA - (i - 1) * ELO_PASO,
      })
      .select("id")
      .single();
    comprobar({ error: e3 }, `orden de fuerza ${i}`);
    m.ordenIds.push(fila.id);
    guardar(m);
  }

  // 4. La jornada.
  const { data: jornada, error: e4 } = await db
    .from("matches")
    .insert({
      team_id: m.teamId,
      ronda: RONDA,
      fecha_hora: fecha,
      rival: RIVAL,
      es_local: false,
      sede: null,
      estado: "pendiente",
    })
    .select("id")
    .single();
  comprobar({ error: e4 }, "jornada");
  m.matchId = jornada.id;
  guardar(m);

  // 5. Las cuentas, ya confirmadas y vinculadas como un socio aprobado.
  for (const c of CUENTAS) {
    const password = randomBytes(15).toString("base64url");
    const { data, error } = await db.auth.admin.createUser({ email: c.email, password, email_confirm: true });
    if (error) throw new Error(`cuenta ${c.clave}: ${error.message}`);
    const playerId = m.fichas[c.ficha - 1];
    m.cuentas[c.clave] = { userId: data.user.id, email: c.email, password, playerId };
    guardar(m);
    const { data: vinculada, error: e5 } = await db
      .from("profiles")
      .update({ player_id: playerId })
      .eq("id", data.user.id)
      .select("id");
    comprobar({ error: e5 }, `vincular ${c.clave}`);
    if (!vinculada || vinculada.length === 0) throw new Error(`vincular ${c.clave}: no existe su perfil`);
  }

  // 6. La capitanía.
  comprobar(
    await db.from("team_captains").insert({ team_id: m.teamId, player_id: m.cuentas.capitan.playerId }),
    "capitanía"
  );
  m.completo = true;
  guardar(m);

  console.log(`Ensayo creado en la temporada "${temporada.nombre}"${temporada.activa ? "" : " (no activa)"}.`);
  console.log(`Jornada: ${enMadrid(fecha)} (hora de Madrid), fuera, contra "${RIVAL}".`);
  console.log(`Contraseñas en ${MANIFIESTO} (gitignorado). Míralas con: node scripts/ensayo-interclubs.mjs estado`);
}

// ---------------------------------------------------------------------------
// estado
// ---------------------------------------------------------------------------

async function contar(tabla, columna, valores) {
  if (!valores.length) return 0;
  const { count, error } = await db.from(tabla).select("*", { count: "exact", head: true }).in(columna, valores);
  return error ? `? (${error.message})` : (count ?? 0);
}

async function estado() {
  const m = leerManifiesto();
  if (!m) {
    console.log("No hay ningún ensayo creado (no existe el manifiesto).");
    return;
  }
  const idsJornada = m.matchId ? [m.matchId] : [];
  const { data: equipo } = m.teamId
    ? await db.from("teams").select("id, nombre, de_prueba").eq("id", m.teamId).maybeSingle()
    : { data: null };
  const { data: jornada } = m.matchId
    ? await db.from("matches").select("id, fecha_hora, rival, es_local, sede, estado").eq("id", m.matchId).maybeSingle()
    : { data: null };
  const { data: convocatoria } = m.matchId
    ? await db.from("lineups").select("estado").eq("match_id", m.matchId).maybeSingle()
    : { data: null };

  console.log(`Temporada: ${m.temporada?.nombre ?? "?"}${m.completo ? "" : "  (OJO: el 'crear' no terminó)"}`);
  console.log(`Equipo:    ${equipo ? `${equipo.nombre} (de prueba: ${equipo.de_prueba ? "sí" : "NO"})` : "no existe"}`);
  console.log(
    `Jornada:   ${
      jornada
        ? `${enMadrid(jornada.fecha_hora)} · ${jornada.es_local ? "en casa" : "fuera"} · ${jornada.rival} · ` +
          `${jornada.estado} · sede: ${jornada.sede ?? "sin escribir"}`
        : "no existe"
    }`
  );
  console.log(`Fichas:    ${await contar("players", "id", m.fichas ?? [])} de ${(m.fichas ?? []).length}`);
  console.log(`Orden:     ${await contar("force_order", "id", m.ordenIds ?? [])} filas (números 901-910)`);
  console.log(`Convocatoria: ${convocatoria ? convocatoria.estado : "ninguna todavía"}`);
  console.log(`Disponibilidad marcada: ${await contar("availability", "match_id", idsJornada)}`);
  console.log(`Coches: ${await contar("cars", "match_id", idsJornada)} · plazas cogidas: ${await contar("car_seats", "match_id", idsJornada)}`);

  console.log("\nCuentas (cada una en un navegador o perfil distinto: las ventanas privadas comparten sesión):");
  for (const c of Object.values(m.cuentas ?? {})) {
    const { data: usuario } = await db.auth.admin.getUserById(c.userId);
    console.log(`  ${c.email}  contraseña: ${c.password}  ${usuario?.user ? "" : "(NO EXISTE)"}`);
  }
  const avisos = await contar("notifications", "profile_id", Object.values(m.cuentas ?? {}).map((c) => c.userId));
  console.log(`  Avisos en sus bandejas: ${avisos}`);

  for (const base of [URL_PRODUCCION, URL_LOCAL]) {
    console.log(`\nEnlaces (${base}):`);
    console.log(`  Entrar:          ${base}/login`);
    console.log(`  Disponibilidad:  ${base}/club/disponibilidad`);
    if (m.teamId) console.log(`  Equipo:          ${base}/club/equipos/${m.teamId}`);
    if (m.teamId && m.matchId) {
      console.log(`  Convocatoria:    ${base}/club/equipos/${m.teamId}/convocatoria/${m.matchId}`);
    }
    if (m.matchId) console.log(`  Jornada y coches: ${base}/club/jornadas/${m.matchId}`);
  }
}

// ---------------------------------------------------------------------------
// quitar
// ---------------------------------------------------------------------------

/**
 * Lo que apunta a las fichas de prueba FUERA del ensayo. Borrar una ficha arrastra en
 * cascada todo lo que la referencia (claves ajenas de las migraciones 0001, 0004, 0005,
 * 0010, 0014, 0015 y 0022), y ahí puede haber socios de verdad: una partida contra uno,
 * un reto, un torneo del club, un coche a un torneo de fuera con plazas cogidas.
 * Devuelve [descripción, cuántas] de lo que no está a cero.
 */
async function usosFueraDelEnsayo(m) {
  const fichas = m.fichas ?? [];
  if (!fichas.length) return [];
  const lista = fichas.join(",");
  const enDos = (a, b) => `${a}.in.(${lista}),${b}.in.(${lista})`;
  const contarTodo = { count: "exact", head: true };
  const cuenta = async (que, consulta) => {
    const { count, error } = await consulta;
    if (error) throw new Error(`contar ${que}: ${error.message}`);
    return [que, count ?? 0];
  };
  const filas = async (que, consulta, esDelEnsayo) => {
    const { data, error } = await consulta;
    if (error) throw new Error(`contar ${que}: ${error.message}`);
    return [que, (data ?? []).filter((f) => !esDelEnsayo(f)).length];
  };

  const { data: convocatoria, error: eConv } = m.matchId
    ? await db.from("lineups").select("id").eq("match_id", m.matchId)
    : { data: [], error: null };
  if (eConv) throw new Error(`leer la convocatoria: ${eConv.message}`);
  const convocatoriaEnsayo = new Set((convocatoria ?? []).map((l) => l.id));
  const ordenEnsayo = new Set(m.ordenIds ?? []);

  const usos = await Promise.all([
    cuenta("partidas guardadas (como jugador)", db.from("games").select("id", contarTodo).in("player_id", fichas)),
    cuenta("partidas guardadas (como rival)", db.from("games").select("id", contarTodo).in("rival_id", fichas)),
    cuenta("partidas en vivo", db.from("live_games").select("id", contarTodo).or(enDos("blancas_id", "negras_id"))),
    cuenta("retos", db.from("challenges").select("id", contarTodo).or(enDos("reta_id", "retado_id"))),
    cuenta(
      "emparejamientos de torneos del club",
      db.from("club_pairings").select("id", contarTodo).or(enDos("blancas_id", "negras_id"))
    ),
    cuenta(
      "inscripciones en torneos del club",
      db.from("club_tournament_players").select("player_id", contarTodo).in("player_id", fichas)
    ),
    cuenta("descansos en torneos del club", db.from("club_rounds").select("id", contarTodo).in("descansa_id", fichas)),
    cuenta(
      "asistencia a torneos de fuera",
      db.from("tournament_attendance").select("player_id", contarTodo).in("player_id", fichas)
    ),
    filas(
      "coches de otros eventos",
      db.from("cars").select("id, match_id").in("conductor_id", fichas),
      (f) => f.match_id === m.matchId
    ),
    filas(
      "plazas en coches de otros eventos",
      db.from("car_seats").select("car_id, match_id").in("player_id", fichas),
      (f) => f.match_id === m.matchId
    ),
    filas(
      "tableros en otras convocatorias",
      db.from("lineup_boards").select("id, lineup_id").in("player_id", fichas),
      (f) => convocatoriaEnsayo.has(f.lineup_id)
    ),
    filas(
      "capitanías de otros equipos",
      db.from("team_captains").select("team_id").in("player_id", fichas),
      (f) => f.team_id === m.teamId
    ),
    filas(
      "filas en otros órdenes de fuerza",
      db.from("force_order").select("id").in("player_id", fichas),
      (f) => ordenEnsayo.has(f.id)
    ),
    cuenta("solicitudes de vinculación", db.from("link_requests").select("id", contarTodo).in("player_id", fichas)),
  ]);
  return usos.filter(([, n]) => n > 0);
}

async function quitar() {
  const m = leerManifiesto();
  if (!m) {
    console.log("No hay manifiesto: no hay nada que quitar (o ya se quitó).");
    return;
  }
  const fichas = m.fichas ?? [];
  const cuentas = Object.values(m.cuentas ?? {});
  const usuarios = cuentas.map((c) => c.userId).filter(Boolean);
  const jornadas = m.matchId ? [m.matchId] : [];
  const fallos = [];

  // ANTES DE BORRAR NADA: si las fichas se usaron fuera del ensayo, se para.
  const usos = await usosFueraDelEnsayo(m);
  if (usos.length) {
    console.log("Las fichas de prueba se han usado FUERA del ensayo:");
    for (const [que, n] of usos) console.log(`  - ${que}: ${n}`);
    if (!ARGUMENTOS.has("--forzar")) {
      console.log(
        [
          "",
          "NO SE HA BORRADO NADA. Borrar las fichas se llevaría todo eso por delante (en",
          "cascada), y ahí puede haber socios de verdad. Mira de qué se trata y, si estás",
          "seguro de que se puede borrar, lánzalo así:",
          "  node scripts/ensayo-interclubs.mjs quitar --forzar",
          `El manifiesto (${MANIFIESTO}) se queda.`,
        ].join("\n")
      );
      process.exitCode = 1;
      return;
    }
    console.log("Con --forzar: se borra igual.\n");
  }

  /** Un paso de borrado. Que no haya filas no es un fallo: ya estaban borradas. */
  const paso = async (que, promesa) => {
    try {
      const { error } = await promesa;
      if (error) fallos.push(`${que}: ${error.message}`);
      else console.log(`  ok  ${que}`);
    } catch (e) {
      fallos.push(`${que}: ${e.message}`);
    }
  };

  // Lo que se hizo con la jornada y con las fichas durante el ensayo, de lo de abajo
  // arriba (las claves ajenas ya borran en cascada; esto lo hace explícito y en orden).
  // Coches y plazas: SOLO los de la jornada de ensayo (los de otros eventos, ver arriba).
  if (jornadas.length) await paso("plazas de coche de la jornada", db.from("car_seats").delete().in("match_id", jornadas));
  if (jornadas.length) await paso("coches de la jornada", db.from("cars").delete().in("match_id", jornadas));
  if (jornadas.length) await paso("disponibilidad de la jornada", db.from("availability").delete().in("match_id", jornadas));
  if (fichas.length) await paso("disponibilidad de las fichas", db.from("availability").delete().in("player_id", fichas));

  if (jornadas.length) {
    const { data: convocatorias, error } = await db.from("lineups").select("id").in("match_id", jornadas);
    if (error) fallos.push(`leer la convocatoria: ${error.message}`);
    const idsConvocatoria = (convocatorias ?? []).map((l) => l.id);
    if (idsConvocatoria.length) {
      // Clave de servicio: el blindaje de la 0055 deja tocar una convocatoria publicada.
      await paso("tableros de la convocatoria", db.from("lineup_boards").delete().in("lineup_id", idsConvocatoria));
      await paso("convocatoria", db.from("lineups").delete().in("id", idsConvocatoria));
    }
    await paso("acta de la jornada", db.from("match_boards").delete().in("match_id", jornadas));
  }

  if (usuarios.length) {
    await paso("avisos de las cuentas", db.from("notifications").delete().in("profile_id", usuarios));
    await paso("suscripciones push de las cuentas", db.from("push_subscriptions").delete().in("user_id", usuarios));
  }
  if (jornadas.length) await paso("jornada", db.from("matches").delete().in("id", jornadas));
  if (m.teamId) {
    await paso("capitanía", db.from("team_captains").delete().eq("team_id", m.teamId));
    await paso("clasificación del equipo", db.from("standings").delete().eq("team_id", m.teamId));
  }
  if ((m.ordenIds ?? []).length) await paso("orden de fuerza", db.from("force_order").delete().in("id", m.ordenIds));
  // Solo si sigue siendo de prueba: un id equivocado en el manifiesto no puede borrar un
  // equipo de verdad.
  if (m.teamId) await paso("equipo", db.from("teams").delete().eq("id", m.teamId).eq("de_prueba", true));

  if (usuarios.length) {
    await paso("vínculo de las cuentas con sus fichas", db.from("profiles").update({ player_id: null }).in("id", usuarios));
    await paso("rangos de las cuentas", db.from("member_roles").delete().in("profile_id", usuarios));
  }
  for (const c of cuentas) {
    if (!c.userId) continue;
    const { error } = await db.auth.admin.deleteUser(c.userId);
    if (error && !/not.?found/i.test(error.message)) fallos.push(`cuenta ${c.email}: ${error.message}`);
    else console.log(`  ok  cuenta ${c.email}`);
  }
  // Ídem: solo fichas de prueba.
  if (fichas.length) await paso("fichas", db.from("players").delete().in("id", fichas).eq("de_prueba", true));

  if (fallos.length) {
    console.log("\nNO SE HA QUITADO TODO. Lo que falló:");
    for (const f of fallos) console.log(`  - ${f}`);
    console.log(`El manifiesto (${MANIFIESTO}) se queda: vuelve a lanzar "quitar" cuando esté arreglado.`);
    process.exitCode = 1;
    return;
  }
  rmSync(MANIFIESTO, { force: true });
  console.log("\nEnsayo quitado entero. Manifiesto borrado.");
}

const orden = process.argv[2];
const acciones = { crear, estado, quitar };
if (!acciones[orden]) {
  console.log("Uso: node scripts/ensayo-interclubs.mjs crear --desplegado | estado | quitar [--forzar]");
  process.exit(1);
}
try {
  await acciones[orden]();
} catch (e) {
  console.error(`\nERROR: ${e.message}`);
  if (orden === "crear" && existsSync(MANIFIESTO)) {
    console.error('Lo que se llegó a crear está apuntado en el manifiesto: lanza "quitar" para deshacerlo.');
  }
  process.exit(1);
}
