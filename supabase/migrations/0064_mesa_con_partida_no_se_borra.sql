-- =============================================================================
-- 0064 · Una mesa de torneo con partida en la app no se borra (auditoría del 2026-12-07)
-- =============================================================================
--
-- `live_games.club_pairing_id` apuntaba a su mesa con `on delete set null` (0022). Borrar
-- una ronda, un torneo o rehacer las mesas comprobaba primero que no hubiera partidas
-- jugándose y DESPUÉS borraba: si un socio aceptaba "Jugar aquí" justo entre medias, la
-- partida se abría y el borrado la dejaba sin mesa, jugándose sin torneo.
--
-- CON `on delete restrict` lo impide la base: abrir la partida y borrar su mesa se
-- bloquean el uno al otro, así que o se borra antes (y la partida no se abre) o se abre
-- antes (y el borrado falla entero, sin borrar nada). La app ya suelta antes de su mesa
-- las partidas TERMINADAS (quedan como partidas sueltas, como hasta ahora) y traduce el
-- error a un mensaje (`src/lib/vivo/partidas-de-mesas.ts`).
--
-- ORDEN: aplicar DESPUÉS de que esté desplegado el código que suelta las terminadas. Con
-- el código de antes, borrar una ronda con alguna partida en vivo ya terminada fallaría.
--
-- No borra ni cambia ningún dato: solo la regla de la clave.
--
-- CÓMO DESHACERLA (si hiciera falta):
--   alter table public.live_games drop constraint if exists live_games_club_pairing_id_fkey;
--   alter table public.live_games add constraint live_games_club_pairing_id_fkey
--     foreign key (club_pairing_id) references public.club_pairings(id) on delete set null;
-- =============================================================================

begin;

-- La clave de la 0022 no tenía nombre propio: se busca por lo que es, no por el nombre.
do $$
declare
  v_nombre text;
begin
  for v_nombre in
    select con.conname
    from pg_constraint con
    where con.conrelid = 'public.live_games'::regclass
      and con.contype = 'f'
      and con.confrelid = 'public.club_pairings'::regclass
  loop
    execute format('alter table public.live_games drop constraint %I', v_nombre);
  end loop;
end $$;

alter table public.live_games
  add constraint live_games_club_pairing_id_fkey
  foreign key (club_pairing_id) references public.club_pairings(id) on delete restrict;

commit;

-- Comprobación: debe salir UNA fila, con borrar = 'r' (restrict).
select con.conname as clave, con.confdeltype as borrar
  from pg_constraint con
 where con.conrelid = 'public.live_games'::regclass
   and con.contype = 'f'
   and con.confrelid = 'public.club_pairings'::regclass;
