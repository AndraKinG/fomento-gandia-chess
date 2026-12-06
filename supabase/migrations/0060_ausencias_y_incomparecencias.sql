-- Descansos pedidos, retiradas, incorporaciones tardías e incomparecencias en los torneos
-- del club. Spec: docs/superpowers/specs/2026-12-06-ausencias-retiradas-incomparecencias-design.md
--
-- GATE USUARIO: este fichero NO se aplica solo. Pegarlo en el SQL Editor de Supabase y
-- ejecutarlo a mano, como 0001-0059. Se puede ejecutar dos veces sin romper nada.
--
-- POR QUÉ (pedido del propietario, 2026-12-06, para dejar ChessPairings):
-- 1. `club_tournaments.byes_medio_punto` y `rondas_finales_sin_bye`: la regla del club para
--    los descansos pedidos la fija la junta en cada torneo (por defecto: hasta 2 de medio
--    punto, y en la última ronda valen 0). Los puntos NO se guardan: los calcula la app.
-- 2. `club_tournament_players.entra_en_ronda` (incorporación tardía) y `retirado_desde`
--    (retirada): desde qué ronda se le empareja y desde cuál ya no.
-- 3. Tabla `club_tournament_byes`: un descanso pedido por fila ("no vengo a la ronda 4").
--    La lee todo el club, como el resto del torneo; la escribe la junta, o la app con la
--    clave de servicio cuando el jugador lo pide para sí mismo.
-- 4. `club_pairings.incomparecencia`: quién NO se presentó ('blancas', 'negras' o
--    'ambas'). El resultado sigue siendo 1 / 0.5 / 0 desde las blancas ('ambas' guarda '0'
--    y la app da 0 a los dos). Un check impide que no cuadren.
--
-- CÓMO DESHACERLO (DESTRUCTIVO: se pierden los descansos pedidos, las retiradas, las
-- incorporaciones tardías y qué resultados fueron por incomparecencia):
--   drop table if exists public.club_tournament_byes;
--   alter table public.club_pairings drop constraint if exists club_pairings_incomparecencia_cuadra;
--   alter table public.club_pairings drop column if exists incomparecencia;
--   alter table public.club_tournament_players drop column if exists entra_en_ronda;
--   alter table public.club_tournament_players drop column if exists retirado_desde;
--   alter table public.club_tournaments drop column if exists byes_medio_punto;
--   alter table public.club_tournaments drop column if exists rondas_finales_sin_bye;

-- ---------------------------------------------------------------------------
-- 1. La regla del descanso pedido, por torneo
-- ---------------------------------------------------------------------------
alter table public.club_tournaments
  add column if not exists byes_medio_punto int not null default 2
    check (byes_medio_punto >= 0);
alter table public.club_tournaments
  add column if not exists rondas_finales_sin_bye int not null default 1
    check (rondas_finales_sin_bye >= 0);

-- ---------------------------------------------------------------------------
-- 2. Incorporación tardía y retirada
-- ---------------------------------------------------------------------------
alter table public.club_tournament_players
  add column if not exists entra_en_ronda int not null default 1
    check (entra_en_ronda > 0);
alter table public.club_tournament_players
  add column if not exists retirado_desde int
    check (retirado_desde is null or retirado_desde > 0);

-- ---------------------------------------------------------------------------
-- 3. Descansos pedidos
-- ---------------------------------------------------------------------------
create table if not exists public.club_tournament_byes (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null,
  player_id uuid not null,
  ronda int not null check (ronda > 0),
  -- Quién lo pidió: el propio jugador o alguien de la junta. Constancia, como la firma.
  pedido_por uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (tournament_id, player_id, ronda),
  -- Si deja de estar inscrito, sus descansos se van con él.
  foreign key (tournament_id, player_id)
    references public.club_tournament_players(tournament_id, player_id) on delete cascade
);
create index if not exists club_tournament_byes_por_torneo
  on public.club_tournament_byes (tournament_id, ronda);

alter table public.club_tournament_byes enable row level security;
drop policy if exists "interno legible" on public.club_tournament_byes;
create policy "interno legible" on public.club_tournament_byes
  for select to authenticated using (public.esta_vinculado() or public.is_admin());
drop policy if exists "interno gestiona junta" on public.club_tournament_byes;
create policy "interno gestiona junta" on public.club_tournament_byes
  for all to authenticated using (public.es_junta()) with check (public.es_junta());

-- ---------------------------------------------------------------------------
-- 4. Incomparecencias
-- ---------------------------------------------------------------------------
alter table public.club_pairings
  add column if not exists incomparecencia text
    check (incomparecencia is null or incomparecencia in ('blancas', 'negras', 'ambas'));

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.club_pairings'::regclass
       and conname = 'club_pairings_incomparecencia_cuadra'
  ) then
    alter table public.club_pairings
      add constraint club_pairings_incomparecencia_cuadra check (
        club_pairings.incomparecencia is null
        or (club_pairings.incomparecencia = 'blancas' and club_pairings.resultado = '0')
        or (club_pairings.incomparecencia = 'negras' and club_pairings.resultado = '1')
        or (club_pairings.incomparecencia = 'ambas' and club_pairings.resultado = '0')
      );
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Comprobaciones (deben salir los valores esperados)
-- ---------------------------------------------------------------------------
select 'columnas nuevas en torneos, inscritos y emparejamientos (esperado 5)' as comprobacion,
       count(*)::text as valor
  from information_schema.columns
 where table_schema = 'public'
   and ((table_name = 'club_tournaments' and column_name in ('byes_medio_punto', 'rondas_finales_sin_bye'))
     or (table_name = 'club_tournament_players' and column_name in ('entra_en_ronda', 'retirado_desde'))
     or (table_name = 'club_pairings' and column_name = 'incomparecencia'))
union all
select 'tabla club_tournament_byes (esperado 1)', count(*)::text
  from information_schema.tables
 where table_schema = 'public' and table_name = 'club_tournament_byes'
union all
select 'politicas de club_tournament_byes (esperado 2)', count(*)::text
  from pg_policies
 where schemaname = 'public' and tablename = 'club_tournament_byes'
union all
select 'check incomparecencia cuadra con resultado (esperado 1)', count(*)::text
  from pg_constraint
 where conrelid = 'public.club_pairings'::regclass
   and conname = 'club_pairings_incomparecencia_cuadra';
