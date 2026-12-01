/**
 * Cuenta de prueba para revisar "Borrar mi cuenta" de punta a punta.
 *
 *   node scripts/prueba-borrar-cuenta.mjs crear      (cuenta + ficha + foto + push falsa)
 *   node scripts/prueba-borrar-cuenta.mjs comprobar  (qué queda después de borrarla)
 *   node scripts/prueba-borrar-cuenta.mjs quitar     (borra lo que quede)
 *
 * QUÉ CREA (todo marcado como prueba, y nada más):
 * - una cuenta `prueba-borrar@prueba-club.test` con contraseña generada aquí y guardada en
 *   `scripts/.prueba-borrar-cuenta.json` (gitignorado), nunca en el repo;
 * - una ficha "PRUEBA Borrar Cuenta" con `de_prueba = true` y `activo = false`, para que no
 *   salga en ninguna lista, con aperturas, mote y foto (`fotos/<id>.jpg`) puestos;
 * - una suscripción push con una dirección inventada de FCM (nunca se le manda nada: el
 *   borrado tiene que llevársela en cascada).
 *
 * `comprobar` dice si el borrado hizo lo que promete: cuenta y perfil fuera, suscripción
 * fuera, ficha presente con foto/aperturas/mote vacíos y el fichero de la foto borrado.
 * `quitar` borra la ficha y, si la cuenta sigue, también la cuenta.
 *
 * OJO: la base es la de PRODUCCIÓN. Es para un rato de revisión, no para dejarla.
 */
import { readFileSync, writeFileSync, rmSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const MANIFIESTO = "scripts/.prueba-borrar-cuenta.json";
const EMAIL = "prueba-borrar@prueba-club.test";
const env = readFileSync(".env.local", "utf8").replace(/^﻿/, "");
const leer = (k) => (env.match(new RegExp("^" + k + "=(.*)$", "m")) || [])[1]?.trim();
const db = createClient(leer("NEXT_PUBLIC_SUPABASE_URL"), leer("SUPABASE_SERVICE_ROLE_KEY"));

const comprobarError = ({ error }, que) => {
  if (error) throw new Error(`${que}: ${error.message}`);
};
const leerManifiesto = () => {
  try {
    return JSON.parse(readFileSync(MANIFIESTO, "utf8"));
  } catch {
    return null;
  }
};

/** Un JPEG de 1×1 píxel: lo justo para que exista el fichero. */
const JPEG = Buffer.from(
  "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=",
  "base64"
);

async function crear() {
  if (leerManifiesto()) throw new Error("Ya hay una cuenta de prueba: quítala antes.");
  const password = randomBytes(15).toString("base64url");
  const { data, error } = await db.auth.admin.createUser({ email: EMAIL, password, email_confirm: true });
  if (error) throw new Error(`cuenta: ${error.message}`);
  const userId = data.user.id;
  const m = { userId, email: EMAIL, password };
  writeFileSync(MANIFIESTO, JSON.stringify(m, null, 2));

  const { data: ficha, error: e2 } = await db
    .from("players")
    .insert({ nombre: "PRUEBA Borrar Cuenta", de_prueba: true, activo: false, aperturas: "Siciliana", apodo: "Pruebín" })
    .select("id")
    .single();
  if (e2) throw new Error(`ficha: ${e2.message}`);
  m.playerId = ficha.id;
  writeFileSync(MANIFIESTO, JSON.stringify(m, null, 2));

  comprobarError(await db.from("profiles").update({ player_id: ficha.id }).eq("id", userId), "vincular");
  const ruta = `${ficha.id}.jpg`;
  comprobarError(await db.storage.from("fotos").upload(ruta, JPEG, { contentType: "image/jpeg", upsert: true }), "foto");
  comprobarError(await db.from("players").update({ foto_url: ruta }).eq("id", ficha.id), "foto_url");
  comprobarError(
    await db.from("push_subscriptions").insert({
      user_id: userId,
      endpoint: `https://fcm.googleapis.com/fcm/send/prueba-borrar-${randomBytes(6).toString("hex")}`,
      p256dh: "prueba",
      auth: "prueba",
    }),
    "push"
  );
  console.log(`Creada: ${EMAIL}. Contraseña en ${MANIFIESTO} (gitignorado).`);
}

async function comprobar() {
  const m = leerManifiesto();
  if (!m) throw new Error("No hay manifiesto: primero crear.");
  const { data: usuario } = await db.auth.admin.getUserById(m.userId);
  const { count: perfiles } = await db.from("profiles").select("id", { count: "exact", head: true }).eq("id", m.userId);
  const { count: subs } = await db.from("push_subscriptions").select("id", { count: "exact", head: true }).eq("user_id", m.userId);
  const { data: ficha } = await db.from("players").select("id, nombre, foto_url, aperturas, apodo, apodo_solicitado").eq("id", m.playerId).maybeSingle();
  const { data: ficheros } = await db.storage.from("fotos").list("", { search: m.playerId });
  const resultado = {
    cuentaBorrada: !usuario?.user,
    perfilBorrado: perfiles === 0,
    pushBorrada: subs === 0,
    fichaSigue: Boolean(ficha),
    fichaLimpia: Boolean(ficha) && !ficha.foto_url && !ficha.aperturas && !ficha.apodo && !ficha.apodo_solicitado,
    fotoBorrada: (ficheros ?? []).length === 0,
  };
  console.log(resultado);
  console.log(Object.values(resultado).every(Boolean) ? "TODO BIEN" : "ALGO NO CUADRA");
}

async function quitar() {
  const m = leerManifiesto() ?? {};
  if (m.userId) {
    const { error } = await db.auth.admin.deleteUser(m.userId);
    if (error && !/not.?found/i.test(error.message)) console.log("  cuenta:", error.message);
  }
  if (m.playerId) {
    await db.storage.from("fotos").remove([`${m.playerId}.jpg`]);
    comprobarError(await db.from("players").delete().eq("id", m.playerId).eq("de_prueba", true), "ficha");
  }
  rmSync(MANIFIESTO, { force: true });
  console.log("Quitado.");
}

const orden = process.argv[2];
const acciones = { crear, comprobar, quitar };
if (!acciones[orden]) {
  console.log("Uso: node scripts/prueba-borrar-cuenta.mjs crear | comprobar | quitar");
  process.exit(1);
}
await acciones[orden]();
