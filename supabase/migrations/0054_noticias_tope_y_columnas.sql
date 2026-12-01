-- Noticias: tope de propuestas dentro de la base y columnas internas fuera del anónimo.
--
-- GATE USUARIO: este fichero NO se aplica solo. Pegarlo en el SQL Editor de Supabase y
-- ejecutarlo a mano, como 0001-0053.
--
-- Spec: docs/superpowers/specs/2026-12-01-noticias-endurecer-design.md
-- Auditoría: docs/auditorias/2026-12-01.md (punto 4 y menores de Noticias).
--
-- POR QUÉ:
-- 1. Tope de 1 propuesta al día, de verdad (punto 4). `proponerNoticia` contaba y luego
--    insertaba: N envíos a la vez del mismo socio pasaban todos la cuenta y mandaban N
--    avisos a la junta. El índice único parcial lo hace atómico: el segundo insert del
--    mismo socio en el mismo día de Madrid choca (código 23505) y la acción lo traduce al
--    mensaje de siempre. CONSECUENCIA ACEPTADA: el tope queda fijo en 1 dentro de la base;
--    subir `PROPUESTAS_POR_DIA` (src/lib/noticias/estados.ts) obliga a cambiar o quitar
--    este índice. Solo afecta a las filas con `propuesta_por` (las crónicas del cron no lo
--    llevan).
-- 2. Columnas internas fuera del alcance de un anónimo (menor). `propuesta_por`,
--    `revisada_por` y `clave_origen` no las necesita la web pública (que además lee con la
--    clave de servicio). Un REVOKE de columna NO anula un GRANT de tabla, por eso se quita
--    el permiso de lectura de la tabla entera a `anon` y se le devuelven solo las columnas
--    públicas. La policy "noticias: publicada visible" usa `estado`, que sigue concedida.
--    A `authenticated` no se le toca: el socio filtra sus propuestas por `propuesta_por`.
--    OJO PARA EL FUTURO: con permisos por columna, una columna NUEVA de `noticias` NO la
--    podrá leer `anon` hasta que una migración la añada a este GRANT, y un `select *`
--    anónimo fallará con 42501. Hoy la web pública lee con la clave de servicio.
--
-- CÓMO DESHACERLO:
--   drop index if exists public.noticias_una_propuesta_al_dia;
--   grant select on public.noticias to anon;
-- (el grant de tabla vuelve a cubrir todas las columnas; los de columna pueden quedarse).

-- ---------------------------------------------------------------------------
-- 1. Índice único: una propuesta por socio y día de Madrid.
-- ---------------------------------------------------------------------------
-- Si ya hubiera dos propuestas del mismo socio el mismo día (justo la carrera que se
-- arregla), el `create unique index` fallaría con un error poco claro. Se avisa antes.
do $$
declare
  v_repetidos integer;
begin
  select count(*) into v_repetidos
    from (
      select n.propuesta_por, (n.created_at at time zone 'Europe/Madrid')::date
        from public.noticias n
       where n.propuesta_por is not null
       group by n.propuesta_por, (n.created_at at time zone 'Europe/Madrid')::date
      having count(*) > 1
    ) t;
  if v_repetidos > 0 then
    raise exception 'Hay % pareja(s) socio+día con más de una propuesta. Borra las sobrantes (descartarlas NO basta: siguen contando) antes de crear el índice.', v_repetidos;
  end if;
end $$;

create unique index if not exists noticias_una_propuesta_al_dia
  on public.noticias (propuesta_por, ((created_at at time zone 'Europe/Madrid')::date))
  where propuesta_por is not null;

-- ---------------------------------------------------------------------------
-- 2. El anónimo solo lee las columnas públicas.
-- ---------------------------------------------------------------------------
revoke select on public.noticias from anon;
grant select (id, slug, estado, origen, titulo, entradilla, cuerpo, imagen_ruta,
              redactado_por, publicada_en, created_at, updated_at)
  on public.noticias to anon;

-- ---------------------------------------------------------------------------
-- Verificación
-- ---------------------------------------------------------------------------
select 'índice noticias_una_propuesta_al_dia (esperado 1)' as comprobacion,
       count(*)::text as valor
  from pg_indexes
 where schemaname = 'public'
   and tablename = 'noticias'
   and indexname = 'noticias_una_propuesta_al_dia'
union all
select 'anon lee propuesta_por (esperado false)',
       has_column_privilege('anon', 'public.noticias', 'propuesta_por', 'select')::text
union all
select 'anon lee revisada_por (esperado false)',
       has_column_privilege('anon', 'public.noticias', 'revisada_por', 'select')::text
union all
select 'anon lee clave_origen (esperado false)',
       has_column_privilege('anon', 'public.noticias', 'clave_origen', 'select')::text
union all
select 'anon lee titulo (esperado true)',
       has_column_privilege('anon', 'public.noticias', 'titulo', 'select')::text
union all
select 'anon lee estado (esperado true)',
       has_column_privilege('anon', 'public.noticias', 'estado', 'select')::text
union all
select 'authenticated lee propuesta_por (esperado true)',
       has_column_privilege('authenticated', 'public.noticias', 'propuesta_por', 'select')::text;
