-- Jugadores invitados en los torneos del club: gente que NO es del club.
--
-- GATE USUARIO: este fichero NO se aplica solo. Pegarlo en el SQL Editor de Supabase y
-- ejecutarlo a mano, como 0001-0060. Se puede ejecutar dos veces sin romper nada.
--
-- POR QUÉ (decisión del propietario, 2026-12-06): a un torneo del club a veces viene
-- alguien de fuera. Hasta ahora todo inscrito tenía que ser una ficha de socio. La junta
-- crea al invitado desde el propio torneo, con su nombre y su ELO, sin cuenta. Es una
-- ficha de `players` marcada `invitado`, para que todo lo del torneo (emparejar,
-- clasificar, resultados, partidas) funcione igual. La app la esconde de la lista de
-- socios, del orden de fuerza, del Interclubs y del cruce de nombres con la FACV.
--
-- CÓMO DESHACERLO (DESTRUCTIVO: los invitados pasarían a parecer socios; bórralos antes
-- si hace falta):
--   alter table public.players drop column if exists invitado;

alter table public.players
  add column if not exists invitado boolean not null default false;

comment on column public.players.invitado is
  'Jugador de fuera del club, creado por la junta para un torneo del club (0061). No sale en socios, orden de fuerza ni Interclubs, y no puede vincular cuenta.';

-- Comprobación: tiene que salir 1.
select 'players.invitado existe (esperado 1)' as comprobacion, count(*)::text as resultado
from information_schema.columns
where table_schema = 'public' and table_name = 'players' and column_name = 'invitado';
