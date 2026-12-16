-- 0066: arreglo urgente de la 0065 (2026-12-16).
--
-- QUÉ PASÓ: la 0065 añadió `players.baja_por uuid references public.profiles(id)`. Entre
-- `profiles` y `players` ya había un camino (`profiles.player_id → players`), y con el
-- segundo PostgREST dejó de saber cuál usar al incrustar `profiles → players(...)`:
-- error PGRST201 ("more than one relationship was found"). Esa es justo la consulta con
-- la que la sesión lee la ficha de quien entra (`src/lib/auth/sesion.ts`), así que la app
-- empezó a decir "sin ficha vinculada" a todo el mundo y a mandar a los socios a
-- `/club/vincular`.
--
-- ARREGLO: se quita la referencia y la columna se queda como uuid suelto. El código ya
-- buscaba el nombre de quien dio la baja a mano, por id, así que no cambia nada más.
--
-- LECCIÓN: NUNCA una segunda clave foránea entre `profiles` y `players` (en ningún
-- sentido). Si hace falta guardar un perfil en `players`, va como uuid sin referencia.
--
-- CÓMO REVERTIRLO: no hay que revertirlo; volver a poner la referencia rompería la
-- sesión otra vez.

alter table public.players drop constraint if exists players_baja_por_fkey;

-- PostgREST recarga su esquema él solo; esto lo fuerza por si tarda.
notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- Verificación
-- ---------------------------------------------------------------------------
select 'referencias de players a profiles (esperado 0)' as comprobacion, count(*)::text as valor
  from information_schema.table_constraints tc
  join information_schema.constraint_column_usage ccu on ccu.constraint_name = tc.constraint_name
 where tc.table_schema = 'public' and tc.table_name = 'players'
   and tc.constraint_type = 'FOREIGN KEY' and ccu.table_name = 'profiles';
