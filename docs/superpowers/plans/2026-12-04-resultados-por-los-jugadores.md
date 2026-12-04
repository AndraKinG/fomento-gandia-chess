# Los jugadores apuntan su resultado — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** En los torneos del club organizados en la app, cada jugador propone el resultado de su partida (Gané/Tablas/Perdí), el rival lo confirma o lo rechaza, y cada resultado lleva una firma visible.

**Architecture:** Migración 0057 con seis columnas en `club_pairings` y un trigger que blinda y limpia. Reglas puras en `src/lib/torneos/resultado-jugadores.ts`. Tres acciones de servidor nuevas que escriben con la clave de servicio y la condición dentro del UPDATE. Una tarjeta "Tu mesa" y la firma en la fila de cada mesa.

**Tech Stack:** Next 16 (App Router, server actions), Supabase (Postgres + PostgREST + Realtime broadcast), vitest, Tailwind con los tokens gandiblues.

**Spec:** `docs/superpowers/specs/2026-12-04-resultados-por-los-jugadores-design.md` (aprobada). Quien ejecute lee la spec y el plan.

## Global Constraints

- Todo en español: código, comentarios, textos. Los comentarios explican el PORQUÉ, como en el resto del repo.
- Repo PÚBLICO: ni nombres reales de socios ni datos de contacto en tests ni en comentarios. En los tests, nombres inventados ("Joan", "Miguel" valen; ya salen en la spec).
- Nunca `git push`. Commits locales con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` al final del mensaje.
- Los avisos se mandan SIEMPRE con `avisar()` (`src/lib/avisos/enviar.ts`), dentro de `after()`.
- En un fichero `"use server"` solo se exportan acciones. Los helpers compartidos van a `src/lib/`. Las funciones internas no exportadas sí pueden quedarse en el fichero de acciones.
- La sesión que escribe es `sesionVerificada()`, no `sesionActual()`.
- Los valores de resultado se guardan DESDE LAS BLANCAS: `'1' | '0.5' | '0'`.
- Todo aplica solo con `organizado_en = 'app'` y `estado = 'en_curso'`.
- Nada de scripts que toquen la base dentro de `src/**/*.test.ts`.
- Comandos de verificación: `npx tsc --noEmit`, `npm run lint`, `npm test`, `npm run build`.

## Review Focus

1. **Quien lleva negras pulsa "Gané".** Tiene que guardarse `'0'` (desde blancas), y el rival tiene que leer "dice que ganó él". Lo cubre el test `valorDesde/desenlaceDe` de la Task 2.
2. **Dos toques a la vez.** Los dos jugadores proponen en el mismo segundo, o uno confirma mientras el otro cambia su propuesta. Solo una escritura gana y la otra recibe "Esto ha cambiado mientras tanto". Lo cubren las condiciones del UPDATE de la Task 3 y el test de `quePuede` con la propuesta del rival.
3. **Un miembro de la junta que juega** ve la tarjeta de jugador en su mesa, como todos. `quePuede` no recibe el rol a propósito: ser junta no cambia el flujo de jugador. Los botones de junta de su propia mesa quedan tras "Corregir como junta" (Task 5) y firman `junta`.
4. **Un emparejamiento de otro torneo** con el `tournamentId` cambiado a mano en la petición. La acción lo niega. Lo cubre la comprobación `par.tournament_id === tournamentId` de la Task 3.
5. **Torneo cerrado con propuestas pendientes.** `cambiarEstadoTorneo` lo niega, pero reabrir y cerrar sigue funcionando. Lo cubre el test de `propuestasPendientes` de la Task 2 y su uso en la Task 3.

---

### Task 1: Migración 0057

**Files:**
- Create: `supabase/migrations/0057_resultados_por_los_jugadores.sql`

**Interfaces:**
- Produces: columnas en `public.club_pairings`:
  - `resultado_propuesto text check (resultado_propuesto is null or resultado_propuesto in ('1','0.5','0'))`
  - `propuesto_por uuid references public.players(id) on delete set null`
  - `propuesto_en timestamptz`
  - `firma text check (firma is null or firma in ('rival','solo','junta','app'))`
  - `firmado_por uuid references public.players(id) on delete set null`
  - `firmado_en timestamptz`
  - La función `public.blindar_resultado_de_jugadores()` y el trigger `blindaje_resultado_de_jugadores`, `before insert or update on public.club_pairings`.

- [ ] **Step 1: Escribir el fichero**, con el estilo de la 0056: cabecera con GATE USUARIO, POR QUÉ y CÓMO DESHACERLO; idempotente (`add column if not exists`, `create or replace`, `drop trigger if exists`). Cuerpo del trigger, en este orden:

```sql
-- 1) Blindaje: fuera del service_role nadie escribe propuesta ni firma.
if coalesce(current_setting('role', true), '') <> 'service_role' then
  if TG_OP = 'INSERT' then
    if new.resultado_propuesto is not null or new.propuesto_por is not null
       or new.propuesto_en is not null or new.firma is not null
       or new.firmado_por is not null or new.firmado_en is not null then
      raise exception 'La propuesta y la firma del resultado las escribe solo la app.';
    end if;
  else
    if new.resultado_propuesto is distinct from old.resultado_propuesto
       or new.propuesto_por is distinct from old.propuesto_por
       or new.propuesto_en is distinct from old.propuesto_en
       or new.firma is distinct from old.firma
       or new.firmado_por is distinct from old.firmado_por
       or new.firmado_en is distinct from old.firmado_en then
      raise exception 'La propuesta y la firma del resultado las escribe solo la app.';
    end if;
  end if;
end if;
-- 2) Con resultado de verdad no queda propuesta.
if new.resultado is not null then
  new.resultado_propuesto := null; new.propuesto_por := null; new.propuesto_en := null;
end if;
-- 3) Resultado cambiado sin firma nueva = nadie lo firmó.
if TG_OP = 'UPDATE' and new.resultado is distinct from old.resultado
   and new.firmado_en is not distinct from old.firmado_en then
  new.firma := null; new.firmado_por := null; new.firmado_en := null;
end if;
return new;
```

`security definer set search_path = public`, igual que `blindar_emparejamiento_interno`. Al final, `select` de verificación: seis columnas (esperado 6), los dos checks y el trigger ('si' / 'NO - REVISAR').

- [ ] **Step 2: Commit**

```bash
git add supabase/migrations/0057_resultados_por_los_jugadores.sql
git commit -m "Migracion 0057: propuesta y firma del resultado en club_pairings (escrita sin aplicar)"
```

- [ ] **Step 3: GATE PROPIETARIO.** Pegar el SQL ENTERO en el chat (skill `aplicar-migracion-sql`). Él lo aplica. Las Tasks 2 a 5 no dependen de que esté aplicada para pasar los tests y el build, así que se puede seguir mientras tanto. La comprobación por REST va en la Task 6.

---

### Task 2: Reglas puras

**Files:**
- Create: `src/lib/torneos/resultado-jugadores.ts`
- Create: `src/lib/torneos/resultado-jugadores.test.ts`
- Modify: `src/lib/avisos/politica.ts` (tipos `resultado_propuesto` y `resultado_rechazado`, grupo `torneos`, con su comentario)

**Interfaces:**
- Produces:

```ts
export type Valor = "1" | "0.5" | "0";
export type Desenlace = "gane" | "tablas" | "perdi";
export type Color = "blancas" | "negras";
export type Firma = "rival" | "solo" | "junta" | "app";

export function esValor(x: unknown): x is Valor;
export function esDesenlace(x: unknown): x is Desenlace;
/** Gané/Tablas/Perdí de quien juega con `color` → valor desde blancas. */
export function valorDesde(desenlace: Desenlace, color: Color): Valor;
/** Al revés: lo que significa `valor` para quien juega con `color`. */
export function desenlaceDe(valor: Valor, color: Color): Desenlace;
/** "1-0" | "½-½" | "0-1" */
export function marcador(valor: Valor): string;

export type ParaDecidir = {
  organizadoEn: "app" | "chesspairings";
  estadoTorneo: "inscripcion" | "en_curso" | "terminado";
  blancasId: string;
  negrasId: string;
  resultado: Valor | null;
  resultadoPropuesto: Valor | null;
  propuestoPor: string | null;
  /** Hay partida en vivo sin terminar y con al menos una jugada. */
  enVivoConJugadas: boolean;
};
export type QuePuede =
  | { tipo: "proponer"; color: Color; rivalId: string }
  | { tipo: "esperando"; color: Color; rivalId: string; propuesto: Valor }
  | { tipo: "responder"; color: Color; rivalId: string; propuesto: Valor }
  | { tipo: "nada"; motivo: string };
export function quePuede(par: ParaDecidir, miFicha: string | null): QuePuede;

/** "Joan dice que ganó él" / "… que ganaste tú" / "… que hicisteis tablas". */
export function loQueDice(nombreProponente: string, propuesto: Valor, colorDeQuienLee: Color): string;

export function textoFirma(
  f: { firma: Firma | null; firmadoPor: string | null; blancasId: string; negrasId: string },
  nombre: (ficha: string) => string
): string | null;

export function avisoPropuesta(a: { proponente: string; mesa: number; propuesto: Valor; colorDelRival: Color; torneo: string }): { titulo: string; cuerpo: string };
export function avisoRechazo(a: { quienRechaza: string; mesa: number; torneo: string }): { titulo: string; cuerpo: string };
/** Perfiles a avisar de un rechazo: proponente y creador, sin repetir y sin quien rechaza. `tambienJunta` si no hay creador. */
export function destinatariosRechazo(a: { proponente: string | null; creador: string | null; quienRechaza: string }): { ids: string[]; tambienJunta: boolean };
/** Cuántos emparejamientos tienen propuesta y no resultado. */
export function propuestasPendientes(pares: { resultado: Valor | null; resultadoPropuesto: Valor | null }[]): number;
```

Motivos de `quePuede` (texto exacto):
- `miFicha` null o no es ninguno de los dos → `"Esa partida no es tuya."`
- `organizadoEn !== "app"` → `"Este torneo se lleva en ChessPairings."`
- `estadoTorneo !== "en_curso"` → `"El torneo no está en curso."`
- `resultado !== null` → `"Esa partida ya tiene resultado."`
- `enVivoConJugadas` → `"Esta partida se está jugando en la app: el resultado se apunta solo."`

Después, con `resultadoPropuesto` null o `propuestoPor` null → `proponer`. Si `propuestoPor === miFicha` → `esperando`. Si `propuestoPor` es el rival → `responder`. Si `propuestoPor` es una ficha que no es ninguno de los dos (no debería pasar) → `proponer`.

Textos de `textoFirma`, exactos:
- `rival` → `lo ha confirmado ${nombre(firmadoPor)}`; sin `firmadoPor` → `"lo ha confirmado el rival"`.
- `solo` → `lo ha puesto ${nombre(firmadoPor)} (${nombre(elOtro)} no usa la app)`; sin `firmadoPor` → `"lo ha puesto un jugador"`.
- `junta` → `lo ha puesto la junta (${nombre(firmadoPor)})`; sin `firmadoPor` → `"lo ha puesto la junta"`.
- `app` → `"jugada en la app"`.
- `null` → `null`.

Avisos:
- `avisoPropuesta` → titulo `"Confirma el resultado"`, cuerpo `${proponente} ha apuntado que ${ganó él | hicisteis tablas | ganaste tú} en la mesa ${mesa} (${torneo}). ¿Es así?`. La frase sale de `desenlaceDe(propuesto, colorDelRival)`: `perdi` → "ganó él", `tablas` → "hicisteis tablas", `gane` → "ganaste tú".
- `avisoRechazo` → titulo `"Resultado rechazado"`, cuerpo `${quienRechaza} no está de acuerdo con el resultado de la mesa ${mesa} (${torneo}). Volved a apuntarlo o que lo ponga la junta.`

- [ ] **Step 1: Escribir los tests que fallan** en `resultado-jugadores.test.ts`. Uno por función como mínimo, y además:
  - `valorDesde("gane","negras") === "0"`, `valorDesde("gane","blancas") === "1"`, `valorDesde("tablas", x) === "0.5"`, `valorDesde("perdi","negras") === "1"`; `desenlaceDe(valorDesde(d,c),c) === d` para los 6 casos.
  - `quePuede`: los 5 motivos, en ese orden de prioridad. Por ejemplo, un torneo de ChessPairings y una partida ajena devuelven "no es tuya". Propuesta propia → `esperando`; propuesta del rival → `responder` con el `color` de quien mira; `propuestoPor` ajeno → `proponer`.
  - `loQueDice("Joan","1","negras") === "Joan dice que ganó él"`, `loQueDice("Joan","1","blancas") === "Joan dice que ganaste tú"`, `loQueDice("Joan","0.5","negras") === "Joan dice que hicisteis tablas"`.
  - `textoFirma` con los cuatro tipos, con y sin `firmadoPor`, y `null`.
  - `destinatariosRechazo({proponente:"a",creador:"a",quienRechaza:"b"})` → `{ids:["a"],tambienJunta:false}`; `{proponente:"a",creador:"b",quienRechaza:"b"}` → `{ids:["a"],tambienJunta:false}`; `{proponente:"a",creador:null,quienRechaza:"b"}` → `{ids:["a"],tambienJunta:true}`; `{proponente:null,creador:"c",quienRechaza:"b"}` → `{ids:["c"],tambienJunta:false}`.
  - `propuestasPendientes`: cuenta solo las que tienen propuesta Y resultado null.
  - `esValor("1")` true; `esValor("1-0")`, `esValor(null)` false. Lo mismo con `esDesenlace`.

- [ ] **Step 2: Comprobar que fallan.** `npx vitest run src/lib/torneos/resultado-jugadores.test.ts` → FAIL (el módulo no existe).

- [ ] **Step 3: Implementar el módulo** y añadir los dos tipos a `TipoAviso` y a `GRUPO_DE` en `politica.ts`.

- [ ] **Step 4: Comprobar que pasan.** `npx vitest run src/lib/torneos/resultado-jugadores.test.ts src/lib/avisos/politica.test.ts` → PASS. `npx tsc --noEmit` → sin errores.

- [ ] **Step 5: Commit** — `"Torneos del club: reglas de la propuesta, la firma y los avisos del resultado (puras, con tests)"`.

---

### Task 3: Acciones de servidor

**Files:**
- Modify: `src/app/club/(vinculado)/jugar/torneos/actions.ts`

**Interfaces:**
- Consumes: todo lo de la Task 2; `avisar`, `destinatariosJunta` (`src/lib/avisos/junta.ts`), `createAdminClient`, `difundirTorneo`, `nombreVisible` (`src/lib/club/nombre-socio.ts`).
- Produces (acciones exportadas, devuelven el `Resultado` de siempre):

```ts
export async function proponerResultado(tournamentId: string, pairingId: string, desenlace: Desenlace): Promise<Resultado>;
export async function retirarPropuesta(tournamentId: string, pairingId: string): Promise<Resultado>;
export async function responderPropuesta(tournamentId: string, pairingId: string, acepta: boolean, valorVisto: Valor): Promise<Resultado>;
```

- [ ] **Step 1: Función interna (no exportada) `leerParaJugador(db, pairingId)`.** Lee con `createAdminClient()` el emparejamiento: `id, mesa, blancas_id, negras_id, resultado, resultado_propuesto, propuesto_por, club_rounds!inner(tournament_id, club_tournaments!inner(nombre, estado, organizado_en, creado_por))`. Lee también `live_games` (`id, jugadas`) con `club_pairing_id = id` y `resultado is null`. Devuelve los datos de `ParaDecidir` más `tournamentId`, `nombreTorneo`, `creadoPor`, `mesa` y los ids de las mesas en vivo vacías. Cada acción comprueba después:
  - sesión con `playerId` (si no, "No autorizado");
  - el `tournamentId` leído es igual al recibido (si no, "Ese emparejamiento no es de este torneo.");
  - `quePuede(...)` deja hacer lo que se pide (si no, su `motivo`).

- [ ] **Step 2: `proponerResultado`.**
  - Valida con `esDesenlace` y calcula `valor = valorDesde(desenlace, color)`.
  - Exige `quePuede` de tipo `proponer` o `esperando`.
  - Anula las mesas en vivo vacías: `delete().eq("id", x).is("resultado", null).eq("jugadas", "{}")`.
  - **Rival sin cuenta**: se mira con `profiles.select("id").eq("player_id", rivalId)`; sin fila = sin cuenta. Entonces UPDATE `{resultado: valor, firma: "solo", firmado_por: yo, firmado_en: now}` con `.eq("id").is("resultado", null)`.
  - **Rival con cuenta**: UPDATE `{resultado_propuesto: valor, propuesto_por: yo, propuesto_en: now}` con `.eq("id").is("resultado", null).or(\`propuesto_por.is.null,propuesto_por.eq.${yo}\`)`.
  - Las dos escrituras llevan `.select("id")`. Sin fila → `{ error: "Esto ha cambiado mientras tanto, mira otra vez." }`.
  - Después: `difundirTorneo`, `refrescar`, y en `after()` el aviso `resultado_propuesto` al perfil del rival (solo en el caso con cuenta). Los nombres salen de `players(nombre, apodo)` con `nombreVisible`. URL `/club/jugar/torneos/${tournamentId}`.

- [ ] **Step 3: `retirarPropuesta`.** Exige `esperando`. UPDATE de las tres de la propuesta a null con `.eq("id").is("resultado", null).eq("propuesto_por", yo)`. Sin fila → el mismo mensaje. Difundir y refrescar. Sin aviso.

- [ ] **Step 4: `responderPropuesta`.**
  - Valida `valorVisto` con `esValor` y exige `responder`.
  - Si `propuesto !== valorVisto` → `"El resultado ha cambiado, mira otra vez."`.
  - Acepta: UPDATE `{resultado: valorVisto, firma: "rival", firmado_por: yo, firmado_en: now}`. Rechaza: las tres de la propuesta a null. Las dos con `.eq("id").is("resultado", null).eq("resultado_propuesto", valorVisto).eq("propuesto_por", rivalId)` y `.select("id")`.
  - Si rechaza, en `after()`: aviso `resultado_rechazado` con `destinatariosRechazo` (perfil del proponente, `creado_por` y mi `sesion.userId`), más `destinatariosJunta(sesion.userId)` si `tambienJunta`.
  - Difundir y refrescar.

- [ ] **Step 5: `anotarResultado` firma.** Sigue comprobando `esJunta` y además exige que el torneo sea `organizado_en = 'app'`. Escribe con `createAdminClient()`:
  - con valor: `{resultado, firma: "junta", firmado_por: sesion.playerId ?? null, firmado_en: now}`;
  - con `null`: `{resultado: null, firma: null, firmado_por: null, firmado_en: null}`.
  - Filtra por `.eq("id", pairingId)` y comprueba antes que el emparejamiento es de `tournamentId`.
  - Añade `difundirTorneo` (hoy no difunde).

- [ ] **Step 6: `cambiarEstadoTorneo`.** Si `estado === "terminado"`, antes de escribir lee los emparejamientos del torneo (`resultado, resultado_propuesto`). Si `propuestasPendientes(...) > 0`, devuelve `"Hay N resultados sin confirmar: dalos por buenos o corrígelos antes de cerrar."`, con "Hay 1 resultado sin confirmar: dalo por bueno o corrígelo antes de cerrar." en singular.

- [ ] **Step 7: Verificar.** `npx tsc --noEmit` y `npm run lint` → limpios. `npm test` → todo PASS.

- [ ] **Step 8: Commit** — `"Torneos del club: proponer, retirar y responder el resultado; la junta firma y no se cierra con propuestas"`.

---

### Task 4: Partidas en vivo

**Files:**
- Modify: `src/lib/vivo/guardar.ts` (`cerrarEnElTorneo`)
- Modify: `src/app/club/(vinculado)/jugar/actions.ts` (`jugarEmparejamiento`)

- [ ] **Step 1:** En `cerrarEnElTorneo`, el UPDATE que reclama el emparejamiento escribe también `firma: "app", firmado_por: null, firmado_en: new Date().toISOString()`. Comentario: el trigger de la 0057 borra la propuesta pendiente.
- [ ] **Step 2:** En `jugarEmparejamiento`, el select lee también `resultado_propuesto`. Si no es null, devuelve `{ error: "Ya hay un resultado apuntado: confírmalo o recházalo." }`. Va justo después de la comprobación de `resultado`.
- [ ] **Step 3:** `npx tsc --noEmit`, `npm run lint` y `npm test` → limpios y PASS.
- [ ] **Step 4: Commit** — `"Partidas en vivo: firma 'app' al cerrar en el torneo y no se abre mesa con resultado propuesto"`.

---

### Task 5: Pantalla

**Files:**
- Modify: `src/app/club/(vinculado)/jugar/torneos/datos.ts` (leer las seis columnas)
- Modify: `src/app/club/(vinculado)/jugar/torneos/[id]/page.tsx` (vistas nuevas)
- Create: `src/app/club/(vinculado)/jugar/torneos/[id]/TuMesa.tsx` (cliente)
- Modify: `src/app/club/(vinculado)/jugar/torneos/[id]/GestionTorneo.tsx`

**Interfaces:**
- Consumes: Task 2 (`quePuede`, `loQueDice`, `textoFirma`, `marcador`, `propuestasPendientes`) y Task 3 (las tres acciones).
- Produces:
  - En `TorneoInterno.rondas[].pares[]` (`datos.ts`), además de lo que ya tiene: `resultadoPropuesto: Valor | null; propuestoPor: string | null; firma: Firma | null; firmadoPor: string | null`.
  - `ParVista` gana: `propuesto: Valor | null`, `textoPropuesta: string | null` (por ejemplo `"1-0 · sin confirmar"`), `firmaTexto: string | null`, `esJuntaYMia: boolean`.
  - Un tipo nuevo, exportado desde `TuMesa.tsx`:

```ts
export type TuMesaVista = {
  tournamentId: string;
  ronda: number;
  mesa: number;
  pairingId: string;
  color: Color;
  rivalNombre: string;
  rivalSinCuenta: boolean;
  /** Lo que devuelve quePuede para quien mira. Nunca "nada" (entonces no hay tarjeta). */
  estado: Exclude<QuePuede, { tipo: "nada" }>;
  /** Para el "responder": "Joan dice que ganó él". */
  frase: string | null;
} | { descansa: true; ronda: number };
```

- [ ] **Step 1: `datos.ts`.** Añadir las seis columnas al select y a `pares`.
- [ ] **Step 2: `page.tsx`.**
  - Calcula `TuMesaVista | null` para la ÚLTIMA ronda: busca el par de `sesion.playerId` y aplica `quePuede`. Si da `nada`, no hay tarjeta. Si descansa, sale la variante `descansa`.
  - `enVivoConJugadas` sale de leer `live_games` (`club_pairing_id, jugadas`, `resultado is null`) para los ids de esa ronda.
  - `rivalSinCuenta` sale de `createAdminClient().from("profiles").select("player_id").in("player_id", [rival])`. Es una lectura en el servidor, que nunca llega al cliente.
  - En `ParVista` se rellenan `textoPropuesta` (`${marcador(p)} · sin confirmar`), `firmaTexto` (con `textoFirma` y `nombrePorFicha`) y `esJuntaYMia`.
  - La tarjeta va encima de `GestionTorneo` y solo si `organizadoEn === "app"`.
- [ ] **Step 3: `TuMesa.tsx`.** Usa `Tarjeta` y `Boton` de `@/components/ui`, con el mismo patrón `ejecutar` (`try`, error visible y `router.refresh()`) que `GestionTorneo`. Textos:
  - cabecera: `Ronda ${ronda} · Tu mesa es la ${mesa}`;
  - color: `Llevas ${blancas|negras} contra ${rivalNombre}`;
  - `proponer`: `¿Cómo ha ido?` y tres botones `Gané`, `Tablas`, `Perdí` que llaman a `proponerResultado`. Si `rivalSinCuenta`, una línea pequeña: `${rivalNombre} no usa la app: tu resultado cuenta directamente.`;
  - `esperando`: `Has dicho que ${ganaste|hicisteis tablas|perdiste} · esperando a que ${rivalNombre} confirme`, los tres botones (el elegido, marcado; tocar otro lo cambia) y `Retirar`;
  - `responder`: `frase` con `Confirmar` (degradado) y `No es así` (borde), que llaman a `responderPropuesta(..., estado.propuesto)`;
  - descansa: `Esta ronda descansas (+½)`.
- [ ] **Step 4: `GestionTorneo.tsx`, fila de mesa.**
  - Bajo los nombres, en `text-xs text-tinta-suave`, `firmaTexto` si hay resultado, o `textoPropuesta` si hay propuesta.
  - En la columna de la derecha, sin resultado y con propuesta, sale `textoPropuesta` en gris en vez de "—".
  - Los botones de junta: el valor `propuesto` lleva `ring-2 ring-acento` cuando no está seleccionado.
  - Si `esJuntaYMia`, los botones de junta van escondidos tras un botón de texto `Corregir como junta` (estado local por fila).
  - "Jugar aquí" no sale si hay `propuesto`.
  - Bajo "Generar ronda", el aviso de "Falta anotar resultados" añade `(N sin confirmar)` cuando `propuestasPendientes > 0`.
- [ ] **Step 5: Verificar.** `npx tsc --noEmit`, `npm run lint`, `npm test` y `npm run build` → limpios y PASS.
- [ ] **Step 6: Commit** — `"Torneos del club: tarjeta Tu mesa, Gané/Tablas/Perdí y firma visible en cada mesa"`.

---

### Task 6: Migración aplicada, documentación y cierre

**Files:**
- Modify: `docs/decisiones.md` (sección nueva "Los jugadores apuntan su resultado" y corrección de la sección "Un torneo del club: app o chesspairings": lo de la app también es serio)
- Modify: `CLAUDE.md` (una línea en Decisiones técnicas clave y "hasta ahora: 0001→0057")
- Modify: `ESTADO.md` (0057 aplicada y comprobada por REST; la función)

- [ ] **Step 1: Comprobar por REST**, cuando el propietario diga que la ha aplicado. Con un script en el scratchpad, nunca en `src/`, que lee `.env.local` de la copia principal:
  - `GET /rest/v1/club_pairings?select=id,resultado_propuesto,propuesto_por,propuesto_en,firma,firmado_por,firmado_en&limit=1` con la clave de servicio → 200;
  - ese mismo GET con la publishable sin sesión → 200 con `[]` (RLS).
  - Copiar la salida en el chat.
- [ ] **Step 2: Documentación**, en las tres líneas de arriba.
- [ ] **Step 3: Verificación final.** `npx tsc --noEmit && npm run lint && npm test && npm run build` → todo limpio.
- [ ] **Step 4: Commit** — `"ESTADO, decisiones y CLAUDE.md: resultados por los jugadores y migracion 0057 aplicada"`.
- [ ] **Step 5: Instrucciones de push** al propietario, en dos bloques de PowerShell (`cd "C:\Users\j.ribes\Desktop\JoAN\APP-WEB Chess"` y `git push`). Antes, el merge de la rama del worktree a `main`: confirmarlo con él.
