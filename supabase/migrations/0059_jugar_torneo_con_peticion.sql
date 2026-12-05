-- Partidas de torneo con petición y aceptación, y partidas al repositorio solo si se elige.
--
-- GATE USUARIO: este fichero NO se aplica solo. Pegarlo en el SQL Editor de Supabase y
-- ejecutarlo a mano, como 0001-0058. Se puede ejecutar dos veces sin romper nada.
--
-- POR QUÉ (pedido del propietario, 2026-12-05):
-- 1. `challenges.club_pairing_id` (uuid, nullable): "Jugar aquí" en un torneo del club ya
--    no abre la mesa a uno solo; manda una PETICIÓN al rival, que la acepta y entran los
--    dos. Se reutiliza la tabla de retos (aviso al momento, número rojo, Aceptar / No,
--    gracias) con esta columna diciendo de qué emparejamiento es. Colores y ritmo los
--    sigue poniendo el torneo. Un índice único deja UNA petición pendiente por
--    emparejamiento (dos toques a la vez no crean dos).
-- 2. La política "retos: retar yo" exige ahora `club_pairing_id is null`: una petición de
--    torneo solo la crea la acción del servidor, que comprueba que el emparejamiento es
--    tuyo y sigue sin resultado.
-- 3. `live_games.game_id` (uuid, nullable): las partidas YA NO SE SUBEN SOLAS al
--    repositorio. Al acabar, cualquiera de los dos puede guardarla con un botón, y esta
--    columna dice que ya está guardada (y dónde), para que no se guarde dos veces. Sin
--    política nueva: `live_games` sigue sin ninguna de escritura (solo el servidor).
--
-- 4. Trigger `cancelar_peticiones_resueltas`: una petición de jugar caduca sola cuando
--    su partida ya no se puede jugar en la app —el emparejamiento recibe resultado o
--    propuesta de resultado, o el torneo termina—. Sin esto se quedaba en la lista del
--    rival (y en su número rojo) hasta que alguien pulsara algo. `security definer`
--    porque lo dispara quien escribe el resultado (la junta, o la clave de servicio) y la
--    RLS de `challenges` solo le deja tocar sus propios retos.
--
-- CÓMO DESHACERLO (DESTRUCTIVO: se pierde qué peticiones eran de torneo y qué partidas en
-- vivo están guardadas; las partidas del repositorio NO se borran):
--   drop index if exists public.challenges_una_peticion_por_emparejamiento;
--   alter table public.challenges drop column if exists club_pairing_id;
--   alter table public.live_games drop column if exists game_id;
--   drop trigger if exists cancelar_peticiones_resueltas on public.club_pairings;
--   drop trigger if exists cancelar_peticiones_torneo_terminado on public.club_tournaments;
--   drop function if exists public.cancelar_peticiones_de_emparejamiento();
--   drop function if exists public.cancelar_peticiones_de_torneo();
--   -- y volver a crear la política "retos: retar yo" como en la 0022.

-- ---------------------------------------------------------------------------
-- 1. Peticiones de partida de torneo
-- ---------------------------------------------------------------------------
alter table public.challenges
  add column if not exists club_pairing_id uuid
  references public.club_pairings(id) on delete cascade;

create unique index if not exists challenges_una_peticion_por_emparejamiento
  on public.challenges (club_pairing_id)
  where club_pairing_id is not null and estado = 'pendiente';

-- ---------------------------------------------------------------------------
-- 2. Desde el navegador solo se reta en amistosa
-- ---------------------------------------------------------------------------
drop policy if exists "retos: retar yo" on public.challenges;
create policy "retos: retar yo" on public.challenges
  for insert with check (
    challenges.club_pairing_id is null
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.player_id = challenges.reta_id
    )
  );

-- ---------------------------------------------------------------------------
-- 3. Partida en vivo guardada en el repositorio
-- ---------------------------------------------------------------------------
alter table public.live_games
  add column if not exists game_id uuid
  references public.games(id) on delete set null;

-- ---------------------------------------------------------------------------
-- 4. Las peticiones caducan solas
-- ---------------------------------------------------------------------------
create or replace function public.cancelar_peticiones_de_emparejamiento()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (new.resultado is not null and old.resultado is null)
     or (new.resultado_propuesto is not null and old.resultado_propuesto is null) then
    update public.challenges
       set estado = 'cancelado'
     where challenges.club_pairing_id = new.id
       and challenges.estado = 'pendiente';
  end if;
  return new;
end;
$$;

drop trigger if exists cancelar_peticiones_resueltas on public.club_pairings;
create trigger cancelar_peticiones_resueltas
  after update of resultado, resultado_propuesto on public.club_pairings
  for each row execute function public.cancelar_peticiones_de_emparejamiento();

create or replace function public.cancelar_peticiones_de_torneo()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.estado = 'terminado' and old.estado is distinct from 'terminado' then
    update public.challenges
       set estado = 'cancelado'
     where challenges.estado = 'pendiente'
       and challenges.club_pairing_id in (
         select cp.id
           from public.club_pairings cp
           join public.club_rounds cr on cr.id = cp.round_id
          where cr.tournament_id = new.id
       );
  end if;
  return new;
end;
$$;

drop trigger if exists cancelar_peticiones_torneo_terminado on public.club_tournaments;
create trigger cancelar_peticiones_torneo_terminado
  after update of estado on public.club_tournaments
  for each row execute function public.cancelar_peticiones_de_torneo();

-- ---------------------------------------------------------------------------
-- Comprobaciones (deben salir los valores esperados)
-- ---------------------------------------------------------------------------
select 'columna challenges.club_pairing_id (esperado 1)' as comprobacion, count(*)::text as valor
  from pg_attribute
 where attrelid = 'public.challenges'::regclass
   and attname = 'club_pairing_id' and attnum > 0 and not attisdropped
union all
select 'columna live_games.game_id (esperado 1)', count(*)::text
  from pg_attribute
 where attrelid = 'public.live_games'::regclass
   and attname = 'game_id' and attnum > 0 and not attisdropped
union all
select 'indice una peticion por emparejamiento (esperado 1)', count(*)::text
  from pg_indexes
 where schemaname = 'public' and indexname = 'challenges_una_peticion_por_emparejamiento'
union all
select 'politica retar yo con club_pairing_id (esperado 1)', count(*)::text
  from pg_policies
 where schemaname = 'public' and tablename = 'challenges' and policyname = 'retos: retar yo'
   and with_check like '%club_pairing_id IS NULL%'
union all
select 'triggers que cancelan peticiones (esperado 2)', count(*)::text
  from pg_trigger
 where tgname in ('cancelar_peticiones_resueltas', 'cancelar_peticiones_torneo_terminado')
   and not tgisinternal;
