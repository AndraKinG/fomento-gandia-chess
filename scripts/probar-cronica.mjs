/**
 * Mira qué crónica saldría de una jornada de Interclubs, SIN escribir nada en la base
 * (`soloMirar: true`: lee, redacta e imprime).
 *
 *   node --experimental-strip-types --import ./scripts/cargar-ts.mjs scripts/probar-cronica.mjs 2026-03-16
 *
 * El argumento es la fecha del LUNES en que correría el cron: se miran los 7 días
 * anteriores. Sin argumento, hoy. Sin `GEMINI_API_KEY` en `.env.local` la redacción cae
 * a la plantilla, que es lo esperado.
 */
import { readFileSync } from "node:fs";

// `.env.local` lleva BOM y comillas opcionales: se lee a mano y va a `process.env`
// ANTES de importar nada que cree el cliente de Supabase.
for (const linea of readFileSync(".env.local", "utf8").replace(/^﻿/, "").split(/\r?\n/)) {
  if (!linea.includes("=") || linea.startsWith("#")) continue;
  const i = linea.indexOf("=");
  const valor = linea.slice(i + 1).trim().replace(/^(["'])(.*)\1$/, "$2");
  process.env[linea.slice(0, i).trim()] ??= valor;
}

const { prepararCronicaInterclubs, datosInterclubs } = await import("../src/lib/noticias/interclubs.ts");

const arg = process.argv[2];
// Mediodía de Madrid aprox. (11:00 UTC) del lunes indicado.
const ahora = arg ? new Date(`${arg}T11:00:00Z`) : new Date();
if (Number.isNaN(ahora.getTime())) {
  console.error("Fecha no válida; usa AAAA-MM-DD.");
  process.exit(1);
}

console.log(`Ahora simulado: ${ahora.toISOString()}\n`);
console.log("=== DATOS ===");
console.log(JSON.stringify(await datosInterclubs(ahora), null, 2));
console.log("\n=== REDACCIÓN (solo mirar) ===");
const salida = await prepararCronicaInterclubs({ ahora, soloMirar: true });
for (const s of salida) {
  console.log(`\n--- ${s.fecha}: ${s.resultado}`);
  if (s.redaccion) {
    console.log(`TÍTULO: ${s.redaccion.titulo}\nENTRADILLA: ${s.redaccion.entradilla}\n\n${s.redaccion.cuerpo}`);
  }
}
