/**
 * Monta un torneo de prueba EN INSCRIPCIÓN con cuatro invitados apuntados, para ver que la
 * clasificación sale desde el primer inscrito (todos a 0) y hace de lista de quién juega.
 *
 *   node scripts/prueba-clasificacion-inscripcion.mjs poner
 *   node scripts/prueba-clasificacion-inscripcion.mjs quitar
 *
 * NO AVISA A NADIE: escribe directamente en la base con la clave de servicio, sin pasar
 * por `avisar()`. Crear un torneo, apuntarse, inscribir y generar una ronda SIN HORA
 * tampoco avisan desde la app. Lo único que avisaría mientras pruebas:
 *   · "Jugar aquí" (le pide la partida al rival);
 *   · "Gané / Tablas / Perdí" de un jugador (le pide al rival que confirme);
 *   · poner hora a una ronda (se avisa una hora antes).
 * Los resultados apúntalos con los botones de la junta (1-0, ½, 0-1): esos no avisan.
 *
 * INVITADOS Y NO SOCIOS: los cuatro jugadores son fichas de invitado (`invitado = true`),
 * que no salen en socios, orden de fuerza ni Interclubs. Así ningún socio de verdad
 * aparece en un torneo que no ha jugado. Llevan PRUEBA en el nombre, como el torneo.
 *
 * LO VE TODO EL CLUB mientras exista: sale en Jugar → Torneos. Quítalo al acabar.
 */
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const NOMBRE = "PRUEBA — Clasificación desde la inscripción";
/** ELOs distintos a propósito: así el orden por nombre y el orden inicial no coinciden. */
const INVITADOS = [
  { nombre: "PRUEBA Ana", elo: 1200 },
  { nombre: "PRUEBA Bruno", elo: 1800 },
  { nombre: "PRUEBA Carla", elo: 1500 },
  { nombre: "PRUEBA Dani", elo: 1650 },
];

const env = readFileSync(".env.local", "utf8").replace(/^﻿/, "");
const leer = (k) => (env.match(new RegExp("^" + k + "=(.*)$", "m")) || [])[1]?.trim();
const db = createClient(leer("NEXT_PUBLIC_SUPABASE_URL"), leer("SUPABASE_SERVICE_ROLE_KEY"));

const comprobar = ({ error }) => {
  if (error) throw new Error(error.message);
};

async function poner() {
  const { data: ya } = await db.from("club_tournaments").select("id").eq("nombre", NOMBRE);
  if ((ya ?? []).length > 0) {
    throw new Error("Ya está montado. Si quieres empezar de cero, lanza antes `quitar`.");
  }

  const { data: torneo, error } = await db
    .from("club_tournaments")
    .insert({
      nombre: NOMBRE,
      sistema: "suizo",
      organizado_en: "app",
      estado: "inscripcion",
      rondas_totales: 3,
      notas: "PRUEBA: para comprobar la clasificación con el torneo en inscripción. Se borra al acabar.",
      base_min: 10,
      incremento_s: 5,
    })
    .select("id")
    .single();
  if (error || !torneo) throw new Error(`No se ha podido crear el torneo: ${error?.message}`);

  const fichas = [];
  for (const inv of INVITADOS) {
    const { data: existente } = await db
      .from("players")
      .select("id")
      .eq("nombre", inv.nombre)
      .eq("invitado", true)
      .maybeSingle();
    if (existente) {
      comprobar(await db.from("players").update({ activo: true, elo_otro: inv.elo }).eq("id", existente.id));
      fichas.push(existente.id);
    } else {
      const { data: creada, error: e } = await db
        .from("players")
        .insert({ nombre: inv.nombre, elo_otro: inv.elo, invitado: true })
        .select("id")
        .single();
      if (e || !creada) throw new Error(`No se ha podido crear ${inv.nombre}: ${e?.message}`);
      fichas.push(creada.id);
    }
  }

  comprobar(
    await db
      .from("club_tournament_players")
      .insert(fichas.map((id) => ({ tournament_id: torneo.id, player_id: id, elo_inicial: 1000 })))
  );

  console.log(`Torneo "${NOMBRE}" creado, en inscripción, con ${fichas.length} invitados.`);
  console.log(`Está en: /club/jugar/torneos/${torneo.id}`);
  console.log("\nPara quitarlo: node scripts/prueba-clasificacion-inscripcion.mjs quitar");
}

async function quitar() {
  const { data: torneos } = await db.from("club_tournaments").select("id").eq("nombre", NOMBRE);
  const ids = (torneos ?? []).map((t) => t.id);

  if (ids.length > 0) {
    // Lo que cuelga de sus mesas y no se va con el torneo: partidas en vivo y peticiones.
    const { data: rondas } = await db.from("club_rounds").select("id").in("tournament_id", ids);
    const idsRonda = (rondas ?? []).map((r) => r.id);
    if (idsRonda.length > 0) {
      const { data: cruces } = await db.from("club_pairings").select("id").in("round_id", idsRonda);
      const idsCruce = (cruces ?? []).map((c) => c.id);
      if (idsCruce.length > 0) {
        comprobar(await db.from("challenges").delete().in("club_pairing_id", idsCruce));
        comprobar(await db.from("live_games").delete().in("club_pairing_id", idsCruce));
      }
    }
    // Rondas, mesas e inscritos se van con el torneo (`on delete cascade`).
    comprobar(await db.from("club_tournaments").delete().in("id", ids));
  }

  // Los invitados de la prueba, solo si ya no juegan ningún otro torneo.
  let quitados = 0;
  const { data: invitados } = await db
    .from("players")
    .select("id")
    .eq("invitado", true)
    .in("nombre", INVITADOS.map((i) => i.nombre));
  for (const inv of invitados ?? []) {
    const { count } = await db
      .from("club_tournament_players")
      .select("player_id", { count: "exact", head: true })
      .eq("player_id", inv.id);
    if (count === 0) {
      comprobar(await db.from("players").delete().eq("id", inv.id));
      quitados++;
    }
  }

  console.log(`Quitados ${ids.length} torneo(s) de prueba y ${quitados} invitado(s) de prueba.`);
}

const orden = process.argv[2];
if (orden === "poner") await poner();
else if (orden === "quitar") await quitar();
else {
  console.error("Uso: node scripts/prueba-clasificacion-inscripcion.mjs poner | quitar");
  process.exit(1);
}
