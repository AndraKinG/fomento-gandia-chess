# Descargar la app (`/app`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Una página pública `/app` que enseña, con dibujos y solo para el móvil de quien mira, cómo tener la app del club; y la misma ayuda dibujada en la tarjeta de dentro.

**Architecture:** La detección del móvil sale de `InstalarApp.tsx` a un módulo puro y probado. Un hook de cliente junta detección + aviso de instalar de Chrome, y lo usan la página `/app` y la tarjeta. Los pasos son componentes de presentación con SVG en línea.

**Tech Stack:** Next 16 App Router, React 19 (`useSyncExternalStore`), Tailwind v4 con los tokens del proyecto, vitest.

**Spec:** `docs/superpowers/specs/2026-12-01-descargar-app-design.md`

## Global Constraints

- Ruta pública `/app` (fuera de `/club`: el proxy no la manda al login).
- Se dice "descargar", no "instalar", en los textos de cara al socio.
- Nunca se afirma "ya la tienes" salvo dentro de la app (`display-mode: standalone`).
- Sin scripts propios fuera de Next: la CSP bloquea todo `<script>` sin nonce.
- Ninguna dependencia nueva en `package.json` (el QR se genera una vez con `npx`).
- Textos en español; móvil primero (375 px sin desborde); tema claro y oscuro con los tokens.

## Review Focus

1. Abierta desde el navegador de WhatsApp en Android → lo primero es "Abrir en Chrome", no los pasos de Chrome.
2. iPad moderno (se declara `MacIntel` con pantalla táctil) → pasos de iPhone, no de ordenador.
3. Chrome nunca da el aviso de instalar (ya instalada, o navegador sin soporte) → los pasos dibujados siguen ahí; no hay un botón que no hace nada.
4. Primera pintada en el servidor → nada específico de un móvil (sin destello del bloque equivocado).
5. Ya dentro de la app instalada → "Ya la tienes" y entrar, sin instrucciones.

---

### Task 1: Detección del móvil, pura y probada

**Files:**
- Create: `src/lib/instalar/dispositivo.ts`
- Create: `src/lib/instalar/dispositivo.test.ts`
- Modify: `src/components/InstalarApp.tsx` (usar el módulo; mismo comportamiento)

**Interfaces:**
- Produces:
  - `type Dispositivo = "pwa" | "iphone" | "iphoneSinSafari" | "appExterna" | "android" | "ordenador"`
  - `type NavegadorAndroid = "chrome" | "samsung" | "firefox" | "otro"`
  - `type Entorno = { ua: string; plataforma: string; puntosTactiles: number; standalone: boolean }`
  - `detectarDispositivo(e: Entorno): Dispositivo`
  - `navegadorAndroid(ua: string): NavegadorAndroid`
  - `enlaceNavegadorBueno(url: string, e: Entorno): string` (iPhone → `x-safari-https:`; resto → `intent://…;package=com.android.chrome;end`)

- [ ] **Step 1: Tests** en `dispositivo.test.ts`, con UA reales:
  - standalone=true → `"pwa"` aunque el UA sea de iPhone.
  - iPhone Safari → `"iphone"`; iPhone con `CriOS` → `"iphoneSinSafari"`; iPhone con `Instagram` → `"iphoneSinSafari"`.
  - `plataforma: "MacIntel", puntosTactiles: 5` con UA de Mac Safari → `"iphone"` (Review Focus 2); `puntosTactiles: 0` → `"ordenador"`.
  - Android con `; wv)` y `WhatsApp` → `"appExterna"` (Review Focus 1).
  - Android Chrome → `"android"`; Windows Chrome → `"ordenador"`.
  - `navegadorAndroid`: `SamsungBrowser` → `"samsung"`, `Firefox/` → `"firefox"`, Chrome → `"chrome"`, Opera `OPR/` → `"otro"`.
  - `enlaceNavegadorBueno("https://x.app/app", iphone)` → `"x-safari-https://x.app/app"`; con Android → `"intent://x.app/app#Intent;scheme=https;package=com.android.chrome;end"`.
- [ ] **Step 2:** `npx vitest run src/lib/instalar` → FAIL (no existe el módulo).
- [ ] **Step 3:** Implementar moviendo `esAppExterna`, `esApple` y `leerDispositivo` de `InstalarApp.tsx` a funciones que reciben `Entorno` (sin `window`). Un Android que no es WebView ni app externa → `"android"`; el resto → `"ordenador"`.
- [ ] **Step 4:** Tests en verde. En `InstalarApp.tsx`, `leerDispositivo()` construye el `Entorno` desde `window` y llama a `detectarDispositivo`; `"android"` y `"ordenador"` sustituyen a `"otro"`; `"iphone"`/`"iphoneSinSafari"` a `"apple"`/`"appleSinSafari"`. `npx tsc --noEmit` y `npx vitest run` en verde.
- [ ] **Step 5: Commit** `Instalar: la deteccion del movil, a un modulo puro con tests`.

### Task 2: Hook de instalación y pasos dibujados

**Files:**
- Create: `src/components/instalar/useInstalacion.ts`
- Create: `src/components/instalar/Pasos.tsx`
- Modify: `src/components/InstalarApp.tsx` (usa el hook y los pasos)

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - `useInstalacion(): { dispositivo: Dispositivo | "mirando"; navegador: NavegadorAndroid | null; puedeInstalar: boolean; instalar: () => void }` — `"mirando"` en el servidor (Review Focus 4); escucha `beforeinstallprompt` (con `preventDefault`) y `appinstalled`; `instalar()` llama a `prompt()` una vez y descarta el evento.
  - `registrarServiceWorker(): void` exportada del mismo fichero: `navigator.serviceWorker?.register("/sw.js")` sin lanzar.
  - En `Pasos.tsx`: `PasosIphone()`, `PasosAndroid({ navegador }: { navegador: NavegadorAndroid })`, `PasosOrdenador()`, `TodosLosNavegadores()` (la lista plegada de hoy) y los iconos SVG `IconoCompartirIos`, `IconoAnadir`, `IconoMenuPuntos`, `IconoMenuRayas` (estilo `Iconos.tsx`: trazo, `currentColor`, `aria-hidden`).
  - Cada paso: número, dibujo del botón que hay que tocar y una frase. iPhone: ① Toca Compartir abajo ② "Añadir a pantalla de inicio" ③ Ábrela desde su icono (con `Escudo version="marca"`). Android Chrome: ① menú ⋮ arriba a la derecha ② "Instalar aplicación" o "Añadir a pantalla de inicio" ③ Ábrela desde su icono. Samsung: menú ☰ → "Añadir página a" → "Pantalla de inicio". Firefox: menú ⋮ → "Instalar".
- [ ] **Step 1:** Escribir el hook (lógica sacada de `InstalarApp`) y los pasos.
- [ ] **Step 2:** `InstalarApp` usa `useInstalacion`; el párrafo de texto se sustituye por los pasos del móvil detectado, y el `details` por un enlace "Cómo se hace en otros móviles ›" a `/app`. "Ahora no", "Copiar enlace", "Abrir en Chrome/Safari" y el bloque "Estás usando la app instalada" se quedan como están.
- [ ] **Step 3:** `npx tsc --noEmit`, `npx eslint`, `npx vitest run` en verde.
- [ ] **Step 4: Commit** `Instalar: pasos dibujados y hook compartido`.

### Task 3: La página `/app`, el QR y los enlaces

**Files:**
- Create: `src/app/app/page.tsx` (servidor: metadatos y marco) y `src/components/instalar/DescargarApp.tsx` (cliente)
- Create: `public/qr-app.svg`
- Modify: `src/app/sitemap.ts`, `src/app/page.tsx`, `src/app/unirse/page.tsx`, `src/lib/guia/guia.ts`

**Interfaces:**
- Consumes: Tasks 1 y 2.

- [ ] **Step 1: QR.** `npx -y qrcode@1.5.4 -t svg -o public/qr-app.svg "https://fomento-gandia-chess-swart.vercel.app/app"`. Comprobar que el fichero empieza por `<svg` o `<?xml`.
- [ ] **Step 2: `DescargarApp`** (cliente): llama a `registrarServiceWorker()` al montar; según `dispositivo`:
  - `"mirando"` → nada (el marco del servidor ya tiene título y enlaces).
  - `"pwa"` → "Ya tienes la app" + botón "Entrar" a `/club` (Review Focus 5).
  - `"appExterna"` / `"iphoneSinSafari"` → "Desde aquí no se puede descargar" + botón "Abrir en Chrome"/"Abrir en Safari" (`enlaceNavegadorBueno`) + "Copiar enlace"; debajo, los pasos del sistema (iPhone o Android).
  - `"android"` → si `puedeInstalar`, botón grande "Descargar la app"; siempre `PasosAndroid` debajo (Review Focus 3).
  - `"iphone"` → `PasosIphone` + "En iPhone hace falta para recibir los avisos del club".
  - `"ordenador"` → QR (`/qr-app.svg`, `alt` descriptivo) "Escanéalo con la cámara del móvil" + enlace "Descargar el QR para imprimir" (`download`); si `puedeInstalar`, botón "Descargar también en este ordenador".
- [ ] **Step 3: Página** `src/app/app/page.tsx`: `metadata` (título "Descarga la app · Club de Ajedrez Fomento de Gandia", descripción, `canonical` `/app`); barra como `/noticias` (escudo + "Entrar (socios)"); título "La app del Fomento."; `DescargarApp`; abajo `TodosLosNavegadores` y "Para entrar necesitas tu cuenta del club" con enlaces a `/login` y `/registro` ("créala con el código del club").
- [ ] **Step 4: Enlaces.** Sitemap: `${URL_APP}/app` (`changeFrequency: "yearly"`, `priority: 0.6`). Portada: "Descarga la app ›" junto a "Ya soy socio ›", en "¿Ya eres socio?" de la sección final y en el pie. `/unirse`: en "¿Qué pasa después?", tras crear la cuenta, "y descarga la app". Guía, sección `web`: punto "Para descargar la app en otro móvil: la página /app de la web".
- [ ] **Step 5:** `npx tsc --noEmit`, `npx eslint`, `npx vitest run`, `npx next build` en verde.
- [ ] **Step 6: Commit** `Descargar la app: pagina publica /app con pasos dibujados y QR`.

### Task 4: Verificación

- [ ] Build de producción en local (`preview_start` "prod"); en **Chrome de verdad** `/app`, `/` y `/unirse`: 0 scripts sin nonce, 0 errores de consola, el service worker se registra en `/app`.
- [ ] Lighthouse móvil en `/app`: accesibilidad 100 y sin desborde; captura de la vista de ordenador (QR).
- [ ] Revisión independiente del conjunto (subagente nuevo) contra la spec y el Review Focus; arreglar lo que salga.
- [ ] Docs: línea en `ESTADO.md`; `docs/decisiones.md` si sale alguna decisión nueva.
