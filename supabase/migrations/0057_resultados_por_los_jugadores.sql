-- Torneos del club: los jugadores apuntan su resultado (propuesta + firma) en club_pairings.
--
-- GATE USUARIO: este fichero NO se aplica solo. Pegarlo en el SQL Editor de Supabase y
-- ejecutarlo a mano, como 0001-0056. Se puede ejecutar dos veces sin romper nada.
--
-- POR QUÉ:
-- 1. Seis columnas nuevas en `public.club_pairings`, todas nullable:
--    - `resultado_propuesto` ('1' | '0.5' | '0'): lo que uno de los dos jugadores dice que
--      pasó, a la espera de que el rival lo confirme. NO es el resultado: hasta que se
--      confirma, `resultado` sigue vacío y la clasificación no se mueve.
--    - `propuesto_por` / `propuesto_en`: quién lo propuso y cuándo.
--    - `firma` ('rival' | 'solo' | 'junta' | 'app'): cómo se dio por bueno el resultado
--      (lo confirmó el rival, lo dio por bueno uno solo, lo puso la junta, o salió de la
--      partida jugada en la app).
--    - `firmado_por` / `firmado_en`: quién lo dio por bueno y cuándo.
--    Los checks van dentro de `add column if not exists`, así que son idempotentes por la
--    propia columna.
-- 2. `blindar_resultado_de_jugadores()` + trigger `before insert or update`. La propuesta y
--    la firma las escribe SOLO el servidor (service_role), tras comprobar quién es quién.
--    Si un socio pudiera escribirlas por REST, podría firmarse un resultado que nadie
--    confirmó. Orden dentro del trigger, y importa:
--    a) Blindaje: fuera del service_role, INSERT con cualquiera de las seis no nulas, o
--       UPDATE que cambie cualquiera (`is distinct from`) → rechazado.
--    b) Con `resultado` de verdad ya no queda propuesta (se limpian las tres de propuesta).
--    c) Si `resultado` cambia sin firma nueva (`firmado_en` igual), la firma anterior ya no
--       vale: se limpian las tres de firma ("nadie lo firmó"). Así, cuando la junta o el
--       árbitro corrige un resultado por la vía de siempre, no queda una firma vieja
--       avalando otro valor.
--    El blindaje va ANTES de limpiar: si fuera al revés, un socio podría "borrar" una firma
--    cambiando `resultado` y el trigger lo daría por bueno.
--    `blindaje_emparejamiento_interno` (0015) NO se toca: sigue siendo otro trigger.
--
-- CÓMO DESHACERLO:
--   drop trigger if exists blindaje_resultado_de_jugadores on public.club_pairings;
--   drop function if exists public.blindar_resultado_de_jugadores();
--   -- Columnas (DESTRUCTIVO: se pierden propuestas pendientes y quién firmó cada resultado;
--   -- los resultados en sí no se tocan):
--   alter table public.club_pairings
--     drop column if exists resultado_propuesto, drop column if exists propuesto_por,
--     drop column if exists propuesto_en, drop column if exists firma,
--     drop column if exists firmado_por, drop column if exists firmado_en;

-- ---------------------------------------------------------------------------
-- 1. Columnas
-- ---------------------------------------------------------------------------
alter table public.club_pairings
  add column if not exists resultado_propuesto text
    check (resultado_propuesto is null or resultado_propuesto in ('1', '0.5', '0'));
alter table public.club_pairings
  add column if not exists propuesto_por uuid references public.players(id) on delete set null;
alter table public.club_pairings
  add column if not exists propuesto_en timestamptz;
alter table public.club_pairings
  add column if not exists firma text
    check (firma is null or firma in ('rival', 'solo', 'junta', 'app'));
alter table public.club_pairings
  add column if not exists firmado_por uuid references public.players(id) on delete set null;
alter table public.club_pairings
  add column if not exists firmado_en timestamptz;

-- ---------------------------------------------------------------------------
-- 2. Blindaje y limpieza
-- ---------------------------------------------------------------------------
create or replace function public.blindar_resultado_de_jugadores()
returns trigger language plpgsql security definer set search_path = public as $$
begin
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
end;
$$;

drop trigger if exists blindaje_resultado_de_jugadores on public.club_pairings;
create trigger blindaje_resultado_de_jugadores
  before insert or update on public.club_pairings
  for each row execute function public.blindar_resultado_de_jugadores();

-- ---------------------------------------------------------------------------
-- Verificación
-- ---------------------------------------------------------------------------
select 'club_pairings: las seis columnas nuevas (esperado 6)' as comprobacion,
       count(*)::text as valor
  from information_schema.columns
 where table_schema = 'public' and table_name = 'club_pairings'
   and column_name in ('resultado_propuesto', 'propuesto_por', 'propuesto_en',
                       'firma', 'firmado_por', 'firmado_en')
union all
select 'check de resultado_propuesto (esperado si)',
       case when count(*) >= 1 then 'si' else 'NO - REVISAR' end
  from pg_constraint c
 where c.conrelid = 'public.club_pairings'::regclass and c.contype = 'c'
   and pg_get_constraintdef(c.oid) like '%resultado_propuesto%'
union all
select 'check de firma (esperado si)',
       case when count(*) >= 1 then 'si' else 'NO - REVISAR' end
  from pg_constraint c
 where c.conrelid = 'public.club_pairings'::regclass and c.contype = 'c'
   and pg_get_constraintdef(c.oid) like '%firma%'
   and pg_get_constraintdef(c.oid) like '%junta%'
union all
-- tgtype: bit 1 = ROW, 2 = BEFORE, 4 = INSERT, 16 = UPDATE. tgenabled 'D' = desactivado.
select 'trigger blindaje_resultado_de_jugadores activo, before, por fila, en insert y update (esperado si)',
       case when count(*) = 1 then 'si' else 'NO - REVISAR' end
  from pg_trigger t
 where t.tgrelid = 'public.club_pairings'::regclass
   and t.tgname = 'blindaje_resultado_de_jugadores'
   and not t.tgisinternal
   and t.tgenabled <> 'D'
   and (t.tgtype & 3) = 3
   and (t.tgtype & 4) <> 0 and (t.tgtype & 16) <> 0;
