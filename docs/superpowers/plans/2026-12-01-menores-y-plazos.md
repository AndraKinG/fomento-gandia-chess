# Menores y plazos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Casilla obligatoria de edad/permiso al registrarse y borrado diario de los datos viejos (IP de envíos, días de uso, solicitudes no aceptadas).

**Architecture:** Cortes de fecha puros en `src/lib/privacidad/plazos.ts`; la limpieza que toca la base en `src/lib/privacidad/limpiar.ts` (cliente admin), llamada desde el cron director en la parte diaria; la casilla en el formulario de `/registro` y comprobada en la acción `registro`.

**Tech Stack:** Next 16 (server actions, route handler del cron), Supabase admin client, vitest.

**Spec:** `docs/superpowers/specs/2026-12-01-menores-y-plazos-design.md`

## Global Constraints

- Sin migración SQL.
- La limpieza NUNCA lanza ni tumba el cron: registra el error (`console.error`) y sigue.
- Nada de exportar desde un fichero `"use server"` lo que no sea acción; lo compartido en `src/lib/`.
- Texto de la casilla, exacto: "Tengo 14 años o más, o mi padre, madre o tutor me da permiso para crear esta cuenta."
- Error si falta, exacto: "Marca la casilla de edad para poder crear la cuenta."
- `membership_requests`: solo se borran `pendiente` y `rechazada`; nunca `aceptada`.
- Commits en español con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; nunca `git push`.

## Review Focus

1. La acción `registro` llamada sin la casilla (a mano) → error y NO se crea la cuenta ni cuenta un intento.
2. Una solicitud `aceptada` de hace 3 años → no se borra.
3. Fallo de Supabase en una de las tres limpiezas → las otras dos se hacen igual y el cron responde como siempre.
4. Cortes de fecha: "12 meses" y "1 año" calculados por calendario (no 360 días) y en UTC.

---

### Task 1: Plazos puros, limpieza y casilla

**Files:**
- Create: `src/lib/privacidad/plazos.ts`, `src/lib/privacidad/plazos.test.ts`, `src/lib/privacidad/limpiar.ts`
- Modify: `src/app/api/cron/director/route.ts` (llamar a la limpieza en la parte diaria, junto a `atenderPartidasAbandonadas`)
- Modify: `src/app/(auth)/registro/page.tsx` (o su formulario cliente) y `src/app/(auth)/actions.ts` (`registro`)

**Interfaces:**
- Produces:
  - `PLAZOS = { intentosDias: 30, usoMeses: 12, solicitudesMeses: 12 } as const`
  - `cortes(ahora: Date): { intentos: string; uso: string; solicitudes: string }` — ISO de las fechas de corte (`intentos`: `ahora` − 30 días; `uso`: fecha `YYYY-MM-DD` de `ahora` − 12 meses en UTC, porque `uso_socios_dia.dia` es `date`; `solicitudes`: ISO de `ahora` − 12 meses).
  - `limpiarDatosViejos(ahora?: Date): Promise<{ intentos: number | null; uso: number | null; solicitudes: number | null }>` — número de filas borradas por tabla, `null` si esa falló. No lanza.

- [ ] **Step 1: Tests de `cortes`**: con `ahora = 2026-12-01T10:00:00Z` → `intentos` = `2026-11-01T10:00:00.000Z`, `uso` = `2025-12-01`, `solicitudes` = `2025-12-01T10:00:00.000Z`; con `ahora = 2028-02-29T00:00:00Z` → `uso` = `2027-03-01` o `2027-02-28` (decide el comportamiento de `setUTCMonth` y fíjalo en el test con un comentario que diga cuál y por qué basta).
- [ ] **Step 2:** `npx vitest run src/lib/privacidad` → FAIL.
- [ ] **Step 3:** Implementar `plazos.ts`.
- [ ] **Step 4:** `limpiar.ts` (`import "server-only"`): tres `delete` con el cliente admin y `{ count: "exact" }`: `registro_intentos` `created_at < intentos`; `uso_socios_dia` `dia < uso`; `membership_requests` `created_at < solicitudes` y `estado in ('pendiente','rechazada')`. Cada uno en su propio try/si-error → `console.error("[limpieza] …")` y `null`.
- [ ] **Step 5:** En el cron director, en la parte que corre TODOS los días: `const limpieza = await limpiarDatosViejos();` e incluir `limpieza` en el JSON de respuesta. Comentario con el porqué (política de privacidad, plazos).
- [ ] **Step 6: Casilla** en el formulario de registro: `<input type="checkbox" name="edad" required>` con su `<label>` (texto exacto de Global Constraints), antes del botón. En `registro()`: si `formData.get("edad") !== "on"` → `{ error: "Marca la casilla de edad para poder crear la cuenta." }` ANTES de calcular la IP y de `crearCuentaConCodigo`.
- [ ] **Step 7:** `npx tsc --noEmit`, `npx eslint`, `npx vitest run`, `npx next build` en verde.
- [ ] **Step 8: Commit** `Privacidad: casilla de edad al registrarse y borrado diario de datos viejos`.
