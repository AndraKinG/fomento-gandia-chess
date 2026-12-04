# Suizo oficial — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Los torneos del club organizados en la app se emparejan con el sistema holandés FIDE (C.04.3 de 2026). Nunca hay revancha y se desempata con C.07 de 2026.

**Architecture:**
- Motor puro nuevo en `src/lib/club/holandes/`, que sustituye a `emparejarSuizo`.
- Desempates reescritos en `src/lib/club/clasificacion.ts`.
- Orden inicial (TPN) y sorteo de color guardados con la migración 0058.
- Las acciones de `jugar/torneos/actions.ts` deciden las rondas, el orden y la guarda anti-revancha.
- La pantalla solo pinta.

**Tech Stack:** Next 16 (server actions), Supabase, TypeScript, vitest 4.

**Spec:** `docs/superpowers/specs/2026-12-04-suizo-oficial-design.md`. Léelo entero antes de cada tarea: este plan argumenta desde él.

**Reglamento:** el motor se escribe con el texto FIDE delante, no de memoria:
- C.04.3 (2026): https://handbook.fide.com/chapter/C0403202602
- C.04.1: https://handbook.fide.com/chapter/C0401202507
- C.04.2: https://handbook.fide.com/chapter/GeneralHandlingRulesForSwissTournaments202602
- C.07 (2026): https://handbook.fide.com/chapter/TieBreakRegulations032026

Resumen de la investigación en
`C:\Users\j.ribes\AppData\Roaming\Claude\side-session-notes\local_6433d117-c906-4a26-be2a-00f209252def\suizo-fide-investigacion.md`.
No copies el texto FIDE en el repo (es público): en los comentarios, el número de artículo y una paráfrasis.

## Global Constraints

- Idioma: código y comentarios en español, con el estilo del repo (comentarios que explican el PORQUÉ, con fecha si es una decisión).
- **Nunca hay revancha**, por ningún camino, en suizo ni en liguilla.
- El motor es **puro y determinista**: sin `Math.random`, sin base de datos y sin fecha. El único azar es el sorteo de color, que se hace en la acción y se guarda.
- `PUNTOS_POR_DESCANSO = 0.5` se queda. El motor recibe `puntosBye` como parámetro: 0.5 en producción y 1 en la prueba diferencial.
- Tope de rondas del suizo: `ceil(N/2)` (0 si N < 2).
- Desempates del suizo: BH-C1 → BH → DE → SB → WON → TPN.
- Desempates de la liguilla: DE → SB → WON → TPN.
- Migración nueva: **0058**. La 0057 es de la otra sesión: no la toques.
- No toques `anotarResultado`, `cambiarEstadoTorneo` ni las acciones de propuesta de resultado (son de la sesión "resultados por los jugadores").
- **Ningún script que toque la base va en `src/**/*.test.ts`** (regla 5 de CLAUDE.md).
- **Prioridad lógica sobre pulido:** lo visual menor va al ledger `.superpowers/sdd/progress.md`, no a un fix-loop.
- Nada de `git push`. Commits locales con el pie `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Verificación de cada tarea: `npx vitest run <fichero>`. Al final: `npx tsc --noEmit`, `npm run lint`, `npm test` y `npm run build`.

## Review Focus

1. **Torneos de 2 y 3 jugadores** (tope 1 y 2 rondas): el motor empareja sin colgarse y el de 3 da el bye a quien toca. La prueba va en la Task 6.
2. **Un suizo ya en curso con `rondas_totales` por encima del tope** que llega a una ronda sin emparejamiento legal: la acción devuelve el error del spec, no inserta nada y no lanza excepción. La prueba va en la Task 6 (motor `ok:false`) y la comprobación en la Task 10.
3. **Una liguilla en curso cuyo calendario por TPN no coincide con lo jugado:** se completa sin repetir con `siguienteRondaLiguilla`. La prueba va en la Task 8.
4. **Clasificación a mitad de torneo con partidas sin resultado:**
   - Las partidas sin resultado no cuentan ni para los puntos ni para el DE.
   - El tope del rival ficticio usa `rondasTotales`, o las rondas jugadas si es null.
   - La prueba va en la Task 9.
5. **Inscritos sin ningún ELO:** van al final del orden inicial, por nombre oficial, y el TPN sigue siendo único. La prueba va en la Task 1.

---

### Task 1: Migración 0058 y orden inicial

**Files:**
- Create: `supabase/migrations/0058_suizo_oficial.sql`
- Create: `src/lib/club/siembra.ts`, `src/lib/club/siembra.test.ts`
- Create: `src/app/club/(vinculado)/jugar/torneos/siembra-bd.ts`. Va en fichero aparte de `datos.ts` para no pisar a la otra sesión.
- Modify: `src/app/club/(vinculado)/jugar/torneos/datos.ts`. Solo el `select` y el mapeo de `club_tournaments` y `club_tournament_players`.

**Interfaces:**
- Produces:
  - `ordenInicial(jugadores: { ficha: string; nombreOficial: string; elo: number | null }[]): { ficha: string; tpn: number; eloSiembra: number | null }[]`
  - `leerFuerzaParaSiembra(supabase, fichas: string[]): Promise<{ ficha: string; nombreOficial: string; elo: number | null }[]>`
  - En `TorneoInterno`:
    - `colorInicial: "blancas" | "negras" | null`
    - `inscritos[i].tpn: number | null`
    - `inscritos[i].eloSiembra: number | null`

- [ ] **Step 1: Escribe `0058_suizo_oficial.sql`** siguiendo la skill `aplicar-migracion-sql`.
  - `club_tournament_players`:
    - `tpn int` (nullable) con `check (tpn is null or tpn > 0)`.
    - `elo_siembra int` (nullable).
    - `unique (tournament_id, tpn)`. Postgres deja varios null.
  - `club_tournaments`:
    - `color_inicial text` (nullable) con `check (color_inicial is null or color_inicial in ('blancas','negras'))`.
  - Las policies que ya existen ("interno gestiona junta", `for all`) cubren las columnas nuevas: no se crean policies.
  - Termina con un `select` de verificación al estilo de la 0056: columnas, tipos, el unique y los dos checks, cada uno con "(esperado …)".
  - Escribe al lado, en un comentario, cómo revertirla.
  - **No se aplica en esta tarea:** se le pide al propietario al final (Task 12).

- [ ] **Step 2: Pruebas de `ordenInicial`** en `siembra.test.ts`:
  - `ordena por ELO de mayor a menor y da TPN 1..N`
  - `a igual ELO, por nombre oficial con localeCompare("es")`: dos con 1800, "Bea" antes que "Carlos".
  - `sin ELO van al final, ordenados por nombre, y eloSiembra es null`
  - `no depende del orden de llegada`: la misma entrada barajada da el mismo resultado.
  - Review Focus 5: `todos sin ELO: TPN únicos y consecutivos`.

- [ ] **Step 3: Implementa `ordenInicial`** en `siembra.ts`. En el comentario, explica por qué el nombre oficial y no el mote: el mote cambia y el TPN tiene que ser estable. Explica también por qué no hay título FIDE: no lo tenemos (C.04.2 art. 2.2).

- [ ] **Step 4: Implementa `leerFuerzaParaSiembra`** en `siembra-bd.ts`.
  - Lee de `players`: `id, nombre, elo_fide, elo_otro`.
  - Lee de `force_order`: `player_id, elo_oficial, seasons(activa, nombre)`, filtrado por esas fichas. Se queda con la fila de la temporada activa y, si no la hay, con la de la temporada de `nombre` mayor.
  - `elo = eloParaOrdenar({ eloFide, eloOtro, eloOficial, ... })`, de `src/lib/elo/ranking-oficial.ts`.
  - Es solo lectura y no lleva prueba unitaria: es la capa de base, como `datos.ts`.

- [ ] **Step 5: En `datos.ts`**, añade:
  - `color_inicial` al select del torneo.
  - `tpn, elo_siembra` al de inscritos.
  - Los campos de **Interfaces** al tipo y al mapeo.
  - No cambies nada más del fichero.

- [ ] **Step 6:** `npx vitest run src/lib/club/siembra.test.ts` en verde y `npx tsc --noEmit` sin errores.

- [ ] **Step 7: Commit** con el mensaje "Suizo oficial: migración 0058 (sin aplicar) y orden inicial por fuerza real".

### Task 2: Estado del jugador y colores (Art. 1.4, 1.7 y 5)

**Files:**
- Create: `src/lib/club/holandes/tipos.ts`, `estado.ts`, `colores.ts` y sus `*.test.ts`

**Interfaces:**
- Produces (en `tipos.ts`):
```ts
export type Color = "blancas" | "negras";
export type Flotante = "abajo" | "arriba" | null;
export type JugadorHolandes = {
  ficha: string;
  tpn: number;
  puntos: number;
  rivales: string[];      // C1
  colores: Color[];       // solo partidas JUGADAS, en orden (C.04.2 3.4)
  haTenidoBye: boolean;   // C2
  flotantes: Flotante[];  // índice = ronda − 1, una entrada por ronda anterior
};
export type Par = { blancas: string; negras: string };
export type ViolacionColor = { ficha: string; color: Color; motivo: "tercera_seguida" | "diferencia_mayor_que_dos" };
export type EntradaHolandes = {
  jugadores: JugadorHolandes[];
  ronda: number;            // la que se empareja, desde 1
  rondasTotales: number;
  colorInicial: Color;      // sorteo de 5.1
  puntosBye: number;
};
export type SalidaHolandes =
  | { ok: true; pares: Par[]; descansa: string | null; violacionesColor: ViolacionColor[] }
  | { ok: false };
```
- Produces (en `estado.ts`): `derivarEstado(rondas: RondaJugada[], inscritos: { ficha: string; tpn: number }[], puntosBye: number): JugadorHolandes[]`. `RondaJugada` viene de `clasificacion.ts`.
- Produces (en `colores.ts`):
  - `preferencia(j: JugadorHolandes): { color: Color | null; fuerza: "absoluta" | "fuerte" | "suave" | null }`
  - `asignarColores(a: JugadorHolandes, b: JugadorHolandes, colorInicial: Color): Par`. Implementa 5.2.1 a 5.2.5. "Mejor clasificado" = más puntos y, a igualdad, menor TPN (Art. 1.2).

- [ ] **Step 1: Pruebas de `derivarEstado`:**
  - Puntos con el bye a `puntosBye`.
  - Los rivales solo cuentan partidas con resultado.
  - El bye no añade color.
  - Flotantes: quien juega con menos puntos que su rival al empezar la ronda es "arriba" y el otro "abajo".
  - El bye es "abajo".
  - Con los mismos puntos, null.
  - Los puntos de "al empezar la ronda" se calculan con las rondas anteriores.

- [ ] **Step 2: Pruebas de `preferencia`** con los casos de 1.7:
  - `[]` → `{null, null}`.
  - `[B,B]` → negras absoluta.
  - `[N,N]` → blancas absoluta.
  - `[B,N,B]` → diferencia +1, fuerte por negras.
  - `[B,N]` → diferencia 0, suave por blancas (alterna desde la última, que fue negras).
  - Diferencia −2 → blancas absoluta.

- [ ] **Step 3: Pruebas de `asignarColores`**, una por regla:
  - 5.2.1: preferencias compatibles.
  - 5.2.2: gana la más fuerte. Si las dos son absolutas, gana la diferencia de color más ancha.
  - 5.2.3: alternar desde la última ronda en que llevaron colores distintos.
  - 5.2.4: gana la del mejor clasificado.
  - 5.2.5: ronda 1, `colorInicial = "blancas"`. TPN 1 frente a TPN 4: el 1 (impar) lleva blancas. TPN 2 frente a TPN 5: el 2 (par) lleva negras.

- [ ] **Step 4: Implementa los tres ficheros.**

- [ ] **Step 5:** `npx vitest run src/lib/club/holandes` en verde.

- [ ] **Step 6: Commit** con el mensaje "Holandés: estado del jugador y colores (C.04.3 1.4, 1.7, 5)".

### Task 3: Legalidad y completitud (C1–C4)

**Files:**
- Create: `src/lib/club/holandes/legalidad.ts`, `legalidad.test.ts`

**Interfaces:**
- Consumes: los tipos y `preferencia` de la Task 2.
- Produces:
  - `esTopscorer(j: JugadorHolandes, e: EntradaHolandes): boolean`. Es true solo si `e.ronda === e.rondasTotales` y `j.puntos > e.rondasTotales / 2` (Art. 1.8).
  - `puedenJugar(a: JugadorHolandes, b: JugadorHolandes, e: EntradaHolandes, relajarC3: boolean): boolean`. Comprueba C1 y, si `!relajarC3`, también C3.
  - `puedeDescansar(j: JugadorHolandes): boolean`, que es `!j.haTenidoBye` (C2).
  - `hayEmparejamientoCompleto(jugadores: JugadorHolandes[], e: EntradaHolandes, relajarC3: boolean): boolean`. Es C4: un emparejamiento máximo que cubre a todos, con como mucho uno sin pareja y ese uno con `puedeDescansar`.
  - `emparejamientoMaximo(n: number, aristas: [number, number][]): number[]`. Devuelve la pareja de cada vértice, o −1. Es Edmonds (blossom) de cardinalidad máxima.

- [ ] **Step 1: Pruebas:**
  - `emparejamientoMaximo`:
    - Un triángulo da 1 par.
    - Un ciclo de 5 con una cuerda da 2 pares.
    - El grafo de Petersen da 5 pares: es el caso que rompe los emparejamientos codiciosos.
    - Un grafo vacío da todo −1.
  - `puedenJugar`:
    - Falla si ya jugaron.
    - Con C3, dos jugadores con preferencia absoluta por blancas que no son topscorers no pueden jugar. En la última ronda, si son topscorers, sí. Con `relajarC3`, sí.
  - `hayEmparejamientoCompleto`:
    - 5 jugadores donde los dos que no han descansado ya han jugado contra los tres restantes → false. Es el caso de ChessPairings del 2026-08-26, descrito en `docs/decisiones.md`.
    - Mismo grupo con uno de ellos sin el bye gastado → true.

- [ ] **Step 2: Implementa.** Para C4 con número impar se añade un vértice "bye" unido a quien `puedeDescansar`. Con número par no hay bye. Tiene que haber emparejamiento perfecto.

- [ ] **Step 3:** `npx vitest run src/lib/club/holandes/legalidad.test.ts` en verde.

- [ ] **Step 4: Commit** con el mensaje "Holandés: criterios absolutos y completitud con emparejamiento máximo".

### Task 4: Generadores de candidatos (Art. 4.2–4.4)

**Files:**
- Create: `src/lib/club/holandes/candidatos.ts`, `candidatos.test.ts`

**Interfaces:**
- Produces (trabajan sobre BSN, números de 1 en adelante dentro del grupo; son generadores perezosos):
  - `transposiciones(s2: number[], n1: number): Generator<number[]>`. Todas las ordenaciones de S2 en el orden lexicográfico de sus primeros `n1` BSN (4.2). La primera es la identidad.
  - `intercambios(s1: number[], s2: number[]): Generator<{ s1: number[]; s2: number[] }>`. Intercambios de residentes en el orden de 4.3 (a)–(d), con S1 y S2 reordenados por BSN tras cada uno.
  - `conjuntosMdp(mdps: number[], m1: number): Generator<number[]>`. Los conjuntos de M1 MDP emparejables en el orden de 4.4, por el BSN diferente más pequeño. La validez frente a C7 la decide quien llama: esto solo ordena.

- [ ] **Step 1: Pruebas con los ejemplos del propio 4.2:**
  - Grupo homogéneo de 11: S1 = 5 y S2 = 6. `transposiciones` da 720 y las tres primeras son las del reglamento (las copias del texto FIDE como números).
  - Heterogéneo con 2 MDP: S1 = 2 y S2 = 9. Da 72.
  - `intercambios`:
    - Con S1 = [1..4] y S2 = [5..8], el primero intercambia un solo BSN, el 4↔5 (diferencia de sumas mínima, 4.3 b).
    - La secuencia de intercambios simples va antes que la de dobles.
    - Copia como prueba la tabla de orden de intercambios que trae el reglamento, si la trae.

- [ ] **Step 2: Implementa.** Las transposiciones con permutaciones en orden lexicográfico sobre S2 ordenado, quedándote solo con la primera de cada prefijo de longitud `n1` distinto (las colas no cambian el emparejamiento S1↔S2). Los intercambios, enumerando por tamaño 1, 2, … y ordenando cada tamaño por las claves de 4.3.

- [ ] **Step 3:** `npx vitest run src/lib/club/holandes/candidatos.test.ts` en verde.

- [ ] **Step 4: Commit** con el mensaje "Holandés: transposiciones, intercambios y conjuntos de MDP".

### Task 5: Proceso de un grupo de puntuación (Art. 2.3, 2.4, 3)

**Files:**
- Create: `src/lib/club/holandes/grupo.ts`, `grupo.test.ts`

**Interfaces:**
- Consumes: las Tasks 2, 3 y 4.
- Produces:
```ts
export type ContextoGrupo = {
  entrada: EntradaHolandes;
  residentes: JugadorHolandes[];   // los del grupo de puntuación
  mdps: JugadorHolandes[];         // bajados del grupo anterior
  resto: JugadorHolandes[];        // todos los de grupos inferiores (para C4 y C8)
  esUltimo: boolean;               // el último grupo: puede salir el bye
  relajarC3: boolean;
};
export type ResultadoGrupo = { pares: [JugadorHolandes, JugadorHolandes][]; bajan: JugadorHolandes[] };
export function emparejarGrupo(ctx: ContextoGrupo): ResultadoGrupo | null; // null = ningún candidato cumple C1–C4
export function vectorCalidad(candidato: ResultadoGrupo, ctx: ContextoGrupo): number[]; // [C5, C6 … C21], y con relajarC3, el nº de violaciones de C3 DELANTE de todo
```

**Cómo se elige (decisión del plan, equivalente al reglamento):**
- Se generan los candidatos en el orden exacto de 3.6/3.7: conjuntos de MDP → transposiciones → intercambios, y el resto con sus propios S1R/S2R.
- Se descartan los que no cumplen C1–C3, o C4 sobre `bajan ∪ resto`.
- Se calcula `vectorCalidad` y se queda **el menor en orden lexicográfico**. A igualdad, **el primero generado**.
- Es lo mismo que "aceptar el primer perfecto" (3.4) y "el mejor si no hay perfecto" (3.8): el perfecto es el mínimo posible y, entre iguales, gana el más temprano.
- **Poda permitida:** parar en cuanto un candidato alcanza la cota mínima teórica de cada criterio (por ejemplo, C6 = tamaño − 2·MaxPairs y el resto a 0). No cambia el resultado.
- C8 se evalúa intentando el grupo siguiente con `bajan` como MDP. Mira solo C1–C7, como dice su texto.
- C9 vale siempre 0 hoy: sin incomparecencias, quien puede recibir el bye no tiene partidas no jugadas. Déjalo calculado igualmente.
- Topscorers: solo en la última ronda (C10 y C11).

- [ ] **Step 1: Pruebas** (casos escritos a mano, citando el artículo en el nombre):
  - `homogéneo de 4 sin historia: 1-3 y 2-4` (3.3).
  - `homogéneo de 4 donde 1 ya jugó contra 3: transposición a 1-4, 2-3` (C1 + 4.2).
  - `prefiere el candidato que respeta colores (C12) aunque sea una transposición posterior`.
  - `heterogéneo: el MDP juega contra el primer residente de S2 compatible` (3.7).
  - `impar en el último grupo: baja el de menos puntos y mayor BSN que no ha descansado` (C5 + C2).
  - `C4: no elige un candidato que deja a los de abajo sin emparejamiento posible` (montado para que el candidato "natural" deje a dos del grupo inferior que ya jugaron entre sí).
  - `relajarC3: el vector pone primero el número de violaciones de C3`.

- [ ] **Step 2: Implementa `emparejarGrupo` y `vectorCalidad`**, criterio a criterio con el texto de C.04.3 2.3–2.4 delante. Cada criterio en una función con su número (`c12NoRecibenPreferencia`, etc.) para que se revise contra el reglamento uno a uno.

- [ ] **Step 3:** `npx vitest run src/lib/club/holandes/grupo.test.ts` en verde.

- [ ] **Step 4: Commit** con el mensaje "Holandés: proceso de grupo y criterios de calidad C5–C21".

### Task 6: La ronda entera (`emparejarHolandes`)

**Files:**
- Create: `src/lib/club/holandes/index.ts`, `holandes.test.ts`

**Interfaces:**
- Consumes: las Tasks 2 a 5.
- Produces:
  - `emparejarHolandes(e: EntradaHolandes): SalidaHolandes`
  - `ordenDeMesas(pares: Par[], jugadores: JugadorHolandes[]): Par[]`. Es C.04.2 3.6: los puntos del mejor clasificado (de más a menos), la suma de puntos (de más a menos) y el TPN del mejor clasificado (de menos a más).

**Algoritmo:**
1. Ordena (1.2) y agrupa por puntos.
2. Recorre los grupos de arriba abajo con `emparejarGrupo`. Los `bajan` de un grupo son los MDP del siguiente.
3. En el último grupo, como mucho uno sin pareja: es el bye (1.9.1).
4. Colores con `asignarColores`.
5. Si en algún grupo sale `null` en modo estricto, se repite la ronda entera con `relajarC3 = true`.
6. Si aun así sale `null`, `{ ok: false }`.
7. `violacionesColor` lista, tras asignar colores, a quien acaba con tres iguales seguidos o con una diferencia mayor que 2. Solo puede pasar con C3 relajado o siendo topscorer.

- [ ] **Step 1: Pruebas:**
  - Review Focus 1: 2 jugadores, ronda 1. Y 3 jugadores, 2 rondas: en la ronda 2 descansa uno que no descansó.
  - `ronda 1 de 8: 1-5, 6-2, 3-7, 8-4 con colorInicial blancas`. Los colores salen de 5.2.5 y las mesas de 3.6.
  - `nunca empareja dos que ya jugaron`.
  - `devuelve ok:false en el caso imposible de ChessPairings (5 jugadores, ronda 4)`. Es el Review Focus 2.
  - `caso C3 construido a mano: solo cabe romper un color → ok:true con una violación con el nombre de la ficha`.
  - `es determinista: dos llamadas con la misma entrada, mismo resultado`.

- [ ] **Step 2: Implementa.**

- [ ] **Step 3:** `npx vitest run src/lib/club/holandes` en verde.

- [ ] **Step 4: Commit** con el mensaje "Holandés: ronda completa, bye, C3 relajado y orden de mesas".

### Task 7: Propiedades, casos FIDE y prueba diferencial

**Files:**
- Create: `src/lib/club/holandes/propiedades.test.ts` y `src/lib/club/holandes/diferencial.test.ts`
- Create: `src/lib/club/holandes/simular.ts`, para simular torneos con un generador pseudoaleatorio con semilla. Es solo de prueba y no lo importa producción.
- Modify: `package.json`. Añade `@echecs/swiss` en `devDependencies` con **versión exacta**: la última publicada, sin `^`.

**Interfaces:**
- Produces: `simularTorneo(opciones: { jugadores: number; rondas: number; semilla: number; puntosBye: number }, emparejar: (e: EntradaHolandes) => SalidaHolandes): { rondas: RondaJugada[]; fallos: string[] }`

- [ ] **Step 1: `propiedades.test.ts`** (dentro de `npm test`, así que < 10 s):
  - 300 torneos con semillas fijas, de 4 a 30 jugadores, con `rondas = ceil(N/2)` y resultados al azar.
  - Se comprueba en todos:
    - Sin revancha.
    - Nadie con dos byes.
    - Todos emparejados salvo como mucho uno.
    - Nunca `ok:false`: es la prueba del tope del spec.
    - Las violaciones de color solo aparecen si se relajó C3 o son de topscorers.
    - Determinismo.

- [ ] **Step 2: Casos FIDE.** Busca en el reglamento y en https://spp.fide.com (ejemplos del sistema holandés, "FIDE Dutch extras") algún torneo pequeño con las parejas publicadas y conviértelo en prueba con su fuente en un comentario. Si no hay ninguno utilizable, deja escrito por qué en el fichero y no inventes resultados "oficiales".

- [ ] **Step 3: `diferencial.test.ts`**, con `describe.skipIf(!process.env.DIFERENCIAL)`:
  - Mismos torneos simulados (1000 semillas). La API de `@echecs/swiss` es `pair(players: {id, rating}[], games: Game[][])` y el bye va como `black: ''`. Pásale `rating = 10000 − tpn` para que su orden coincida con nuestro TPN.
  - Usa `puntosBye: 1` y el `colorInicial` que use su motor (míralo en su código). Compara las parejas de cada ronda.
  - Cada discrepancia que se explique con el reglamento se deja como prueba fija en `holandes.test.ts`, citando el artículo. Si el que falla es el nuestro, se arregla.
  - Se lanza a mano con:
```powershell
$env:DIFERENCIAL=1; npx vitest run src/lib/club/holandes/diferencial.test.ts
```
  - El informe (cuántas coinciden y las discrepancias explicadas) va al ledger.

- [ ] **Step 4:** `npm test` en verde y el diferencial lanzado y anotado.

- [ ] **Step 5: Commit** con el mensaje "Holandés: propiedades sobre torneos simulados y diferencial contra @echecs/swiss".

### Task 8: Liguilla sin repetir, tope del suizo y guarda anti-revancha

**Files:**
- Modify: `src/lib/club/emparejar.ts`, `src/lib/club/emparejar.test.ts`

**Interfaces:**
- Consumes: `RondaJugada` (de `clasificacion.ts`).
- Produces (en `emparejar.ts`):
  - `rondasMaximasSuizo(jugadores: number): number`, que es `ceil(n/2)` (0 si n < 2). Sustituye a `rondasSinRepetir`. En el comentario va la prueba de Dirac del spec.
  - `avisoDeSuizo(jugadores: number, rondas: number): string | null`. Texto exacto cuando `rondas > tope`: `Con ${N} jugadores caben ${tope} rondas sin repetir rival y el torneo tiene ${rondas}. Baja a ${tope} rondas o cámbialo a liguilla: ${rondasLiguilla} rondas, todos contra todos.`, siendo `rondasLiguilla = N par ? N−1 : N`.
  - `siguienteRondaLiguilla(fichas: string[], rondas: RondaJugada[]): Ronda | null`. Es la siguiente ronda de pares todavía no jugados, con bye si son impares a quien no ha descansado, de forma que las rondas que faltan se puedan completar. Usa vuelta atrás. Los colores, con `colorearEnfrentamiento`.
  - `rondaLiguillaPorCalendario(fichasPorTpn: string[], rondas: RondaJugada[]): Ronda | null`. Es `calendarioLiguilla(fichasPorTpn)[rondas.length]` solo si las rondas `1..rondas.length` del calendario coinciden (como conjuntos de pares sin color, y el descanso) con las jugadas. Si no, null.
  - `repiteEnfrentamiento(rondas: RondaJugada[], nuevos: Emparejamiento[]): Emparejamiento | null`.
  - Se **borran**:
    - `emparejarSuizo`, `rondasSinRepetir`, `EstadoJugador.haDescansado/elo` si se quedan sin uso, y `rondasRecomendadas` si se queda sin uso.
    - Sus pruebas.
    - `estadoParaEmparejar` de `clasificacion.ts`, que pasa a ser `derivarEstado`.
  - `colorearEnfrentamiento` y `balanceColor` se quedan: los usa la liguilla.

- [ ] **Step 1: Pruebas:**
  - `rondasMaximasSuizo`: 1→0, 2→1, 3→2, 5→3, 6→3, 8→4, 16→8.
  - `avisoDeSuizo(6,5)` da el texto exacto de arriba, y `avisoDeSuizo(6,3)` da null.
  - `rondaLiguillaPorCalendario`: con lo jugado igual al calendario devuelve la ronda siguiente, y con un orden distinto devuelve null.
  - Review Focus 3: `siguienteRondaLiguilla`, con 6 jugadores y dos rondas jugadas que no salen del círculo, completa las 5 sin repetir. Se recorre ronda a ronda hasta el final sobre 50 estados de partida aleatorios con semilla, de 4 a 10 jugadores, pares e impares.
  - `repiteEnfrentamiento` detecta el par en cualquier color y devuelve null si no hay revancha.

- [ ] **Step 2: Implementa y borra lo que sobra.** Arregla los imports que se rompan con `npx tsc --noEmit`, salvo `actions.ts` y `GestionTorneo.tsx`, que son de las Tasks 10 y 11. Si `tsc` falla solo por ellos, se anota y se sigue.

- [ ] **Step 3:** `npx vitest run src/lib/club/emparejar.test.ts` en verde.

- [ ] **Step 4: Commit** con el mensaje "Liguilla: calendario estable por TPN, completar sin repetir y guarda anti-revancha; tope del suizo ceil(N/2)".

### Task 9: Desempates FIDE C.07 de 2026

**Files:**
- Modify: `src/lib/club/clasificacion.ts`, `src/lib/club/clasificacion.test.ts`
- Modify: `src/lib/noticias/torneo.ts`. Pasa las opciones nuevas y cambia `buchholz` por lo que use.

**Interfaces:**
- Produces:
```ts
export type OpcionesClasificacion = { sistema: "suizo" | "liguilla"; rondasTotales: number | null };
export type FilaClasificacion = {
  ficha: string; puntos: number; jugadas: number; victorias: number; tablas: number;
  derrotas: number; descansos: number;
  bhC1: number; bh: number; sb: number;   // en liguilla bhC1 y bh no se pintan
  tpn: number | null; eloInicial: number;
};
export const DESEMPATES: Record<"suizo" | "liguilla", string>;
export function clasificar(
  rondas: RondaJugada[],
  inscritos: { ficha: string; eloInicial: number; tpn?: number | null }[],
  opciones: OpcionesClasificacion
): FilaClasificacion[];
```
- `DESEMPATES.suizo = "Desempates: Buchholz −1, Buchholz, encuentro directo, Sonneborn-Berger, victorias."`
- `DESEMPATES.liguilla = "Desempates: encuentro directo, Sonneborn-Berger, victorias."`

- [ ] **Step 1: Pruebas** (una por regla, con el artículo en el nombre):
  - BH y BH-C1 (8.1 y 14.1.1): se corta el valor más bajo.
  - El bye en el suizo (16.3):
    - Los rivales de quien descansó cuentan sus puntos totales.
    - En su propio BH, el rival ficticio vale `min(puntos propios, 0.5 × rondasTotales)` (16.4.2) y entra en el corte de BH-C1.
  - SB (9.1), con el rival ficticio del bye contando `puntos ficticios × 0.5` en el suizo. En la liguilla el bye no aporta SB.
  - DE (6):
    - Decide si todos los empatados jugaron entre sí.
    - No decide si falta alguna partida entre ellos, salvo con 6.3: uno queda primero pase lo que pase.
    - Se recalcula dentro del subgrupo que sigue empatado tras otro desempate (4.2).
  - WON cuenta solo victorias en el tablero.
  - Orden final:
    - Suizo: puntos → BH-C1 → BH → DE → SB → WON → TPN.
    - Liguilla: puntos → DE → SB → WON → TPN.
    - Sin TPN (torneos viejos): `eloInicial` y luego ficha, como hoy.
  - Review Focus 4:
    - Partidas sin resultado no cuentan.
    - Con `rondasTotales: null`, el tope del rival ficticio usa las rondas jugadas.
  - Si encuentras el PDF "C.07 2023 Tiebreak exercises" (arbiters.fide.com), conviértelo en un caso de prueba. Ajústalo a 2026 si la regla cambió (16.4 lleva tope desde 2026) y apunta el ajuste.

- [ ] **Step 2: Implementa.** Aplicación por subgrupos (4.2): ordena por puntos y, dentro de cada grupo empatado, aplica el primer desempate. Recurre sobre cada subgrupo que siga empatado con el resto de la lista. El DE se calcula siempre sobre el subgrupo actual.

- [ ] **Step 3: Adapta `noticias/torneo.ts`** (sistema y rondas salen de `torneo`).

- [ ] **Step 4:** `npx vitest run src/lib/club/clasificacion.test.ts src/lib/noticias` en verde.

- [ ] **Step 5: Commit** con el mensaje "Clasificación: desempates FIDE C.07 2026 (suizo y liguilla)".

### Task 10: Acciones

**Files:**
- Modify: `src/app/club/(vinculado)/jugar/torneos/actions.ts`. Solo `crearTorneoInterno`, `generarRonda` y `borrarUltimaRonda`, más la acción nueva.

**Interfaces:**
- Consumes:
  - Tasks 1 y 6: `ordenInicial`, `leerFuerzaParaSiembra`, `derivarEstado`, `emparejarHolandes`.
  - Task 8: `rondasMaximasSuizo`, `avisoDeSuizo`, `rondaLiguillaPorCalendario`, `siguienteRondaLiguilla`, `repiteEnfrentamiento`.
- Produces:
  - `crearTorneoInterno(datos: { …; rondas?: number })`. Si es suizo y `organizadoEn === 'app'`, `rondas` es obligatorio, entero de 1 a 15, y se guarda en `rondas_totales`. Error: "Elige cuántas rondas tendrá el suizo (de 1 a 15)."
  - `cambiarFormato(tournamentId: string, datos: { sistema: "suizo" | "liguilla"; rondas?: number }): Promise<Resultado>`:
    - Permisos: `esJunta`, `estado === 'inscripcion'` y `organizado_en === 'app'`.
    - Si no está en inscripción: "El torneo ya ha empezado: el formato ya no se puede cambiar."
    - En liguilla pone `rondas_totales = null`.
  - `generarRonda`, con este orden y estos textos:
    1. Los permisos y las comprobaciones de hoy.
    2. **Suizo sin `rondasTotales`:** "Elige cuántas rondas tendrá el suizo antes de empezar."
    3. **Ronda 1 de un suizo con `rondasTotales > rondasMaximasSuizo(N)`:** el texto de `avisoDeSuizo(N, rondasTotales)` como `error`, sin insertar nada.
    4. **Si algún inscrito no tiene `tpn`:** `leerFuerzaParaSiembra` → `ordenInicial`, y escribe `tpn` y `elo_siembra` fila a fila. Así entran también los torneos viejos en curso.
    5. **Si `colorInicial` es null:** sortea con `Math.random() < 0.5 ? "blancas" : "negras"` y guárdalo. Es el único azar.
    6. **Suizo:** `emparejarHolandes({ jugadores: derivarEstado(...), ronda: numero, rondasTotales, colorInicial, puntosBye: PUNTOS_POR_DESCANSO })`.
       - Con `ok:false`, el error: "No hay emparejamiento posible sin repetir rival: el torneo termina aquí. Ciérralo con «Cerrar el torneo»."
       - Con violaciones de color, un `aviso` por jugador con el nombre (`nombre` de `torneo.inscritos`): `Ronda ${n} generada. ${nombre} lleva ${color} por tercera vez seguida: era eso o repetir rival.` Para la diferencia: `${nombre} lleva tres ${color} más que del otro color: era eso o repetir rival.` Si son varios, se unen con un espacio.
    7. **Liguilla:** `rondaLiguillaPorCalendario(fichasPorTpn, rondas) ?? siguienteRondaLiguilla(fichas, rondas)`. Si las dos dan null, el mismo error de "no hay emparejamiento".
    8. **Guarda:** `repiteEnfrentamiento(torneo.rondas, emparejamientos)`. Si hay revancha, error "Este emparejamiento repetía una partida y no se ha guardado. Avisa al administrador." y no inserta nada.
    9. Inserta con `mesa = índice + 1` en el orden que da el motor (3.6).
    10. Al pasar a `en_curso`, `rondas_totales` en liguilla sigue siendo `calendarioLiguilla(...).length` y en suizo no se toca. Fuera el `rondasRecomendadas`.
    11. Borra el aviso viejo de "revanchas".
  - `borrarUltimaRonda`: cuando ya no queda ninguna ronda, además de `estado = 'inscripcion'`:
    - `club_tournament_players.tpn = null, elo_siembra = null` de ese torneo.
    - `club_tournaments.color_inicial = null`.

- [ ] **Step 1: Mueve la lógica de decisión a una función pura testeable.** Es `decidirRonda(torneo: TorneoInterno, numero: number): { error: string } | { emparejamientos; descansa; aviso?: string }` en `src/app/club/(vinculado)/jugar/torneos/decidir-ronda.ts`, sin `"use server"` (lección de CLAUDE.md: nada se exporta de un fichero `"use server"`). Hace los pasos 2–3 y 6–8. La acción hace la lectura, los pasos 4–5 y la escritura.

- [ ] **Step 2: Pruebas de `decidir-ronda.test.ts`:**
  - Rechaza el exceso de rondas con el texto exacto.
  - Rechaza un suizo sin rondas.
  - Devuelve el error de `ok:false` (Review Focus 2).
  - Monta el aviso de color con el nombre.
  - La liguilla usa el calendario cuando coincide y completa cuando no.
  - La guarda corta una revancha. Para probarla se inyecta un emparejador que la devuelve: `decidirRonda` acepta el emparejador como tercer parámetro opcional.

- [ ] **Step 3: Implementa las acciones.**

- [ ] **Step 4:** `npx vitest run "src/app/club/(vinculado)/jugar/torneos"` y `npx tsc --noEmit` en verde. `tsc` puede fallar solo en `GestionTorneo.tsx`, `page.tsx` y el formulario, que son de la Task 11.

- [ ] **Step 5: Commit** con el mensaje "Torneos: generarRonda con el holandés, tope de rondas, siembra, sorteo y guarda anti-revancha".

### Task 11: Pantallas

**Files:**
- Modify: `src/app/club/(vinculado)/jugar/torneos/nuevo/FormularioTorneoInterno.tsx`
- Modify: `src/app/club/(vinculado)/jugar/torneos/[id]/GestionTorneo.tsx`. Solo el aviso del suizo y el control de formato.
- Modify: `src/app/club/(vinculado)/jugar/torneos/[id]/page.tsx`. Solo la tabla de clasificación y el paso de opciones a `clasificar`.

**Interfaces:**
- Consumes: `crearTorneoInterno` con `rondas` y `cambiarFormato` (Task 10), `avisoDeSuizo` (Task 8) y `clasificar` y `DESEMPATES` (Task 9).

- [ ] **Step 1: Formulario.**
  - Campo "Rondas" (number, de 1 a 15, por defecto 5), visible solo con suizo en un torneo de la app.
  - Pista: "Sin repetir rival caben la mitad de los jugadores, redondeando hacia arriba: con 8 jugadores, 4 rondas; con 10, 5."
  - Cambia el texto del suizo para que no diga que "acaba repitiendo".

- [ ] **Step 2: `GestionTorneo.tsx`.**
  - Con `puedeOrganizar && estado === 'inscripcion'`, un control pequeño para elegir suizo o liguilla y las rondas, que llama a `cambiarFormato` mediante `ejecutar`.
  - `avisoSuizo = sistema === 'suizo' && estado === 'inscripcion' ? avisoDeSuizo(inscritos.length, rondasTotales ?? 0) : null`.
  - Fuera `rondasRecomendadas`.

- [ ] **Step 3: `page.tsx`.**
  - `clasificar(torneo.rondas, torneo.inscritos, { sistema: torneo.sistema, rondasTotales: torneo.rondasTotales })`.
  - Columnas:
    - Suizo: `Pts`, `Bu-1`, `Bu`, `SB`, con `title` del nombre completo.
    - Liguilla: `Pts`, `SB`, `V`.
  - El pie con `DESEMPATES[torneo.sistema]`.
  - Con 4 columnas en móvil no se puede romper el layout: es lo único visual que es obligatorio. El resto va al ledger.

- [ ] **Step 4:**
  - `npx tsc --noEmit`, `npm run lint` y `npm test` en verde.
  - Arranca la preview (`preview_start` con el servidor de `.claude/launch.json`).
  - Comprueba en `/club/jugar/torneos/nuevo` que el campo Rondas aparece y desaparece con el sistema. Se necesita sesión de la junta: si no la hay en el panel, anótalo y que lo compruebe el propietario.

- [ ] **Step 5: Commit** con el mensaje "Torneos: rondas al crear, cambiar formato antes de empezar y tabla con los desempates FIDE".

### Task 12: Documentación, verificación final e instrucciones

**Files:**
- Modify: `docs/decisiones.md`
  - Sección nueva "## El suizo oficial", con el porqué y las cifras (tope por Dirac, reglamentos de 2026, motor propio frente a librería frente a bbpPairings, decisiones del propietario y calls).
  - Reescribe "## El suizo repite y ahora se dice": ya no repite; queda la historia y remite a la nueva.
  - **No toques** "Un torneo del club: app o chesspairings": es de la otra sesión.
- Modify: `CLAUDE.md`
  - En "Decisiones técnicas clave", cambia la línea "El suizo repite y ahora se dice" por una de "El suizo oficial" con su `[→]`.
  - No cambies "Aplicadas hasta ahora: 0001→0056" hasta que el propietario aplique la 0058.
- Modify: `ESTADO.md`. La 0058 queda **escrita y sin aplicar**, con lo que hace falta para que funcione.

- [ ] **Step 1: Escribe la documentación.**

- [ ] **Step 2: Verificación completa** (que se vea la salida de cada una):
  - `npx tsc --noEmit` → sin errores.
  - `npm run lint` → sin errores.
  - `npm test` → todo en verde.
  - `npm run build` → compila.

- [ ] **Step 3: Commit** con el mensaje "Docs: el suizo oficial (decisiones, CLAUDE.md, ESTADO)".

- [ ] **Step 4: Para el propietario:**
  - El SQL entero de la 0058 en un bloque ```sql en el chat, con los pasos clic a clic del SQL Editor.
  - Después, la comprobación por REST de las columnas nuevas.
  - Los dos bloques de PowerShell para subir la rama: primero `git fetch` + `git log`, y luego `git push` de la rama y la PR o el merge que use el propietario.
  - Recordarle que **no se puede desplegar antes de aplicar la 0058**: `generarRonda` escribe `tpn` y `color_inicial`.
