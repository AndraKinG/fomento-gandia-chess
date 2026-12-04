# Ensayo general del Interclubs (equipo de prueba)

Para probar el Interclubs de punta a punta **en la app de verdad** antes de la primera
jornada, sin que ningún socio vea nada ni reciba ningún aviso. Lo hace el script
`scripts/ensayo-interclubs.mjs` (spec 2026-12-03, puntos 18 y 20).

## Qué crea y quién lo ve

- Un equipo **ENSAYO** en la temporada más reciente (no cambia cuál está activa), con 8
  tableros y sin margen de ELO.
- 10 fichas **PRUEBA Ensayo 1** … **PRUEBA Ensayo 10**, en el orden de fuerza con los
  números 901 a 910.
- 3 cuentas: `ensayo-capitan@prueba-club.test` (capitán de ENSAYO, ficha 1),
  `ensayo-socio1@prueba-club.test` (ficha 2) y `ensayo-socio2@prueba-club.test` (ficha 3).
- Una jornada **fuera** contra "Rival de ensayo", ronda 99, el próximo sábado a las 17:00.

Solo lo ven los **admins** y las **cuentas de prueba**. Un socio normal no ve el equipo,
ni la jornada, ni las fichas en el orden de fuerza; no se le pide disponibilidad para ella,
no sale en la crónica ni en la sincronización con la FACV, y la convocatoria de ENSAYO
solo admite fichas de prueba (así el capitán de prueba no puede avisar a nadie de verdad).

**Ojo:** lo esconde la app al pintar las pantallas, no la base de datos. Por eso el ensayo
tiene que ser **corto** (una tarde) y quitarse con `quitar` en cuanto termines.

## Antes de empezar: EN ESTE ORDEN, sin saltarte ninguno

Lo que esconde el equipo de prueba está en una rama que **todavía no está en producción**.
Si creas el ensayo antes de que Vercel sirva ese código, **todo el club verá el equipo
ENSAYO** y el "¿Puedes jugar?" del lunes **les llegará a todos**.

a. **Aplica la migración 0055** en el SQL Editor de Supabase (skill
   `aplicar-migracion-sql`). Sin la 0055, el script se niega.
b. **Sube la rama** (push) con tu cuenta de GitHub.
c. **Únela a `main`**. Lo haces tú, con la ayuda de Claude, que te dice los clics.
d. **Espera a que Vercel lo sirva**: en vercel.com → el proyecto → Deployments, el último
   despliegue de `main` tiene que decir **Ready** (en verde). Si dice Building, espera.
e. **Solo entonces**, crea el ensayo (paso 1 de abajo).

Por eso el script exige escribir `--desplegado`: si se te olvida, no crea nada y te
recuerda esta lista.

## Pasos

1. Desde la carpeta del proyecto (la que tiene `.env.local`), en la terminal:

   ```
   node scripts/ensayo-interclubs.mjs crear --desplegado
   ```

   Si dice que ya hay un ensayo, mira el paso 5. Si falla a medias, lanza `quitar` y
   vuelve a empezar.
2. Mira las contraseñas y los enlaces:

   ```
   node scripts/ensayo-interclubs.mjs estado
   ```

   Las contraseñas solo están en `scripts/.ensayo-interclubs.json` (no se sube a GitHub).
3. Entra con cada cuenta en **un navegador distinto o un perfil distinto** (por ejemplo:
   capitán en Chrome con un perfil nuevo, socio1 en Edge, socio2 en Firefox). **Una
   ventana privada NO basta para dos cuentas**: todas las ventanas privadas del mismo
   navegador comparten la misma sesión, así que la segunda cuenta echaría a la primera.
   Usa el correo y la contraseña que da `estado`.

   **Usa las cuentas del ensayo SOLO para la jornada del ensayo**: nada de retos, ni
   partidas, ni torneos del club, ni coches a torneos de fuera. Si se usan para eso,
   `quitar` se niega a borrar (borraría también lo de socios de verdad que esté ligado).
4. Qué probar:
   - **Socio1 y socio2 → Disponibilidad**: marcar "Puedo jugar" en la jornada de ENSAYO.
     En Inicio debe salir esa jornada como la próxima.
   - **Capitán → Interclubs → ENSAYO → Convocatoria**: la lista solo tiene las fichas de
     prueba. Poner a socio1 y socio2 en los tableros, publicar, y comprobar que a ellos les
     llega el aviso "Estás convocado" (campana de avisos) y que Inicio lo dice.
   - Cambiar un tablero y volver a publicar; despublicar y ver el aviso de retirada.
   - **Jornada → Coches** (se juega fuera): el capitán ofrece coche, socio1 coge plaza,
     socio2 ve el coche; quitar a socio1 de la convocatoria libera su plaza.
   - **Jornada → Sede**: escribirla a mano y ver que sale el enlace al mapa.
   - Con tu cuenta normal de admin también ves ENSAYO; con la de un socio cualquiera
     (si alguien te deja mirar) **no** debe salir nada.
5. Cuando termines, **quítalo todo**:

   ```
   node scripts/ensayo-interclubs.mjs quitar
   ```

   Borra el equipo, la jornada, las fichas, las cuentas y todo lo que se hizo con ellas en
   el ensayo (convocatoria, disponibilidad, coches de la jornada, avisos de las tres
   cuentas). Si algo falla, lo dice y deja el manifiesto: vuelve a lanzarlo. Cuando acaba
   bien, `estado` dice que no hay ensayo.

**Y SIEMPRE ANTES DE ABRIR LA TEMPORADA NUEVA** ("Abrir temporada nueva", 4 de enero):
el ensayo se cuelga de la temporada más reciente, así que se quita antes de cambiarla. Si
quieres ensayar con la temporada nueva, vuelve a crearlo después de abrirla.

## Si algo sale raro

- `crear` dice "NO SE HA CREADO NADA": te falta `--desplegado`. Repasa la lista de
  "Antes de empezar" y, si está todo, vuelve a lanzarlo con `--desplegado`.
- `quitar` dice que las fichas se usaron FUERA del ensayo: lista qué (partidas, retos,
  torneos del club, coches de otros eventos…) y no borra nada. Pregunta antes de seguir;
  si de verdad se puede borrar, `node scripts/ensayo-interclubs.mjs quitar --forzar`.
- Si tocaste la jornada con **tu cuenta de admin de verdad**, los avisos que te lleguen a
  tu bandeja no los borra `quitar` (no son de las cuentas del ensayo) y apuntarán a una
  jornada que ya no existe. No pasa nada: en tu bandeja (Avisos) márcalos como leídos y
  usa el botón de borrar los leídos.
- "Ya están ocupados los números 901-910": alguien metió fichas con esos números en el
  orden de fuerza. No toques nada y pregunta.
- La base es la de **producción**: no dejes el ensayo montado más de lo necesario.
