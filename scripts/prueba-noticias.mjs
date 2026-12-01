/**
 * Cuentas y datos de prueba para revisar las NOTICIAS de punta a punta.
 *
 *   node scripts/prueba-noticias.mjs crear
 *   node scripts/prueba-noticias.mjs propuesta     (mete una propuesta del socio de prueba)
 *   node scripts/prueba-noticias.mjs quitar
 *
 * QUÉ CREA (todo con la marca PRUEBA, y nada más):
 * - dos cuentas con email `@prueba-club.test`: una de JUNTA y una de SOCIO;
 * - dos fichas `de_prueba = true` ("PRUEBA Noticias Junta" / "PRUEBA Noticias Socio"),
 *   que la app ya esconde de rankings y presencia;
 * - el rol `junta` para la primera.
 * Las contraseñas se generan aquí y se guardan en `scripts/.prueba-noticias.json`
 * (gitignorado), nunca en el repo.
 *
 * POR QUÉ LA PROPUESTA VA POR SCRIPT Y NO POR EL FORMULARIO: proponer desde la app avisa
 * a toda la junta, y en la junta hay personas reales. Metida directamente no avisa a
 * nadie. El formulario se prueba igual: el segundo intento del día choca con el tope
 * ANTES de avisar.
 *
 * `quitar` borra SOLO lo que apunta el manifiesto y las noticias cuyo título empieza por
 * "[PRUEBA]" (con sus fotos del bucket). Las fichas, perfiles y avisos de las cuentas de
 * prueba se van con ellas.
 *
 * OJO: la base es la de PRODUCCIÓN. Una noticia de prueba publicada se ve en la web real
 * mientras exista. Es para un rato de revisión, no para dejarla.
 */
import { readFileSync, writeFileSync, rmSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const MANIFIESTO = "scripts/.prueba-noticias.json";
const env = readFileSync(".env.local", "utf8").replace(/^﻿/, "");
const leer = (k) => (env.match(new RegExp("^" + k + "=(.*)$", "m")) || [])[1]?.trim();
const db = createClient(leer("NEXT_PUBLIC_SUPABASE_URL"), leer("SUPABASE_SERVICE_ROLE_KEY"));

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

const CUENTAS = [
  { clave: "junta", email: "prueba-noticias-junta@prueba-club.test", ficha: "PRUEBA Noticias Junta" },
  { clave: "socio", email: "prueba-noticias-socio@prueba-club.test", ficha: "PRUEBA Noticias Socio" },
];

async function crear() {
  if (leerManifiesto()) throw new Error("Ya hay cuentas de prueba: quítalas antes.");
  const hecho = {};
  for (const c of CUENTAS) {
    const password = randomBytes(15).toString("base64url");
    const { data, error } = await db.auth.admin.createUser({
      email: c.email,
      password,
      email_confirm: true,
    });
    if (error) throw new Error(`cuenta ${c.clave}: ${error.message}`);
    const { data: ficha, error: e2 } = await db
      .from("players")
      .insert({ nombre: c.ficha, de_prueba: true, activo: true })
      .select("id")
      .single();
    if (e2) throw new Error(`ficha ${c.clave}: ${e2.message}`);
    comprobar(await db.from("profiles").update({ player_id: ficha.id }).eq("id", data.user.id), "vincular");
    if (c.clave === "junta") {
      comprobar(await db.from("member_roles").insert({ profile_id: data.user.id, rol: "junta" }), "rol");
    }
    hecho[c.clave] = { userId: data.user.id, playerId: ficha.id, email: c.email, password };
    // Se guarda en cada vuelta: si la segunda falla, `quitar` sabe deshacer la primera.
    writeFileSync(MANIFIESTO, JSON.stringify(hecho, null, 2));
  }
  console.log("Creadas:", Object.values(hecho).map((h) => h.email).join(", "));
  console.log(`Contraseñas en ${MANIFIESTO} (gitignorado).`);
}

async function propuesta() {
  const m = leerManifiesto();
  if (!m?.socio) throw new Error("Primero: crear.");
  const { data, error } = await db
    .from("noticias")
    .insert({
      origen: "propuesta",
      redactado_por: "persona",
      propuesta_por: m.socio.userId,
      titulo: "[PRUEBA] Simultáneas en el local",
      entradilla: "Texto de prueba para revisar la sección de noticias. Se borra en unos minutos.",
      cuerpo:
        "Primer párrafo de prueba.\n\nSegundo párrafo, con un <script>alert(1)</script> que debe verse como texto.",
    })
    .select("id")
    .single();
  if (error) throw new Error(`propuesta: ${error.message}`);
  console.log("Propuesta creada:", data.id);
}

async function quitar() {
  const m = leerManifiesto() ?? {};
  const usuarios = Object.values(m).map((h) => h.userId);
  const fichas = Object.values(m).map((h) => h.playerId);

  // Noticias de prueba: por título y por autor, con sus fotos.
  const { data: noticias, error } = await db
    .from("noticias")
    .select("id, imagen_ruta, titulo, propuesta_por")
    .like("titulo", "[PRUEBA]%");
  if (error) throw new Error(error.message);
  const fotos = (noticias ?? []).map((n) => n.imagen_ruta).filter(Boolean);
  if (fotos.length) comprobar(await db.storage.from("noticias").remove(fotos), "fotos");
  if (noticias?.length) {
    comprobar(await db.from("noticias").delete().in("id", noticias.map((n) => n.id)), "noticias");
  }
  console.log(`Noticias [PRUEBA] borradas: ${noticias?.length ?? 0} (fotos: ${fotos.length})`);

  for (const id of usuarios) {
    const { error: e } = await db.auth.admin.deleteUser(id);
    if (e) console.log("  no se pudo borrar la cuenta", id, e.message);
  }
  if (fichas.length) comprobar(await db.from("players").delete().in("id", fichas).eq("de_prueba", true), "fichas");
  rmSync(MANIFIESTO, { force: true });
  console.log(`Cuentas borradas: ${usuarios.length}. Fichas: ${fichas.length}.`);
}

const orden = process.argv[2];
const acciones = { crear, propuesta, quitar };
if (!acciones[orden]) {
  console.log("Uso: node scripts/prueba-noticias.mjs crear | propuesta | quitar");
  process.exit(1);
}
await acciones[orden]();
