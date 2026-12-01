-- Noticias del club: tablas, RLS y bucket de imágenes.
--
-- GATE USUARIO: este fichero NO se aplica solo. Pegarlo en el SQL Editor de Supabase y
-- ejecutarlo a mano, como 0001-0052.
--
-- Spec: docs/superpowers/specs/2026-12-01-noticias-design.md (sección "Datos").
--
-- QUÉ GUARDA:
-- - `noticias`: la noticia (borrador, publicada o descartada). `origen` dice de dónde
--   sale (Interclubs, torneo del club o propuesta de un socio) y `clave_origen` evita
--   crear dos veces la de un mismo hecho. `slug` es nulo hasta publicar.
-- - `noticias_origen`: los datos crudos con los que se redactó (solo la junta los ve).
-- - bucket `noticias`: la imagen de cada noticia, pública para que la lea la web.
--
-- PERMISOS: aquí solo hay `select`. NO hay policies de insert/update/delete, ni en las
-- tablas ni en `storage.objects`, a propósito: escribe el servidor con la clave de
-- servicio (que salta RLS) después de comprobar quién lo pide.
--
-- CÓMO REVERTIRLO: `drop table public.noticias_origen; drop table public.noticias;`
-- y borrar el bucket `noticias` (vaciarlo antes desde Storage). Solo se pierden las noticias.

create table if not exists public.noticias (
  id uuid primary key default gen_random_uuid(),
  slug text unique,
  estado text not null default 'borrador'
    check (estado in ('borrador', 'publicada', 'descartada')),
  origen text not null
    check (origen in ('interclubs', 'torneo_club', 'propuesta')),
  clave_origen text unique,
  titulo text not null,
  entradilla text not null,
  cuerpo text not null,
  imagen_ruta text,
  redactado_por text not null
    check (redactado_por in ('ia', 'plantilla', 'persona')),
  propuesta_por uuid references public.profiles(id) on delete set null,
  revisada_por uuid references public.profiles(id) on delete set null,
  publicada_en timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists noticias_estado_publicada
  on public.noticias (estado, publicada_en desc);
create index if not exists noticias_propuesta_por_creada
  on public.noticias (propuesta_por, created_at);

create table if not exists public.noticias_origen (
  noticia_id uuid primary key references public.noticias(id) on delete cascade,
  datos jsonb not null
);

-- ---------------------------------------------------------------------------
-- RLS: solo lectura. Las policies se SUMAN.
-- ---------------------------------------------------------------------------
alter table public.noticias enable row level security;
alter table public.noticias_origen enable row level security;

-- La web pública lee las publicadas, sin sesión.
drop policy if exists "noticias: publicada visible" on public.noticias;
create policy "noticias: publicada visible" on public.noticias
  for select to anon, authenticated
  using (noticias.estado = 'publicada');

-- La junta lee todo (borradores y descartadas incluidas).
drop policy if exists "noticias: junta lee todo" on public.noticias;
create policy "noticias: junta lee todo" on public.noticias
  for select to authenticated
  using (public.es_junta());

-- Quien propuso una noticia ve la suya, aunque aún sea borrador.
drop policy if exists "noticias: autor lee las suyas" on public.noticias;
create policy "noticias: autor lee las suyas" on public.noticias
  for select to authenticated
  using (noticias.propuesta_por = auth.uid());

-- Los datos de origen, solo la junta.
drop policy if exists "noticias_origen: junta lee" on public.noticias_origen;
create policy "noticias_origen: junta lee" on public.noticias_origen
  for select to authenticated
  using (public.es_junta());

-- ---------------------------------------------------------------------------
-- Bucket de imágenes: público (1 MB, jpeg/png/webp). Sin policies de escritura.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('noticias', 'noticias', true, 1048576,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Verificación
-- ---------------------------------------------------------------------------
select 'tablas con RLS (esperado 2)' as comprobacion,
       count(*)::text as valor
  from pg_class
 where oid in ('public.noticias'::regclass, 'public.noticias_origen'::regclass)
   and relrowsecurity
union all
select 'policies de noticias y noticias_origen (esperado 4)',
       count(*)::text
  from pg_policies
 where schemaname = 'public' and tablename in ('noticias', 'noticias_origen')
union all
select 'bucket noticias público (esperado 1)',
       count(*)::text
  from storage.buckets
 where id = 'noticias' and public;
