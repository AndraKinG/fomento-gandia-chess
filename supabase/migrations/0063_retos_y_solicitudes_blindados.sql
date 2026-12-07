-- =============================================================================
-- 0063 · Retos y solicitudes de ficha, blindados en la base (auditoría del 2026-12-07)
-- =============================================================================
--
-- Tres cosas que la app ya hace bien, pero que la base dejaba hacer llamándola a mano
-- (con la clave pública, que tiene cualquier navegador):
--
-- 1. UN SOLO RETO AMISTOSO PENDIENTE entre dos socios. `retar` lo comprobaba leyendo
--    antes de escribir: dos toques a la vez creaban dos retos (lo que pasó la noche del
--    lanzamiento). Ahora lo impide un índice único. Antes de crearlo se cancelan los
--    duplicados que pudiera haber (se queda el más reciente), o el índice no se crearía.
--
-- 2. RETAR DESDE EL NAVEGADOR, SOLO "PENDIENTE". La policy de insert (0059) no fijaba el
--    estado: un socio podía insertar un reto ya "aceptado" y apuntando a una partida
--    ajena. No daba puntos (aceptar exige "pendiente"), pero ensuciaba los avisos.
--    Y FUERA LA POLICY DE CANCELAR DESDE EL NAVEGADOR (0022): solo comprobaba que el
--    estado nuevo fuera "cancelado", así que dejaba cambiar de paso el rival o el
--    emparejamiento. La app ya no la usa: cancelar y rechazar pasan por `rechazarReto`
--    (acción de servidor).
--
-- 3. PEDIR FICHA, SOLO "PENDIENTE" Y SOLO SIN FICHA. La policy de insert (0001) solo
--    exigía que la solicitud fuera de uno mismo: se podía insertar ya "aprobada", o pedir
--    otra ficha teniendo ya una. La aprobación ya lo comprueba en el servidor (commit de
--    la auditoría); esto lo cierra también en la base.
--
-- CÓMO DESHACERLA (si hiciera falta):
--   drop index if exists public.challenges_un_reto_pendiente;
--   drop policy if exists "retos: retar yo" on public.challenges;
--   create policy "retos: retar yo" on public.challenges for insert with check (
--     challenges.club_pairing_id is null and exists (select 1 from public.profiles p
--     where p.id = auth.uid() and p.player_id = challenges.reta_id));
--   create policy "retos: cancelar el mio" on public.challenges for update using (
--     exists (select 1 from public.profiles p where p.id = auth.uid()
--     and p.player_id = challenges.reta_id)) with check (challenges.estado = 'cancelado');
--   drop policy if exists "link_requests: crear la propia" on public.link_requests;
--   create policy "link_requests: crear la propia" on public.link_requests
--     for insert to authenticated with check (link_requests.user_id = auth.uid());
-- (Los retos duplicados cancelados en el paso 1 no vuelven: eran copias de otro.)
-- =============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. Un solo reto amistoso pendiente entre dos socios
-- ---------------------------------------------------------------------------
-- Se cancelan los duplicados que haya, quedándose el más reciente de cada pareja.
update public.challenges c
set estado = 'cancelado'
where c.estado = 'pendiente'
  and c.club_pairing_id is null
  and exists (
    select 1 from public.challenges otro
    where otro.reta_id = c.reta_id
      and otro.retado_id = c.retado_id
      and otro.estado = 'pendiente'
      and otro.club_pairing_id is null
      and (otro.creado_en, otro.id) > (c.creado_en, c.id)
  );

create unique index if not exists challenges_un_reto_pendiente
  on public.challenges (reta_id, retado_id)
  where estado = 'pendiente' and club_pairing_id is null;

-- ---------------------------------------------------------------------------
-- 2. Retar desde el navegador: solo un reto amistoso pendiente y sin partida
-- ---------------------------------------------------------------------------
drop policy if exists "retos: retar yo" on public.challenges;
create policy "retos: retar yo" on public.challenges
  for insert with check (
    challenges.club_pairing_id is null
    and challenges.estado = 'pendiente'
    and challenges.live_game_id is null
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.player_id = challenges.reta_id
    )
  );

drop policy if exists "retos: cancelar el mio" on public.challenges;

-- ---------------------------------------------------------------------------
-- 3. Pedir ficha: solo pendiente, y solo quien aún no tiene ficha
-- ---------------------------------------------------------------------------
drop policy if exists "link_requests: crear la propia" on public.link_requests;
create policy "link_requests: crear la propia" on public.link_requests
  for insert to authenticated with check (
    link_requests.user_id = auth.uid()
    and link_requests.status = 'pendiente'
    and not exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.player_id is not null
    )
  );

commit;

-- Comprobación: debe salir 1 índice y las 2 policies nuevas (y ninguna "cancelar el mio").
select 'indice' as que, indexname as nombre from pg_indexes
 where schemaname = 'public' and indexname = 'challenges_un_reto_pendiente'
union all
select 'policy', policyname from pg_policies
 where schemaname = 'public'
   and ((tablename = 'challenges' and policyname in ('retos: retar yo', 'retos: cancelar el mio'))
     or (tablename = 'link_requests' and policyname = 'link_requests: crear la propia'));
