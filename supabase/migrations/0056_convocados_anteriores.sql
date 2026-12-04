-- Convocatorias: quién estaba en la última versión PUBLICADA, para avisar a quien sale.
--
-- GATE USUARIO: este fichero NO se aplica solo. Pegarlo en el SQL Editor de Supabase y
-- ejecutarlo a mano, como 0001-0055. Se puede ejecutar dos veces sin romper nada.
--
-- POR QUÉ:
-- 1. `lineups.convocados_anteriores uuid[]` (nullable). En el ensayo del Interclubs se vio
--    que a quien se quita de una convocatoria nunca le llega "Ya no estás convocado". Desde
--    la 0055 una convocatoria publicada no se edita: se despublica (vuelve a borrador y
--    avisa a todos "Convocatoria retirada…"), se edita el borrador y se publica otra vez.
--    Al publicar, la app ya no sabía quién estaba en la versión publicada anterior, así
--    que no podía distinguir a quien sale. Ahora `despublicarConvocatoria` guarda aquí los
--    `player_id` de los tableros publicados en ese momento, y `publicarConvocatoria`, al
--    volver a publicar, avisa "Ya no estás convocado" a los que estaban y ya no están, y
--    la deja otra vez a `null`. `null` = no hay versión anterior que comparar (primera
--    publicación, o ya se usó): no se avisa a nadie de "ya no".
-- 2. `blindar_lineups()` protege la columna. La escribe SOLO el servidor (clave de
--    servicio). Si un capitán pudiera ponerla por REST, al publicar la app mandaría "Ya
--    no estás convocado" a socios que nunca estuvieron convocados. Fuera del service_role:
--    - INSERT con `convocados_anteriores` no nulo → rechazado;
--    - UPDATE que la cambie (`is distinct from`) → rechazado.
--    Todo lo demás de la función es IDÉNTICO a la 0055 (se copia entera porque `create or
--    replace` la sustituye completa). El trigger no cambia (sigue en before insert or
--    update or delete), pero se vuelve a crear igual que en la 0055 por si acaso.
--    `guardarBorrador` (sesión del capitán) inserta la convocatoria sin esta columna
--    (nace `null`) y no hace UPDATE de `lineups`, así que sigue funcionando.
--
-- CÓMO DESHACERLO:
--   -- Blindaje: volver a ejecutar ENTERO el bloque `create or replace function
--   -- public.blindar_lineups()` + `drop trigger` + `create trigger` de la 0055 (punto 3a).
--   -- Columna (DESTRUCTIVO, pero solo se pierde a quién avisar en la próxima
--   -- publicación de las convocatorias despublicadas en ese momento):
--   alter table public.lineups drop column if exists convocados_anteriores;
--   -- La app sigue funcionando sin la columna (se salta el aviso "Ya no estás convocado").

-- ---------------------------------------------------------------------------
-- 1. Columna
-- ---------------------------------------------------------------------------
alter table public.lineups add column if not exists convocados_anteriores uuid[];

-- ---------------------------------------------------------------------------
-- 2. Blindaje de `lineups`: la 0055 + `convocados_anteriores` solo desde el servidor
-- ---------------------------------------------------------------------------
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

  -- 0056: quién estaba en la última versión publicada lo escribe solo el servidor
  -- (despublicarConvocatoria). Ver el punto 2 de la cabecera.
  if TG_OP = 'INSERT' and new.convocados_anteriores is not null then
    raise exception
      'convocados_anteriores solo lo escribe el servidor (despublicarConvocatoria): una convocatoria nueva nace sin él.';
  end if;

  if TG_OP = 'UPDATE' and new.convocados_anteriores is distinct from old.convocados_anteriores then
    raise exception
      'convocados_anteriores solo lo escribe el servidor (despublicarConvocatoria/publicarConvocatoria), no con un UPDATE directo.';
  end if;

  return coalesce(new, old);
end;
$$;

drop trigger if exists blindaje_lineups on public.lineups;
create trigger blindaje_lineups
  before insert or update or delete on public.lineups
  for each row execute function public.blindar_lineups();

-- ---------------------------------------------------------------------------
-- Verificación
-- ---------------------------------------------------------------------------
select 'lineups.convocados_anteriores uuid[] nullable (esperado 1)' as comprobacion,
       count(*)::text as valor
  from information_schema.columns
 where table_schema = 'public' and table_name = 'lineups'
   and column_name = 'convocados_anteriores'
   and data_type = 'ARRAY' and udt_name = '_uuid' and is_nullable = 'YES'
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
select 'blindar_lineups rechaza insertar con convocados_anteriores (esperado true)',
       (pg_get_functiondef('public.blindar_lineups()'::regprocedure)
          like '%TG_OP = ''INSERT'' and new.convocados_anteriores is not null%')::text
union all
select 'blindar_lineups rechaza cambiar convocados_anteriores (esperado true)',
       (pg_get_functiondef('public.blindar_lineups()'::regprocedure)
          like '%new.convocados_anteriores is distinct from old.convocados_anteriores%')::text
union all
select 'blindar_lineups conserva lo de la 0055: insertar publicada, borrar publicada, fila vieja y nueva (esperado true)',
       (pg_get_functiondef('public.blindar_lineups()'::regprocedure)
          like '%TG_OP = ''INSERT'' and new.estado is distinct from ''borrador''%'
        and pg_get_functiondef('public.blindar_lineups()'::regprocedure)
          like '%TG_OP = ''DELETE'' and old.estado = ''publicada''%'
        and pg_get_functiondef('public.blindar_lineups()'::regprocedure) like '%m.id = old.match_id%'
        and pg_get_functiondef('public.blindar_lineups()'::regprocedure) like '%m.id = new.match_id%')::text;
