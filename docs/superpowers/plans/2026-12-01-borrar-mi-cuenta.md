# Borrar mi cuenta Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un socio puede borrar su propia cuenta desde Perfil, escribiendo `BORRAR`, sin perder su ficha ni el historial del club.

**Architecture:** Reglas puras (confirmación, último admin) en `src/lib/cuenta/borrar.ts` con tests; una acción de servidor en `src/app/club/perfil/actions.ts` que verifica la sesión, limpia lo personal de la ficha, borra el usuario de Supabase Auth (la base borra en cascada) y cierra la sesión; una caja cliente en Perfil.

**Tech Stack:** Next 16 App Router (server actions), Supabase (`auth.admin.deleteUser` con service role), vitest.

**Spec:** `docs/superpowers/specs/2026-12-01-borrar-mi-cuenta-design.md`

## Global Constraints

- Acción que escribe → `sesionVerificada()` (nunca `sesionActual()`); cliente admin solo después de verificar.
- Nada de exportar desde un fichero `"use server"` algo que no deba ser una acción llamable desde el navegador: lo compartido va a `src/lib/`.
- Sin migración SQL: las FK a `profiles` ya son `cascade`/`set null`.
- La ficha (`players`) NO se borra ni se da de baja: solo se vacían `foto_url`, `aperturas`, `apodo`, `apodo_solicitado`, y se borra `fotos/<playerId>.jpg`.
- Textos en español, sin jerga; móvil 375 px; tokens de tema.
- Commits terminan con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; nunca `git push`.

## Review Focus

1. El único administrador intenta borrarse → error claro y NO se borra nada (ni la foto).
2. Socio sin ficha (`playerId` null) → se borra la cuenta sin tocar `players`.
3. Confirmación con espacios o minúsculas (" borrar ") → vale; cualquier otra cosa → no se borra nada.
4. Fallo de `deleteUser` → no se ha cerrado la sesión ni se redirige como si hubiera ido bien.
5. Llamada a la acción sin sesión (desde la consola) → "No autorizado", nada borrado.

---

### Task 1: Reglas puras, acción y caja en Perfil

**Files:**
- Create: `src/lib/cuenta/borrar.ts`, `src/lib/cuenta/borrar.test.ts`
- Modify: `src/app/club/perfil/actions.ts` (nueva acción), `src/app/club/perfil/page.tsx` (caja al final)
- Create: `src/app/club/perfil/BorrarCuenta.tsx` (cliente)
- Modify: `src/app/(auth)/login/page.tsx` (aviso `?borrada=1`)

**Interfaces:**
- Produces:
  - `confirmacionValida(texto: string): boolean` — `true` solo si `texto.trim().toUpperCase() === "BORRAR"`.
  - `esUltimoAdmin(yo: string, admins: readonly string[]): boolean` — `true` si `yo` está en `admins` y no hay otro id distinto.
  - Acción `borrarMiCuenta(confirmacion: string): Promise<{ error?: string }>` — si va bien, cierra sesión (`signOut({ scope: "local" })`) y hace `redirect("/login?borrada=1")`.

- [ ] **Step 1: Tests** (`borrar.test.ts`): `confirmacionValida("BORRAR")`, `(" borrar ")` → true; `("")`, `("BORRA")`, `("borrar cuenta")` → false. `esUltimoAdmin("a", ["a"])` → true; `("a", ["a","b"])` → false; `("a", ["b"])` → false; `("a", ["a","a"])` → true (el mismo id dos veces: por columna y por rol).
- [ ] **Step 2:** `npx vitest run src/lib/cuenta` → FAIL.
- [ ] **Step 3:** Implementar las dos funciones.
- [ ] **Step 4: Acción** en `actions.ts`, en este orden: `sesionVerificada()` (sin sesión → `{ error: "No autorizado" }`); `confirmacionValida` (si no → error "Escribe BORRAR para confirmar."); leer admins (ids de `profiles` con `is_admin = true` + `member_roles` con `rol = 'admin'`) con el cliente admin y, si `esUltimoAdmin`, error "Eres el único administrador del club: nombra antes a otro administrador en Admin → Rangos."; si hay `playerId`: borrar `fotos/<playerId>.jpg` y poner a null `foto_url`, `aperturas`, `apodo`, `apodo_solicitado`; `auth.admin.deleteUser(userId)` (si falla → error "No se pudo borrar la cuenta. Inténtalo de nuevo." y sin cerrar sesión); `signOut({ scope: "local" })` con el cliente de la sesión; `redirect("/login?borrada=1")`. Comentarios en español con el porqué (qué se queda y por qué).
- [ ] **Step 5: `BorrarCuenta.tsx`** (cliente): `details` cerrado "Borrar mi cuenta"; texto: qué se borra y qué se queda (la ficha con el nombre oficial y los resultados, partidas e inscripciones; puede volver a registrarse con el código del club); `input` con `label` "Escribe BORRAR para confirmar"; botón rojo/peligro deshabilitado hasta que `confirmacionValida`; `useTransition` para "Borrando…"; muestra el `error` devuelto. Montarlo al final de `perfil/page.tsx`, después de cerrar sesión.
- [ ] **Step 6: Login**: con `?borrada=1`, `Banner tipo="ok"`: "Tu cuenta se ha borrado. Tu ficha de socio sigue en el club; si vuelves, regístrate con el código del club."
- [ ] **Step 7:** `npx tsc --noEmit`, `npx eslint`, `npx vitest run`, `npx next build` en verde.
- [ ] **Step 8: Commit** `Perfil: borrar mi cuenta (la ficha y el historial se quedan)`.

### Task 2: Prueba de punta a punta (controlador)

- [ ] Script `scripts/prueba-borrar-cuenta.mjs crear|quitar` (a mano, nunca en `src/**/*.test.ts`): crea un usuario de prueba con correo `*.prueba@fomentogandia.test`, su `profile`, una ficha `de_prueba=true, activo=false` vinculada, una foto en `fotos/` y una suscripción push falsa; `quitar` borra lo que quede.
- [ ] En la build de producción local: entrar con esa cuenta, Perfil → Borrar mi cuenta → `BORRAR`; comprobar: aviso en login, usuario y `profile` borrados, suscripción borrada, ficha presente con `foto_url`/`aperturas`/`apodo` a null, fichero de foto borrado. Luego `quitar`.
- [ ] Docs: `ESTADO.md`, `docs/decisiones.md` (+ línea en CLAUDE.md) y la política (quitar el PENDIENTE del botón).
