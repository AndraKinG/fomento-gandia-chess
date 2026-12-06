-- Torneos del club por parejas: equipos de 2 que se enfrentan encuentro a encuentro.
-- Spec: docs/superpowers/specs/2026-12-06-torneo-por-parejas-design.md
--
-- GATE USUARIO: este fichero NO se aplica solo. Pegarlo en el SQL Editor de Supabase y
-- ejecutarlo a mano, como 0001-0061. Se puede ejecutar dos veces sin romper nada.
--
-- POR QUÉ (decisiones del propietario, 2026-12-06): suizo o liguilla entre parejas; gana
-- quien más puntos de encuentro saca (2 ganar, 1 empatar), los puntos de las partidas
-- desempatan; cada uno juega siempre en su tablero (1 o 2), fijado al formar la pareja;
-- sin suplentes.
--
-- QUÉ SE GUARDA. Lo mínimo: el torneo dice que es por parejas, cada pareja tiene nombre
-- y cada inscrito dice su pareja y su tablero. Las partidas siguen siendo las de siempre
-- (`club_pairings`, una por tablero): los encuentros y el descanso de una pareja se
-- deducen de quién juega con quién, así que resultados, partidas en la app,
-- incomparecencias y propuestas funcionan sin cambios.
--
-- CÓMO DESHACERLO (DESTRUCTIVO: se pierden las parejas; los torneos por parejas quedarían
-- como torneos individuales con las partidas ya jugadas):
--   alter table public.club_tournament_players drop constraint if exists club_tournament_players_pareja_fk;
--   alter table public.club_tournament_players drop constraint if exists club_tournament_players_pareja_con_tablero;
--   drop index if exists public.club_tournament_players_un_tablero_por_pareja;
--   alter table public.club_tournament_players drop column if exists team_id;
--   alter table public.club_tournament_players drop column if exists tablero;
--   drop table if exists public.club_tournament_teams;
--   alter table public.club_tournaments drop column if exists por_parejas;

-- ---------------------------------------------------------------------------
-- 1. El torneo es por parejas (se elige al crearlo)
-- ---------------------------------------------------------------------------
alter table public.club_tournaments
  add column if not exists por_parejas boolean not null default false;

-- ---------------------------------------------------------------------------
-- 2. Las parejas de cada torneo
-- ---------------------------------------------------------------------------
create table if not exists public.club_tournament_teams (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.club_tournaments(id) on delete cascade,
  nombre text not null check (char_length(btrim(nombre)) between 1 and 60),
  created_at timestamptz not null default now(),
  unique (tournament_id, nombre),
  -- Para la clave compuesta de los inscritos: una pareja solo vale en su torneo.
  unique (id, tournament_id)
);

alter table public.club_tournament_teams enable row level security;
drop policy if exists "interno legible" on public.club_tournament_teams;
create policy "interno legible" on public.club_tournament_teams
  for select to authenticated using (public.esta_vinculado() or public.is_admin());
drop policy if exists "interno gestiona junta" on public.club_tournament_teams;
create policy "interno gestiona junta" on public.club_tournament_teams
  for all to authenticated using (public.es_junta()) with check (public.es_junta());

-- ---------------------------------------------------------------------------
-- 3. La pareja y el tablero de cada inscrito
-- ---------------------------------------------------------------------------
alter table public.club_tournament_players
  add column if not exists team_id uuid;
alter table public.club_tournament_players
  add column if not exists tablero smallint
    check (tablero is null or tablero in (1, 2));

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.club_tournament_players'::regclass
       and conname = 'club_tournament_players_pareja_fk'
  ) then
    -- Con la pareja del MISMO torneo. Si se borra la pareja, sus dos inscripciones se van
    -- con ella (deshacer una pareja es desapuntarla).
    alter table public.club_tournament_players
      add constraint club_tournament_players_pareja_fk
      foreign key (team_id, tournament_id)
      references public.club_tournament_teams(id, tournament_id) on delete cascade;
  end if;
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.club_tournament_players'::regclass
       and conname = 'club_tournament_players_pareja_con_tablero'
  ) then
    -- Pareja y tablero van juntos: o los dos o ninguno.
    alter table public.club_tournament_players
      add constraint club_tournament_players_pareja_con_tablero
      check ((team_id is null) = (tablero is null));
  end if;
end $$;

-- Un jugador por tablero en cada pareja.
create unique index if not exists club_tournament_players_un_tablero_por_pareja
  on public.club_tournament_players (team_id, tablero)
  where team_id is not null;

-- ---------------------------------------------------------------------------
-- Comprobaciones (deben salir los valores esperados)
-- ---------------------------------------------------------------------------
select 'columnas nuevas (esperado 3)' as comprobacion, count(*)::text as valor
  from information_schema.columns
 where table_schema = 'public'
   and ((table_name = 'club_tournaments' and column_name = 'por_parejas')
     or (table_name = 'club_tournament_players' and column_name in ('team_id', 'tablero')))
union all
select 'tabla club_tournament_teams (esperado 1)', count(*)::text
  from information_schema.tables
 where table_schema = 'public' and table_name = 'club_tournament_teams'
union all
select 'politicas de club_tournament_teams (esperado 2)', count(*)::text
  from pg_policies
 where schemaname = 'public' and tablename = 'club_tournament_teams'
union all
select 'clave y regla de pareja en inscritos (esperado 2)', count(*)::text
  from pg_constraint
 where conrelid = 'public.club_tournament_players'::regclass
   and conname in ('club_tournament_players_pareja_fk', 'club_tournament_players_pareja_con_tablero');
