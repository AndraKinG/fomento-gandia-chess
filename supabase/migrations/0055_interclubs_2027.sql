-- Interclubs 2027: equipos de prueba, temporada con id del calendario FACV, blindaje de
-- convocatorias completo y un coche por conductor y evento.
--
-- GATE USUARIO: este fichero NO se aplica solo. Pegarlo en el SQL Editor de Supabase y
-- ejecutarlo a mano, como 0001-0054. Se puede ejecutar dos veces sin romper nada.
--
-- Spec: docs/superpowers/specs/2026-12-03-interclubs-2027-design.md
-- Plan: docs/superpowers/plans/2026-12-03-interclubs-2027.md (Task 1)
--
-- POR QUÉ:
-- 1. `teams.de_prueba` (spec, punto 18). El ensayo general se hace EN LA APP REAL con un
--    equipo de prueba. Sus jornadas solo las ven las fichas de prueba y los admins, y
--    quedan fuera de Inicio, disponibilidad, "¿Puedes jugar?", recordatorio, crónica y
--    sincronizaciones. Mismo patrón que `players.de_prueba` (0040). `not null default
--    false`: todos los equipos que ya existen son de verdad.
-- 2. `seasons.calendario_id_facv` y `seasons.inicio` (spec, puntos 8 y 9). El id del
--    calendario FACV hoy vive en código (`src/lib/import/facv-config.ts`) y cambiarlo
--    obliga a desplegar. La FACV publica el calendario el 4-ene y la primera jornada es
--    el 9-ene: guardándolo en la temporada (editable desde Admin) no hace falta desplegar.
--    `inicio` es la fecha desde la que se aceptan jornadas: la sincronización rechaza las
--    anteriores, para que un id viejo no meta las jornadas de 2026 en la temporada 2027.
--    Las dos son NULLABLE: las temporadas viejas no las tienen y el código debe tratarlo
--    como "sin dato" (no como 0 ni como una fecha inventada).
-- 3. Blindaje de convocatorias completo (spec, punto 5). La 0007 vigilaba `lineups` solo
--    en UPDATE y DELETE: un capitán podía INSERTAR por REST una convocatoria ya
--    'publicada' (o hacer un upsert con estado 'publicada') sin pasar por el validador.
--    Y la 0027 congelaba los tableros solo de jornadas JUGADAS: con la convocatoria
--    publicada (antes de jugar), el capitán podía cambiar por REST quién juega cada
--    tablero sin pasar por el validador y sin que nadie recibiera aviso. Ahora:
--    - `blindar_lineups()` actúa también BEFORE INSERT y rechaza insertar con estado
--      distinto de 'borrador'. Todo lo de la 0007 se mantiene: jornada jugada congelada
--      (ahora también al insertar) y la transición borrador -> publicada solo por el
--      servidor.
--    - `blindar_lineups()` rechaza también BORRAR una convocatoria 'publicada'. Antes un
--      capitán podía borrarla entera por REST (con sus tableros en cascada) y los
--      convocados se quedaban sin convocatoria y sin aviso. La app la retira con
--      `despublicarConvocatoria` (clave de servicio), que no se ve afectada. Ojo: borrar
--      una jornada, un equipo o una temporada arrastra sus convocatorias en cascada y
--      pasa por este trigger; hoy esos borrados los hace Admin con la clave de servicio.
--    - `blindar_lineup_boards()` rechaza además INSERT/UPDATE/DELETE de tableros cuya
--      convocatoria esté 'publicada' (mira la convocatoria vieja y la nueva en un UPDATE,
--      por si alguien intenta mover un tablero de una a otra). Todo lo de la 0027 se
--      mantiene: jornada jugada congelada (ahora mirando también la fila vieja, no solo la
--      nueva, igual que con la publicada).
--    - La jornada jugada se mira ahora en la fila vieja Y en la nueva en las dos funciones:
--      con solo la nueva, cambiar el `match_id` (o el `lineup_id`) a otra jornada sin
--      jugar sacaba la fila de la congelación.
--    Las dos siguen dejando pasar al service_role exactamente igual que en 0007/0027
--    (`current_setting('role', true) = 'service_role'`): las acciones del servidor
--    escriben con la clave de servicio DESPUÉS de sus comprobaciones (publicar,
--    despublicar, resultados, sync FACV, script de ensayo). Editar un borrador con la
--    sesión del capitán (`guardarBorrador`) sigue funcionando: inserta con estado
--    'borrador' y toca tableros de una convocatoria en borrador.
--    Borrar una convocatoria que se puede borrar (borrador, o cualquiera con la clave de
--    servicio, también vía su jornada) sigue arrastrando sus tableros: el
--    borrado en cascada llega a los tableros cuando la convocatoria ya no existe, así que
--    el trigger de tableros no la encuentra y no bloquea.
--    LIMPIEZAS A MANO: el SQL Editor de Supabase corre como `postgres`, NO como
--    service_role, así que tocar a mano una convocatoria publicada o sus tableros ahora
--    falla con el mensaje del blindaje. Hay que hacerlo dentro de una transacción con
--    `begin; set local role service_role; ... commit;` (como la limpieza de la 0020).
-- 4. Un coche por conductor y evento (spec, punto 16). Un doble clic en "Ofrecer coche"
--    creaba dos coches del mismo conductor para el mismo torneo. Con un índice único
--    parcial (uno para torneos y otro para jornadas, igual que `car_seats` en la 0010) el
--    segundo insert choca con 23505 y la acción lo traduce a un mensaje claro.
-- 5. Una sola temporada activa y nombres de temporada sin repetir (revisión de la tarea
--    4a). Todo el código lee "la activa" con `maybeSingle()`: con dos activas esa lectura
--    falla y los importadores (cron incluido) se paran. "Abrir temporada nueva" desactiva
--    y crea en dos llamadas, así que dos clics a la vez podían dejar dos activas. Y dos
--    temporadas con el mismo nombre no se distinguen en el selector de las pantallas de
--    consulta. Ahora lo garantiza la base:
--    - `seasons_una_activa`: índice único parcial sobre una constante, solo en las filas
--      activas — a lo sumo UNA fila puede tener `activa = true`.
--    - `seasons_nombre_unico`: índice único sobre `lower(nombre)` (sin mirar mayúsculas).
--    Las acciones traducen el 23505 de cualquiera de los dos a un mensaje claro. Antes de
--    crearlos se comprueba que los datos ya los cumplen y, si no, se para con un mensaje
--    que dice qué temporadas sobran.
--
-- CÓMO DESHACERLO:
--   drop index if exists public.seasons_una_activa;
--   drop index if exists public.seasons_nombre_unico;
--   drop index if exists public.cars_un_coche_por_torneo;
--   drop index if exists public.cars_un_coche_por_jornada;
--   -- Blindaje: volver a ejecutar ENTERO el bloque `create or replace function
--   -- public.blindar_lineups()` + `drop trigger` + `create trigger` de la 0007 (deja el
--   -- trigger en `before update or delete` y quita también el rechazo a borrar una
--   -- convocatoria publicada) y el bloque `create or replace function
--   -- public.blindar_lineup_boards()` + trigger de la 0027.
--   -- Columnas (DESTRUCTIVO: se pierde lo que se haya guardado en ellas):
--   alter table public.teams drop column if exists de_prueba;
--   alter table public.seasons drop column if exists calendario_id_facv;
--   alter table public.seasons drop column if exists inicio;

-- ---------------------------------------------------------------------------
-- 1. Equipos de prueba
-- ---------------------------------------------------------------------------
alter table public.teams add column if not exists de_prueba boolean not null default false;

-- ---------------------------------------------------------------------------
-- 2. Temporada con el id del calendario FACV y fecha de inicio
-- ---------------------------------------------------------------------------
alter table public.seasons add column if not exists calendario_id_facv integer;
alter table public.seasons add column if not exists inicio date;

-- ---------------------------------------------------------------------------
-- 5. Una sola temporada activa y nombres sin repetir (ver punto 5 de la cabecera)
-- ---------------------------------------------------------------------------
-- Si los datos de hoy ya no lo cumplen, el `create unique index` fallaría con un error
-- poco claro. Se avisa antes, diciendo cuáles, para arreglarlo a mano y volver a ejecutar.
do $$
declare
  v_activas integer;
  v_detalle text;
begin
  select count(*), string_agg(s.nombre || ' (' || s.id::text || ')', '; ')
    into v_activas, v_detalle
    from public.seasons s
   where s.activa;
  if v_activas > 1 then
    raise exception 'Hay % temporadas activas a la vez: %. Deja activa solo una (update public.seasons set activa = false where id = ...) antes de crear el índice.', v_activas, v_detalle;
  end if;
end $$;

do $$
declare
  v_repetidos integer;
  v_detalle text;
begin
  select count(*), string_agg(t.clave, '; ')
    into v_repetidos, v_detalle
    from (
      select lower(s.nombre) || ' (' || count(*)::text || ' temporadas)' as clave
        from public.seasons s
       group by lower(s.nombre)
      having count(*) > 1
    ) t;
  if v_repetidos > 0 then
    raise exception 'Hay % nombre(s) de temporada repetidos (sin mirar mayúsculas): %. Renombra las sobrantes antes de crear el índice.', v_repetidos, v_detalle;
  end if;
end $$;

create unique index if not exists seasons_una_activa
  on public.seasons ((true))
  where activa;

create unique index if not exists seasons_nombre_unico
  on public.seasons (lower(nombre));

-- ---------------------------------------------------------------------------
-- 3a. Blindaje de `lineups`: ahora también al insertar
-- ---------------------------------------------------------------------------
-- Igual que la 0007, con estos cambios:
--  - La jornada jugada se mira en la fila VIEJA (UPDATE/DELETE, como la 0007) y además en
--    la NUEVA (INSERT/UPDATE). Mirar solo la nueva dejaría escapar de la congelación una
--    convocatoria jugada cambiándole el `match_id` a una jornada sin jugar; mirar solo la
--    vieja no serviría en INSERT (no hay fila vieja).
--  - En INSERT, solo se acepta estado 'borrador'. Esto cubre también el upsert: Postgres
--    dispara el BEFORE INSERT antes de mirar el conflicto, así que un upsert con estado
--    'publicada' choca aquí aunque la fila ya exista.
--  - En DELETE, una convocatoria 'publicada' no se borra.
create or replace function public.blindar_lineups()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  encuentro_jugado boolean := false;
begin
  -- El service_role (backend, tras validar) se salta el blindaje por completo: es la
  -- única vía autorizada a publicar/despublicar/tocar una convocatoria jugada (p. ej.
  -- correcciones administrativas puntuales). Mismo bypass que 0007 y 0027.
  if current_setting('role', true) = 'service_role' then
    return coalesce(new, old);
  end if;

  -- Fila vieja (UPDATE/DELETE) y fila nueva (INSERT/UPDATE): ver el comentario de arriba.
  if TG_OP in ('UPDATE', 'DELETE') then
    select exists (
      select 1 from public.matches m
       where m.id = old.match_id
         and m.estado = 'jugado'
    ) into encuentro_jugado;
  end if;

  if not encuentro_jugado and TG_OP in ('INSERT', 'UPDATE') then
    select exists (
      select 1 from public.matches m
       where m.id = new.match_id
         and m.estado = 'jugado'
    ) into encuentro_jugado;
  end if;

  if encuentro_jugado then
    raise exception
      'El encuentro ya está jugado: la convocatoria es el registro histórico de lo realmente alineado y no se puede modificar ni eliminar directamente.';
  end if;

  if TG_OP = 'INSERT' and new.estado is distinct from 'borrador' then
    raise exception
      'Una convocatoria nueva solo puede nacer como borrador: la publicación se hace a través del validador del servidor (publicarConvocatoria).';
  end if;

  if TG_OP = 'UPDATE' and old.estado = 'borrador' and new.estado = 'publicada' then
    raise exception
      'La publicación de una convocatoria debe hacerse a través del validador del servidor (publicarConvocatoria), no con un UPDATE directo.';
  end if;

  if TG_OP = 'DELETE' and old.estado = 'publicada' then
    raise exception
      'Una convocatoria publicada no se borra directamente: se retira desde la app (despublicarConvocatoria), que avisa a los convocados.';
  end if;

  return coalesce(new, old);
end;
$$;

drop trigger if exists blindaje_lineups on public.lineups;
create trigger blindaje_lineups
  before insert or update or delete on public.lineups
  for each row execute function public.blindar_lineups();

-- ---------------------------------------------------------------------------
-- 3b. Blindaje de `lineup_boards`: ahora también con la convocatoria publicada
-- ---------------------------------------------------------------------------
-- Igual que la 0027 (jornada jugada congelada) y además: ningún tablero de una
-- convocatoria 'publicada' se inserta, cambia ni borra fuera del servidor. Para
-- cambiarla, el capitán la despublica (acción del servidor) y edita el borrador.
-- En un UPDATE se miran la convocatoria vieja y la nueva, tanto para "jornada jugada"
-- como para "publicada": mover un tablero de una convocatoria congelada a otra libre (o
-- al revés) también cuenta como tocar la congelada.
create or replace function public.blindar_lineup_boards()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  encuentro_jugado boolean := false;
  convocatoria_publicada boolean := false;
begin
  -- Mismo bypass que 0007: el backend ya ha validado antes de escribir con la
  -- clave de servicio (p. ej. una corrección administrativa puntual).
  if current_setting('role', true) = 'service_role' then
    return coalesce(new, old);
  end if;

  if TG_OP in ('UPDATE', 'DELETE') then
    select exists (
      select 1 from public.lineups l
        join public.matches m on m.id = l.match_id
       where l.id = old.lineup_id
         and m.estado = 'jugado'
    ) into encuentro_jugado;
  end if;

  if not encuentro_jugado and TG_OP in ('INSERT', 'UPDATE') then
    select exists (
      select 1 from public.lineups l
        join public.matches m on m.id = l.match_id
       where l.id = new.lineup_id
         and m.estado = 'jugado'
    ) into encuentro_jugado;
  end if;

  if encuentro_jugado then
    raise exception
      'El encuentro ya está jugado: los tableros de la convocatoria son registro histórico de lo realmente alineado y no se pueden modificar ni eliminar directamente.';
  end if;

  if TG_OP in ('UPDATE', 'DELETE') then
    select exists (
      select 1 from public.lineups l
       where l.id = old.lineup_id
         and l.estado = 'publicada'
    ) into convocatoria_publicada;
  end if;

  if not convocatoria_publicada and TG_OP in ('INSERT', 'UPDATE') then
    select exists (
      select 1 from public.lineups l
       where l.id = new.lineup_id
         and l.estado = 'publicada'
    ) into convocatoria_publicada;
  end if;

  if convocatoria_publicada then
    raise exception
      'La convocatoria está publicada: sus tableros no se cambian directamente. Despublícala desde la app, corrige el borrador y vuelve a publicarla.';
  end if;

  return coalesce(new, old);
end;
$$;

drop trigger if exists blindaje_lineup_boards on public.lineup_boards;
create trigger blindaje_lineup_boards
  before insert or update or delete on public.lineup_boards
  for each row execute function public.blindar_lineup_boards();

-- ---------------------------------------------------------------------------
-- 4. Coches: uno por conductor y torneo, y uno por conductor y jornada
-- ---------------------------------------------------------------------------
-- Si ya hubiera dos coches del mismo conductor para el mismo evento (justo el doble clic
-- que se arregla), el `create unique index` fallaría con un error poco claro. Se avisa
-- antes, diciendo cuántos y de quién, para borrar el sobrante (sus pasajeros caen con él
-- en cascada: mirar antes cuál de los dos tiene gente).
do $$
declare
  v_repetidos integer;
  v_detalle text;
begin
  select count(*), string_agg(t.clave, '; ')
    into v_repetidos, v_detalle
    from (
      select 'torneo ' || c.tournament_id::text || ' / conductor ' || c.conductor_id::text
             || ' (' || count(*)::text || ' coches)' as clave
        from public.cars c
       where c.tournament_id is not null
       group by c.tournament_id, c.conductor_id
      having count(*) > 1
      union all
      select 'jornada ' || c.match_id::text || ' / conductor ' || c.conductor_id::text
             || ' (' || count(*)::text || ' coches)'
        from public.cars c
       where c.match_id is not null
       group by c.match_id, c.conductor_id
      having count(*) > 1
    ) t;
  if v_repetidos > 0 then
    raise exception 'Hay % pareja(s) evento+conductor con más de un coche: %. Borra los coches sobrantes antes de crear los índices.', v_repetidos, v_detalle;
  end if;
end $$;

create unique index if not exists cars_un_coche_por_torneo
  on public.cars (tournament_id, conductor_id)
  where tournament_id is not null;

create unique index if not exists cars_un_coche_por_jornada
  on public.cars (match_id, conductor_id)
  where match_id is not null;

-- ---------------------------------------------------------------------------
-- Verificación
-- ---------------------------------------------------------------------------
select 'teams.de_prueba boolean not null default false (esperado 1)' as comprobacion,
       count(*)::text as valor
  from information_schema.columns
 where table_schema = 'public' and table_name = 'teams' and column_name = 'de_prueba'
   and data_type = 'boolean' and is_nullable = 'NO' and column_default = 'false'
union all
select 'seasons.calendario_id_facv integer (esperado 1)', count(*)::text
  from information_schema.columns
 where table_schema = 'public' and table_name = 'seasons'
   and column_name = 'calendario_id_facv' and data_type = 'integer'
union all
select 'seasons.inicio date (esperado 1)', count(*)::text
  from information_schema.columns
 where table_schema = 'public' and table_name = 'seasons'
   and column_name = 'inicio' and data_type = 'date'
union all
-- tgtype: bit 1 = ROW, 2 = BEFORE, 4 = INSERT, 8 = DELETE, 16 = UPDATE. tgenabled 'D' = desactivado.
select 'trigger blindaje_lineups activo, before, por fila, en insert, update y delete (esperado 1)', count(*)::text
  from pg_trigger t
 where t.tgrelid = 'public.lineups'::regclass
   and t.tgname = 'blindaje_lineups'
   and not t.tgisinternal
   and t.tgenabled <> 'D'
   and (t.tgtype & 3) = 3
   and (t.tgtype & 4) <> 0 and (t.tgtype & 8) <> 0 and (t.tgtype & 16) <> 0
union all
select 'trigger blindaje_lineup_boards activo, before, por fila, en insert, update y delete (esperado 1)', count(*)::text
  from pg_trigger t
 where t.tgrelid = 'public.lineup_boards'::regclass
   and t.tgname = 'blindaje_lineup_boards'
   and not t.tgisinternal
   and t.tgenabled <> 'D'
   and (t.tgtype & 3) = 3
   and (t.tgtype & 4) <> 0 and (t.tgtype & 8) <> 0 and (t.tgtype & 16) <> 0
union all
select 'blindar_lineups rechaza insertar publicada (esperado true)',
       (pg_get_functiondef('public.blindar_lineups()'::regprocedure)
          like '%TG_OP = ''INSERT'' and new.estado is distinct from ''borrador''%')::text
union all
select 'blindar_lineups rechaza borrar publicada (esperado true)',
       (pg_get_functiondef('public.blindar_lineups()'::regprocedure)
          like '%TG_OP = ''DELETE'' and old.estado = ''publicada''%')::text
union all
select 'blindar_lineups mira la jornada jugada en la fila vieja y la nueva (esperado true)',
       (pg_get_functiondef('public.blindar_lineups()'::regprocedure) like '%m.id = old.match_id%'
        and pg_get_functiondef('public.blindar_lineups()'::regprocedure) like '%m.id = new.match_id%')::text
union all
select 'blindar_lineup_boards mira la jornada jugada en la fila vieja (esperado true)',
       (pg_get_functiondef('public.blindar_lineup_boards()'::regprocedure)
          like '%l.id = old.lineup_id%and m.estado = ''jugado''%')::text
union all
select 'blindar_lineup_boards mira convocatoria publicada (esperado true)',
       (pg_get_functiondef('public.blindar_lineup_boards()'::regprocedure)
          like '%l.estado = ''publicada''%')::text
union all
select 'índices únicos de temporadas: una activa y nombre sin repetir (esperado 2)', count(*)::text
  from pg_indexes
 where schemaname = 'public'
   and tablename = 'seasons'
   and indexname in ('seasons_una_activa', 'seasons_nombre_unico')
   and indexdef ilike 'create unique index%'
union all
select 'índices únicos de coches (esperado 2)', count(*)::text
  from pg_indexes
 where schemaname = 'public'
   and tablename = 'cars'
   and indexname in ('cars_un_coche_por_torneo', 'cars_un_coche_por_jornada')
   and indexdef ilike 'create unique index%';
