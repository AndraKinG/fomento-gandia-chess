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
-- CÓMO DESHACERLO (DESTRUCTIVO: se pierde qué peticiones eran de torneo y qué partidas en
-- vivo están guardadas; las partidas del repositorio NO se borran):
--   drop index if exists public.challenges_una_peticion_por_emparejamiento;
--   alter table public.challenges drop column if exists club_pairing_id;
--   alter table public.live_games drop column if exists game_id;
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
   and with_check like '%club_pairing_id IS NULL%';
