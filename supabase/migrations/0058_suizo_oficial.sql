-- Suizo oficial: número de emparejamiento (TPN) por inscrito y sorteo de color del torneo.
--
-- GATE USUARIO: este fichero NO se aplica solo. Pegarlo en el SQL Editor de Supabase y
-- ejecutarlo a mano, como 0001-0056. Se puede ejecutar dos veces sin romper nada.
-- (La 0057 es de otra sesión.)
--
-- POR QUÉ:
-- 1. `club_tournament_players.tpn` (int, nullable): el número de emparejamiento de cada
--    inscrito (C.04.2 art. 2). Se fija al generar la ronda 1, por fuerza real. Único por
--    torneo; Postgres admite varios null, así que mientras no se ha sorteado nadie lo
--    tiene. `elo_siembra` guarda la foto del ELO con que se ordenó, para poder explicarlo
--    después aunque el ELO FIDE cambie.
-- 2. `club_tournaments.color_inicial` ('blancas'/'negras', nullable): resultado del sorteo
--    de color (C.04.3 5.1), hecho al generar la ronda 1. Es lo único aleatorio del
--    sistema, así que se guarda para que el resto sea reproducible.
-- 3. No se crean policies: las que ya existen ("interno gestiona junta", `for all`)
--    cubren las columnas nuevas.
--
-- CÓMO DESHACERLO (DESTRUCTIVO solo en cuanto a los TPN y el sorteo ya guardados; la app
-- vuelve a ordenar por `elo_inicial`):
--   alter table public.club_tournament_players
--     drop constraint if exists club_tournament_players_tpn_unico,
--     drop constraint if exists club_tournament_players_tpn_positivo,
--     drop column if exists tpn,
--     drop column if exists elo_siembra;
--   alter table public.club_tournaments
--     drop constraint if exists club_tournaments_color_inicial_valido,
--     drop column if exists color_inicial;

-- ---------------------------------------------------------------------------
-- 1. Inscritos: TPN y foto del ELO
-- ---------------------------------------------------------------------------
alter table public.club_tournament_players add column if not exists tpn int;
alter table public.club_tournament_players add column if not exists elo_siembra int;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.club_tournament_players'::regclass
       and conname = 'club_tournament_players_tpn_positivo'
  ) then
    alter table public.club_tournament_players
      add constraint club_tournament_players_tpn_positivo
      check (tpn is null or tpn > 0);
  end if;

  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.club_tournament_players'::regclass
       and conname = 'club_tournament_players_tpn_unico'
  ) then
    alter table public.club_tournament_players
      add constraint club_tournament_players_tpn_unico
      unique (tournament_id, tpn);
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Torneo: color del sorteo
-- ---------------------------------------------------------------------------
alter table public.club_tournaments add column if not exists color_inicial text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.club_tournaments'::regclass
       and conname = 'club_tournaments_color_inicial_valido'
  ) then
    alter table public.club_tournaments
      add constraint club_tournaments_color_inicial_valido
      check (color_inicial is null or color_inicial in ('blancas', 'negras'));
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Verificación
-- ---------------------------------------------------------------------------
select 'club_tournament_players.tpn int nullable (esperado 1)' as comprobacion,
       count(*)::text as valor
  from information_schema.columns
 where table_schema = 'public' and table_name = 'club_tournament_players'
   and column_name = 'tpn' and data_type = 'integer' and is_nullable = 'YES'
union all
select 'club_tournament_players.elo_siembra int nullable (esperado 1)', count(*)::text
  from information_schema.columns
 where table_schema = 'public' and table_name = 'club_tournament_players'
   and column_name = 'elo_siembra' and data_type = 'integer' and is_nullable = 'YES'
union all
select 'club_tournaments.color_inicial text nullable (esperado 1)', count(*)::text
  from information_schema.columns
 where table_schema = 'public' and table_name = 'club_tournaments'
   and column_name = 'color_inicial' and data_type = 'text' and is_nullable = 'YES'
union all
select 'unique (tournament_id, tpn) en club_tournament_players (esperado 1)', count(*)::text
  from pg_constraint
 where conrelid = 'public.club_tournament_players'::regclass
   and contype = 'u' and conname = 'club_tournament_players_tpn_unico'
   and pg_get_constraintdef(oid) like 'UNIQUE (tournament_id, tpn)%'
union all
select 'check tpn null o > 0 (esperado 1)', count(*)::text
  from pg_constraint
 where conrelid = 'public.club_tournament_players'::regclass
   and contype = 'c' and conname = 'club_tournament_players_tpn_positivo'
   and pg_get_constraintdef(oid) like '%tpn > 0%'
union all
select 'check color_inicial null, blancas o negras (esperado 1)', count(*)::text
  from pg_constraint
 where conrelid = 'public.club_tournaments'::regclass
   and contype = 'c' and conname = 'club_tournaments_color_inicial_valido'
   and pg_get_constraintdef(oid) like '%blancas%' and pg_get_constraintdef(oid) like '%negras%';
