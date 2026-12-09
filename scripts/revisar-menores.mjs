// Revisa si alguna cuenta de ANTES de la casilla de edad (2026-12-01) es de un menor de
// 14, leyendo el año de nacimiento de su ficha FIDE pública.
//
// SOLO LEE: no escribe nada en la base ni guarda el año en ningún sitio. Lo enseña en la
// consola y se olvida (por qué, en `src/lib/privacidad/menores.ts`). Tampoco saca
// correos: con el nombre de la ficha basta para que la junta sepa a quién llamar.
//
// HAY QUE EJECUTARLO DESDE CASA, como el ELO FIDE: fide.com bloquea las IPs de centro de
// datos.
//
// Claves: las mismas que el resto de scripts, del entorno o de `.env.local`.
//
// Uso:
//   node --experimental-strip-types --import ./scripts/cargar-ts.mjs scripts/revisar-menores.mjs

import { readFileSync } from "node:fs";
import {
  CASILLA_DE_EDAD_DESDE,
  EDAD_MINIMA,
  anoDeNacimientoFide,
  anteriorALaCasilla,
  edadSegunAno,
} from "@/lib/privacidad/menores";

function delEntornoOdelFichero(...nombres) {
  for (const n of nombres) if (process.env[n]) return process.env[n];
  try {
    const texto = readFileSync(".env.local", "utf8");
    for (const linea of texto.split(/\r?\n/)) {
      const i = linea.indexOf("=");
      if (i < 0 || linea.trimStart().startsWith("#")) continue;
      const clave = linea.slice(0, i).trim();
      if (nombres.includes(clave)) return linea.slice(i + 1).trim();
    }
  } catch {
    // Sin `.env.local`: se avisa abajo.
  }
  return undefined;
}

const SUPABASE_URL = delEntornoOdelFichero("SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL");
const SERVICE_KEY = delEntornoOdelFichero("SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEY");
if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error("Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY (ni en el entorno ni en .env.local)");
  process.exit(1);
}
const HEADERS = { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` };

async function leer(ruta) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${ruta}`, { headers: HEADERS });
  if (!r.ok) {
    console.error(`Error leyendo ${ruta.split("?")[0]}: HTTP ${r.status}`);
    process.exit(1);
  }
  return r.json();
}

// Todas las cuentas; el corte por fecha se hace aquí con la misma función que tiene tests.
const cuentas = (await leer("profiles?select=created_at,player_id")).filter((c) =>
  anteriorALaCasilla(c.created_at)
);
const idsFichas = [...new Set(cuentas.map((c) => c.player_id).filter(Boolean))];
const fichas = idsFichas.length
  ? await leer(`players?select=id,nombre,fide_id,de_prueba&id=in.(${idsFichas.join(",")})`)
  : [];
const fichaPorId = new Map(fichas.map((f) => [f.id, f]));

const sinFicha = cuentas.filter((c) => !c.player_id).length;
const revisar = idsFichas.map((id) => fichaPorId.get(id)).filter((f) => f && !f.de_prueba);

/** Igual que el script del ELO: una página sin "FIDE Profile" es una respuesta rota. */
async function pedirPerfil(fideId) {
  for (let intento = 1; intento <= 2; intento++) {
    const r = await fetch(`https://ratings.fide.com/profile/${fideId}`, {
      headers: { "user-agent": "FomentoGandiaClubApp/1.0" },
    });
    if (r.ok) {
      const html = await r.text();
      if (/FIDE Profile/i.test(html)) return html;
    }
    if (intento === 1) await new Promise((ok) => setTimeout(ok, 5000));
  }
  return null;
}

const hoy = new Date();
const grupos = { menor: [], dudoso: [], mayor: [], sin_dato: [], sin_fide: [], sin_respuesta: [] };

console.log(`Cuentas creadas antes de la casilla (${CASILLA_DE_EDAD_DESDE.slice(0, 10)}): ${cuentas.length}`);
console.log(`Leyendo ${revisar.filter((f) => f.fide_id).length} fichas FIDE…\n`);

for (const f of revisar) {
  if (!f.fide_id) {
    grupos.sin_fide.push(f.nombre);
    continue;
  }
  const html = await pedirPerfil(f.fide_id);
  if (!html) {
    grupos.sin_respuesta.push(f.nombre);
  } else {
    const ano = anoDeNacimientoFide(html);
    const edad = edadSegunAno(ano, hoy);
    grupos[edad].push(ano ? `${f.nombre} (año ${ano})` : f.nombre);
  }
  // Sin prisa: son unas decenas de peticiones y no hay por qué apretar a la FIDE.
  await new Promise((ok) => setTimeout(ok, 500));
}

function lista(titulo, nombres, explicacion) {
  console.log(`${titulo}: ${nombres.length}`);
  if (explicacion && nombres.length) console.log(`  (${explicacion})`);
  for (const n of [...nombres].sort((a, b) => a.localeCompare(b, "es"))) console.log(`  - ${n}`);
  console.log("");
}

lista(`MENORES DE ${EDAD_MINIMA} SEGURO`, grupos.menor, "pedir el permiso a la familia");
lista(
  "DUDOSOS",
  grupos.dudoso,
  `cumplen ${EDAD_MINIMA} este año: si aún no los han cumplido, permiso de la familia`
);
lista("SIN ID FIDE", grupos.sin_fide, "mirar a mano");
lista("LA FICHA FIDE NO DICE EL AÑO", grupos.sin_dato, "mirar a mano");
lista("LA FIDE NO CONTESTÓ", grupos.sin_respuesta, "volver a lanzar el script más tarde");
console.log(`Con ${EDAD_MINIMA} años o más seguro: ${grupos.mayor.length} (no se listan)`);
if (sinFicha) console.log(`Cuentas sin ficha de socio: ${sinFicha} (no se puede saber; mirar a mano)`);
console.log("\nNo se ha guardado nada.");
