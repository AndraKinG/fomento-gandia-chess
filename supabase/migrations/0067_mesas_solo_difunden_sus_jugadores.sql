-- 0067: en el canal de una partida en vivo solo DIFUNDEN sus dos jugadores (2026-12-16).
--
-- GATE USUARIO: este fichero NO se aplica automáticamente. Copiar al SQL Editor de
-- Supabase y ejecutarlo a mano.
--
-- QUÉ CIERRA (repaso de las policies del 2026-12-16): la 0033 dejaba DIFUNDIR en
-- cualquier canal `partida-<id>` a cualquier socio vinculado, no solo a los dos que
-- juegan esa partida. Y el navegador se fiaba de dos mensajes de ese canal: el `cambio`
-- (la fila de la partida) se aplicaba tal cual, y un `chat` con autor se pintaba a
-- nombre de quien dijera el mensaje. Así, cualquier socio podía enseñar en una partida
-- ajena un resultado que no había pasado o un mensaje firmado por uno de los jugadores.
--
-- QUIÉN DIFUNDE DE VERDAD EN ESE CANAL: el servidor (`src/lib/vivo/difundir.ts`, con la
-- clave de servicio, que no pasa por estas policies) y los dos jugadores desde la mesa
-- (`movio` al mover y `chat` al escribir; el chat de la tabla ya era solo de ellos, 0027).
-- Nadie más necesita difundir: los que miran solo escuchan, y ESCUCHAR no cambia.
--
-- La otra mitad del arreglo va en el navegador (`Mesa.tsx`, mismo día): `cambio` y `chat`
-- se corrigen con la base justo después de pintarse, como ya hacía `movio`, así que lo
-- que pudiera inventar uno de los dos jugadores dura menos de un segundo.
--
-- CÓMO REVERTIRLO (no debería hacer falta): volver a crear la policy de la 0033 tal cual,
--   drop policy if exists "mesas: difunden sus jugadores" on realtime.messages;
--   create policy "mesas: difunden los socios" on realtime.messages for insert
--     to authenticated with check (realtime.topic() like 'partida-%'
--     and extension = 'broadcast' and (public.esta_vinculado() or public.is_admin()));

drop policy if exists "mesas: difunden los socios" on realtime.messages;
drop policy if exists "mesas: difunden sus jugadores" on realtime.messages;

-- `mi_ficha()` es security definer (0010): no depende de que la RLS de `live_games` deje
-- leer la fila. Columnas cualificadas con la tabla, siempre (lección de la 0024).
create policy "mesas: difunden sus jugadores"
  on realtime.messages
  for insert to authenticated
  with check (
    realtime.topic() like 'partida-%'
    and extension = 'broadcast'
    and exists (
      select 1
        from public.live_games g
       where 'partida-' || g.id::text = realtime.topic()
         and public.mi_ficha() is not null
         and public.mi_ficha() in (g.blancas_id, g.negras_id)
    )
  );

-- ---------------------------------------------------------------------------
-- Verificación
-- ---------------------------------------------------------------------------
select 'policy vieja de difundir (esperado 0)' as comprobacion, count(*)::text as valor
  from pg_policies
 where schemaname = 'realtime' and tablename = 'messages'
   and policyname = 'mesas: difunden los socios'
union all
select 'policy nueva de difundir (esperado 1)', count(*)::text
  from pg_policies
 where schemaname = 'realtime' and tablename = 'messages'
   and policyname = 'mesas: difunden sus jugadores'
union all
select 'policy de escuchar, sin tocar (esperado 1)', count(*)::text
  from pg_policies
 where schemaname = 'realtime' and tablename = 'messages'
   and policyname = 'mesas: escuchan los socios';
