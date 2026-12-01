# Noticias: endurecer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cerrar los pendientes de Noticias de la auditoría: tope atómico, retirar quitando la foto, columnas internas fuera de `anon`, fotos grandes, socios de baja.

**Architecture:** Migración 0054 (índice único + permisos por columna); cambios en `src/app/club/(vinculado)/noticias/actions.ts`, `src/components/club/noticias/EditorNoticia.tsx` y `src/components/club/noticias/ImagenNoticia.tsx`.

**Tech Stack:** Postgres (Supabase), Next 16 server actions, vitest.

**Spec:** `docs/superpowers/specs/2026-12-01-noticias-endurecer-design.md`

## Global Constraints

- Migraciones según la skill `aplicar-migracion-sql`: idempotente (`if not exists` / `drop … if exists`), columnas cualificadas, bloque de verificación al final; NO se aplica desde aquí.
- Acciones que escriben con `sesionVerificada()`; nada nuevo exportado de un fichero `"use server"` que no sea acción.
- Mensaje del tope, exacto (ya existe): "Ya has propuesto una noticia hoy. Prueba mañana."
- Botón nuevo, exacto: "Retirar y quitar la foto".
- Mensaje de baja, exacto: "Solo los socios en activo pueden proponer noticias."
- Commits en español con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; nunca `git push`.

## Review Focus

1. Dos propuestas a la vez del mismo socio → una entra, la otra devuelve el mensaje del tope y NO deja foto subida ni manda aviso.
2. "Retirar y quitar la foto" sobre una publicada → vuelve a borrador, `imagen_ruta` null y fichero borrado; "Retirar" a secas no toca la foto.
3. Con la 0054 aplicada, la web pública (que lee con el cliente admin) sigue igual, y un `select=propuesta_por` con la clave anónima da error de permisos.
4. Foto que sigue > 900 KB a calidad 0,5 → se encoge a 1200 px y se sube.
5. Ficha con `activo = false` → no puede proponer.

---

### Task 1: Migración 0054 y la acción que choca con el índice

**Files:**
- Create: `supabase/migrations/0054_noticias_tope_y_columnas.sql`
- Modify: `src/app/club/(vinculado)/noticias/actions.ts` (`proponerNoticia`), `src/lib/noticias/estados.ts` (comentario junto a `PROPUESTAS_POR_DIA`)

- [ ] **Step 1:** Escribir la 0054: `create unique index if not exists noticias_una_propuesta_al_dia on public.noticias (propuesta_por, ((created_at at time zone 'Europe/Madrid')::date)) where propuesta_por is not null;` — y `revoke select on public.noticias from anon; grant select (id, slug, estado, origen, titulo, entradilla, cuerpo, imagen_ruta, redactado_por, publicada_en, created_at, updated_at) on public.noticias to anon;`. Verificación final: el índice existe y `has_column_privilege('anon','public.noticias','propuesta_por','select')` es false y `…'titulo'…` es true. Comentario de cabecera con el porqué (auditoría 2026-12-01, puntos 4 y menores) y cómo deshacerlo.
- [ ] **Step 2:** En `proponerNoticia`: después de `sesionVerificada`, leer `players.activo` de `sesion.playerId` con el cliente admin; si no es `true` → error de baja exacto. Mantener la cuenta previa (da el mensaje pronto en el caso normal) y además, si el `insert` falla con `error.code === "23505"`, devolver el mensaje del tope. El insert va ANTES de subir la foto (ya es así): comprobar que en el choque no se sube nada ni se avisa.
- [ ] **Step 3:** Comentario junto a `PROPUESTAS_POR_DIA`: "Si se sube, cambiar o quitar el índice `noticias_una_propuesta_al_dia` (migración 0054), que lo fija en 1 dentro de la base."
- [ ] **Step 4:** `npx tsc --noEmit`, `npx eslint`, `npx vitest run` en verde.
- [ ] **Step 5: Commit** `Noticias: tope de propuestas en la base (0054) y socios de baja no proponen`.

### Task 2: Retirar quitando la foto, caché corta y fotos grandes

**Files:**
- Modify: `src/app/club/(vinculado)/noticias/actions.ts` (`retirarNoticia`, `subirAlBucket`), `src/components/club/noticias/EditorNoticia.tsx`, `src/components/club/noticias/ImagenNoticia.tsx`

**Interfaces:**
- Produces: `retirarNoticia(id: string, quitarFoto?: boolean): Promise<Resultado>` — con `quitarFoto` true, tras retirar borra el fichero (`borrarDelBucket`) y pone `imagen_ruta` a null (solo si sigue siendo la misma ruta).

- [ ] **Step 1:** `subirAlBucket`: `upload(ruta, foto, { contentType: foto.type, cacheControl: "300" })`. Mismo en la subida de la foto del editor si usa otra ruta de código.
- [ ] **Step 2:** `retirarNoticia(id, quitarFoto = false)`: llama a `cambiarEstado(id, "retirar")`; si va bien y `quitarFoto`, lee `imagen_ruta`, la pone a null con `.eq("id", id).eq("imagen_ruta", ruta)` y borra el fichero. Comentario con el caso del menor sin permiso.
- [ ] **Step 3:** `EditorNoticia`: si la noticia está publicada y tiene foto, junto a "Retirar" un segundo botón "Retirar y quitar la foto" que llama a `retirarNoticia(id, true)`.
- [ ] **Step 4:** `ImagenNoticia.encogerImagen`: si tras el bucle de calidades el blob sigue > `PESO_OBJETIVO`, redibujar a 1200 px de lado mayor y codificar a 0,7; si aun así pasa, devolver ese (el servidor dirá que pesa demasiado).
- [ ] **Step 5:** `npx tsc --noEmit`, `npx eslint`, `npx vitest run`, `npx next build` en verde.
- [ ] **Step 6: Commit** `Noticias: retirar quitando la foto, cache corta y fotos grandes que se encogen`.
