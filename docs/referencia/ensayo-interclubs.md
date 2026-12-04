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

## Pasos

1. **Aplica la migración 0055** en el SQL Editor de Supabase (skill
   `aplicar-migracion-sql`) y despliega la rama. Sin la 0055, el script se niega.
2. Desde la carpeta del proyecto (la que tiene `.env.local`), en la terminal:

   ```
   node scripts/ensayo-interclubs.mjs crear
   ```

   Si dice que ya hay un ensayo, mira el paso 6. Si falla a medias, lanza `quitar` y
   vuelve a empezar.
3. Mira las contraseñas y los enlaces:

   ```
   node scripts/ensayo-interclubs.mjs estado
   ```

   Las contraseñas solo están en `scripts/.ensayo-interclubs.json` (no se sube a GitHub).
4. Abre **una ventana privada por cuenta** (Chrome: Ctrl+Mayús+N; para la segunda cuenta,
   otro navegador o un perfil distinto, porque las ventanas privadas comparten sesión) y
   entra con el correo y la contraseña de `estado`.
5. Qué probar:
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
6. Cuando termines, **quítalo todo**:

   ```
   node scripts/ensayo-interclubs.mjs quitar
   ```

   Borra el equipo, la jornada, las fichas, las cuentas y todo lo que se hizo con ellas
   (convocatoria, disponibilidad, coches, avisos). Si algo falla, lo dice y deja el
   manifiesto: vuelve a lanzarlo. Cuando acaba bien, `estado` dice que no hay ensayo.

## Si algo sale raro

- "Ya están ocupados los números 901-910": alguien metió fichas con esos números en el
  orden de fuerza. No toques nada y pregunta.
- La base es la de **producción**: no dejes el ensayo montado más de lo necesario.
