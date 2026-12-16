-- Quién y cuándo da de baja a un socio: dos columnas nuevas en `players`.
--
-- GATE USUARIO: este fichero NO se aplica solo. Pegarlo en el SQL Editor de Supabase y
-- ejecutarlo a mano, como 0001-0064.
--
-- POR QUÉ: el 2026-12-16 aparecieron 3 socios dados de baja y nadie sabía quién lo había
-- hecho; la app no guardaba ni quién ni cuándo. `cambiarActivoSocio` empezará a escribir
-- estas dos columnas al dar de baja (y a limpiarlas al reactivar).
--
-- QUÉ GUARDA:
-- - `baja_en`: cuándo se dio de baja. Nulo si el socio está activo o si la baja es anterior
--   a esta migración (no se sabe el momento).
-- - `baja_por`: el perfil (profiles.id) que la hizo. Nulo si no se sabe quién, o si esa
--   cuenta se borró después (on delete set null: la baja se conserva igualmente).
--
-- PERMISOS: no hay cambios de RLS. `players` ya tiene sus policies y estas columnas
-- no añaden ni quitan acceso.
--
-- CÓMO REVERTIRLO: `alter table public.players drop column baja_por, drop column baja_en;`
-- Solo se pierde el registro de quién y cuándo; el campo `activo` no cambia.

alter table public.players add column if not exists baja_en timestamptz;

alter table public.players add column if not exists baja_por uuid
  references public.profiles(id) on delete set null;

-- ---------------------------------------------------------------------------
-- Verificación
-- ---------------------------------------------------------------------------
select 'columnas nuevas (esperado 2)' as comprobacion,
       count(*)::text as valor
  from information_schema.columns
 where table_schema = 'public'
   and table_name = 'players'
   and column_name in ('baja_en', 'baja_por');
