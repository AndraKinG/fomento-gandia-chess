import { writeFileSync } from "node:fs";
import { pair, type CompletedRound, type Player } from "@echecs/swiss";
import { describe, expect, it } from "vitest";
import type { RondaJugada } from "../clasificacion";
import { emparejarHolandes } from "./index";
import { inscritosDe, simularTorneo, type PasoSimulacion } from "./simular";

/**
 * Diferencial contra `@echecs/swiss` 5.0.0 (TS, MIT; dice portar bbpPairings,
 * el motor de referencia de la FIDE). Solo de prueba: producción no lo importa.
 * Fuera de `npm test` porque tarda; se lanza a mano:
 *
 *   $env:DIFERENCIAL=1; npx vitest run src/lib/club/holandes/diferencial.test.ts
 *
 * (con `$env:DIFERENCIAL_INFORME="ruta.json"` deja además el detalle de cada
 * discrepancia en ese fichero).
 *
 * Cómo se le pasa el torneo, leído en su código (dist/*.js.map):
 *  - El TPN es la POSICIÓN en la lista de jugadores (`tpn: index + 1`); el
 *    holandés no mira el rating. Se le pasan en orden de TPN y, además,
 *    `rating = 10000 − tpn` por si algún día ordenase por rating.
 *  - Color inicial: blancas. Su 5.2.5 es "TPN impar → blancas" fijo, sin
 *    sorteo; por eso aquí `colorInicial: "blancas"`.
 *  - Descanso: `byes: [{ kind: "pairing", player }]`, que vale 1 punto y gasta
 *    el derecho a otro (C2), no cuenta como color y sí como flotación hacia
 *    abajo. Por eso aquí `puntosBye: 1`. (La API de la v5 ya no es la del
 *    README, `Game[][]` con `black: ''`: son rondas `{ games, byes }`.)
 *  - `expectedRounds` = rondas del torneo: con eso sabe cuál es la última
 *    (topscorers, Art. 1.8).
 *
 * Cada ronda la empareja NUESTRO motor y el torneo sigue con NUESTRAS parejas,
 * así que las dos ven siempre la misma historia. Se comparan, ronda a ronda,
 * el conjunto de parejas (quién con quién, y quién descansa) y, en las parejas
 * que coinciden, los colores.
 *
 * Resultado del 2026-12-04 (1000 torneos, 8734 rondas): parejas iguales en el
 * 96,1 % de las rondas y colores iguales en el 99,6 % de las parejas comunes.
 * Lo que queda, explicado en holandes.test.ts ("discrepancias con
 * @echecs/swiss"):
 *  - Parejas: ellos cuentan en C14/C16 también a los MDP que vuelven a bajar
 *    (el C.14 de 2017); el texto de 2026 (2.4.9 y 2.4.11) dice "resident
 *    downfloaters". Con su lectura, 336 de las 337 rondas distintas salen
 *    como las suyas (comprobado sobre la misma historia). La que queda (N=16,
 *    semilla 5093, ronda 7): ellos pesan C20 en la ronda entera; el
 *    reglamento decide cada grupo con sus parejas (Art. 3, C8 solo hasta C7).
 *  - Colores: todas las parejas distintas tienen a alguien con un descanso;
 *    ellos comparan las historias ronda a ronda y C.04.2 3.4 (citado en 5.2.3)
 *    manda alinearlas por el final.
 * Antes de este diferencial, el motor aplicaba C5 solo en el último grupo y
 * coincidía en el 94,3 %; ver `puntosDelDescanso` en legalidad.ts.
 */

/** Se puede bajar para una prueba rápida: `$env:DIFERENCIAL_SEMILLAS=200`. */
const SEMILLAS = Number(process.env.DIFERENCIAL_SEMILLAS ?? 1000);

type Discrepancia = {
  tipo: "parejas" | "colores";
  n: number;
  semilla: number;
  ronda: number;
  nuestras: string[];
  suyas: string[];
  historia: RondaJugada[];
};

const clave = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

function aSuHistoria(jugadas: RondaJugada[]): CompletedRound[] {
  return jugadas.map((r) => ({
    games: r.emparejamientos.map((p) => ({
      white: p.blancas,
      black: p.negras,
      result: p.resultado === "1" ? ("white" as const) : p.resultado === "0" ? ("black" as const) : ("draw" as const),
    })),
    byes: r.descansa ? [{ kind: "pairing" as const, player: r.descansa }] : [],
  }));
}

describe.skipIf(!process.env.DIFERENCIAL)("holandés contra @echecs/swiss", () => {
  it(`${SEMILLAS} torneos simulados, ronda a ronda`, () => {
    let rondas = 0;
    let rondasIguales = 0;
    let paresComunes = 0;
    let coloresIguales = 0;
    const fallos: string[] = [];
    const discrepancias: Discrepancia[] = [];

    for (let i = 0; i < SEMILLAS; i++) {
      const n = 4 + (i % 27);
      const semilla = 5000 + i;
      const totales = Math.ceil(n / 2);
      const jugadores: Player[] = inscritosDe(n).map((j) => ({
        id: j.ficha,
        rating: 10000 - j.tpn,
        points: 0,
        rank: j.tpn,
      }));

      const comparar = ({ jugadas, entrada, salida }: PasoSimulacion) => {
        if (!salida.ok) return;
        const suya = pair(jugadores, aSuHistoria(jugadas), { expectedRounds: totales });
        rondas++;
        const nuestras = salida.pares.map((p) => clave(p.blancas, p.negras));
        if (salida.descansa) nuestras.push(`descansa ${salida.descansa}`);
        const suyas = suya.games.map((p) => clave(p.white, p.black));
        for (const b of suya.byes) suyas.push(`descansa ${b.player}`);
        const conjunto = new Set(suyas);
        const iguales = nuestras.length === suyas.length && nuestras.every((x) => conjunto.has(x));
        if (iguales) rondasIguales++;
        else {
          discrepancias.push({
            tipo: "parejas",
            n,
            semilla,
            ronda: entrada.ronda,
            nuestras: [...nuestras].sort(),
            suyas: [...suyas].sort(),
            historia: jugadas,
          });
        }

        // Colores: solo en las parejas que están en las dos.
        const suColor = new Map(suya.games.map((p) => [clave(p.white, p.black), p.white]));
        const distintos: string[] = [];
        for (const p of salida.pares) {
          const blancasSuyas = suColor.get(clave(p.blancas, p.negras));
          if (blancasSuyas === undefined) continue;
          paresComunes++;
          if (blancasSuyas === p.blancas) coloresIguales++;
          else distintos.push(`${p.blancas}-${p.negras}`);
        }
        if (distintos.length) {
          discrepancias.push({
            tipo: "colores",
            n,
            semilla,
            ronda: entrada.ronda,
            nuestras: distintos,
            suyas: distintos.map((d) => d.split("-").reverse().join("-")),
            historia: jugadas,
          });
        }
      };

      const r = simularTorneo(
        { jugadores: n, rondas: totales, semilla, puntosBye: 1, colorInicial: "blancas" },
        emparejarHolandes,
        comparar
      );
      fallos.push(...r.fallos);
    }

    const pct = (a: number, b: number) => `${((100 * a) / b).toFixed(2)} %`;
    const resumen =
      `[diferencial] ${SEMILLAS} torneos, ${rondas} rondas. ` +
      `Parejas iguales: ${rondasIguales}/${rondas} (${pct(rondasIguales, rondas)}). ` +
      `Colores iguales en parejas comunes: ${coloresIguales}/${paresComunes} (${pct(coloresIguales, paresComunes)}). ` +
      `Discrepancias: ${discrepancias.filter((d) => d.tipo === "parejas").length} de parejas, ` +
      `${discrepancias.filter((d) => d.tipo === "colores").length} de colores.`;
    console.info(resumen);
    if (process.env.DIFERENCIAL_INFORME) {
      writeFileSync(process.env.DIFERENCIAL_INFORME, JSON.stringify({ resumen, discrepancias }, null, 1));
    }
    // Lo que sí tiene que cumplirse siempre: nuestras propiedades (las mismas
    // que propiedades.test.ts) en estos 1000 torneos. Las discrepancias se
    // explican una a una en el informe de la tarea y en holandes.test.ts.
    expect(fallos).toEqual([]);
  }, 600_000);
});
