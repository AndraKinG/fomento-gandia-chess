---
name: arrancar-temporada
description: Pasos para dar de alta una temporada nueva de Interclubs FACV en la app. Invocar al comienzo de temporada (diciembre-enero: la FACV publica bases, grupos, calendario y órdenes de fuerza justo antes de la primera ronda) o cuando el propietario diga que la FACV ha publicado el nuevo calendario y orden de fuerza.
---

# Arrancar una temporada nueva

**Ya no hace falta tocar código ni desplegar** (desde el Interclubs 2027): el número del
calendario de la FACV y la fecha de inicio se guardan en la temporada, desde Admin. Todo
se hace en la app, con la cuenta de admin. El propietario es desarrollador junior: darle
los pasos clic a clic.

## Fechas del Interclubs 2027 (para saber cuándo toca cada paso)

| Qué publica la FACV          | Cuándo            |
| ---------------------------- | ----------------- |
| Bases                        | 17-dic-2026 (Circular 36/2026; resumen en `docs/referencia/bases-interclubs-2027.md`) |
| Grupos                       | 28-dic-2026       |
| Calendario                   | 4-ene-2027        |
| Órdenes de fuerza            | 5-ene-2027        |
| **1ª ronda**                 | **9-ene-2027** (sábado) |

Es una semana muy justa: entre el calendario (lunes 4) y la primera ronda (sábado 9)
hay que tener la temporada abierta, los equipos creados, el calendario importado, los
capitanes nombrados y la disponibilidad pedida. **El cron del lunes 4 corre demasiado
pronto** (pide disponibilidad antes de que haya jornadas), por eso existe el botón
"Pedir disponibilidad ahora".

## 0. Antes de nada: la migración 0055

La temporada guarda el número del calendario y la fecha de inicio en columnas que añade
la migración `supabase/migrations/0055_interclubs_2027.sql`. **Sin ella, "Abrir
temporada nueva" y la importación del calendario fallan.** Aplicarla con la skill
`aplicar-migracion-sql` (SQL Editor de Supabase) si no está aplicada. Comprobar:

```sql
select column_name from information_schema.columns
where table_name = 'seasons' and column_name in ('calendario_id_facv', 'inicio');
```

Tienen que salir las dos filas.

## 0b. Si se hizo el ensayo: quitarlo ANTES de abrir la temporada

Si se montó el ensayo general (`docs/referencia/ensayo-interclubs.md`), hay que quitarlo
**antes** de abrir la temporada nueva:

```
node scripts/ensayo-interclubs.mjs quitar
```

El ensayo cuelga su equipo y sus fichas (números 901-910) de la temporada más reciente.
Con él montado al abrir la nueva, sus filas se quedan en la temporada vieja, que es con
la que la app compara el orden que trae la FACV, y la base es la de producción: mejor
empezar la temporada limpia. Comprobar con `estado` que dice que no hay ensayo. Si hace
falta ensayar con la temporada nueva, se vuelve a crear después (paso 1 del documento).

## 1. Dónde se encuentra el número del calendario

1. Abrir https://www.facv.org/toda-la-informacion-del-interclubs-2027 (cada año cambia
   el año del final de la dirección).
2. En la zona "Calendario Oficial", abrir el enlace del calendario. Lleva a una página
   como `https://www.facv.org/appwebfacv/public/staff/interclubs/calendario_publico.php?id=NNNN`.
3. El número es el `NNNN` que va tras `id=`. En la app vale escribir ese número **o
   pegar la URL entera**: la app saca el número sola.

Ojo: la temporada 2026 era el **1428**. Si el número que encuentras es ese, es el del
año pasado. (Si se cuela, la app lo nota: ver el paso 6.)

## 2. Abrir la temporada nueva

**Se puede abrir el 4 de enero**, con el calendario, aunque la FACV aún no haya
publicado los órdenes de fuerza (los publica el 5).

1. Admin → **ELO de los socios** (`/club/admin/orden-fuerza`).
2. Desplegar **"Abrir temporada nueva"**.
3. Rellenar:
   - **Nombre**: `Interclubs 2027`.
   - **Id del calendario FACV**: el número del paso 1 (si aún no está publicado,
     dejarlo vacío y ponerlo en el paso 4).
   - **Fecha de inicio**: el primer día de la temporada, p. ej. `01/01/2027`. Desde ese
     día se aceptan jornadas del calendario; las de antes se ignoran.
   - Escribir otra vez el nombre para confirmar.
4. Pulsar **"Abrir temporada"** (una vez: el botón se bloquea mientras trabaja). Cierra la
   temporada anterior (sigue consultable), abre la nueva y trae su orden de fuerza de la
   FACV. Si la FACV no contesta, no cambia nada.

## 3. Si sale "La FACV todavía enseña el orden de fuerza de la temporada pasada"

Es lo normal si se abre el 4 de enero. **La app NO importa ese orden** (la regla:
un orden igual al de una temporada anterior nunca se mete en la nueva, porque la
sincronización no borra filas y se quedaría para siempre). La temporada queda **abierta y
activa con el orden vacío**:

- El calendario, los equipos y los capitanes se pueden hacer ya (pasos 4 a 7).
- Las convocatorias dicen "El orden de fuerza de esta temporada aún no está publicado"
  hasta que llegue. `/vincular` enseña mientras tanto la lista de la temporada anterior.
- El orden entra **solo** con la sincronización semanal (domingo y lunes) en cuanto la
  FACV lo publique. Como la primera ronda no espera, el 5 de enero pulsar
  **"Sincronizar con la FACV"** en la misma página (ELO de los socios). Si vuelve a decir
  "La FACV aún enseña el orden de la temporada pasada; no se ha importado nada", la FACV
  todavía no lo ha publicado: probar más tarde.
- **Si la FACV YA ha publicado el orden nuevo** (se ve en su web) y la app sigue diciendo
  que es el de la temporada pasada: es que se parece mucho (90 % o más de la gente en el
  mismo número). Marcar la casilla **"Importar aunque se parezca al de la temporada
  pasada"** debajo de "Sincronizar con la FACV" y pulsar el botón. Solo vale para esa
  pulsación; el cron nunca se salta la comprobación. No marcarla "por si acaso": si la
  FACV aún enseña el viejo, lo metería en la temporada nueva.

No hay que deshacer nada ni borrar filas a mano.

## 4. Admin → Equipos y capitanes: el número del calendario

1. Admin → **Equipos y capitanes** (`/club/admin/equipos`).
2. En **"Id del calendario FACV de Interclubs 2027"**: poner el número (o confirmar el
   que se puso al abrir la temporada) y pulsar **"Guardar id"**. **Si está vacío, no se
   sincroniza nada de Interclubs** (ni calendario, ni resultados, ni actas): la app lo
   dice con "Falta el id del calendario FACV de la temporada". Ya no hay id de respaldo
   en código.

## 5. Crear los equipos

En la misma página, desplegar **"Nuevo equipo"**, uno por equipo del club:

- **Nombre**: tal cual lo escribe la FACV, con la letra del equipo: `Fomento de Gandia`,
  `Fomento de Gandia B`, `Fomento de Gandia C`. **La app relaciona las jornadas con cada
  equipo por esa letra final (" B", " C"; sin letra = A).**
- **Categoría**: la del grupo de la FACV (p. ej. `1ª Autonómica Sur`).
- **Margen de ELO**: ≥100 en División de Honor, ≥200 en Autonómicas, sin margen
  (orden estricto) en el resto.
- **Número de tableros**: 4 u 8, según la categoría.
  En 2027 **Segunda Provincial tiene grupos de 8 y de 4 tableros**: mirar el del grupo
  de nuestro equipo antes de crearlo (por defecto sale 8).
- **Promoción** (si el club inscribe equipo): tiene **orden de fuerza y bases propios**, y
  la app solo lleva un orden por temporada. Si hay equipo de Promoción, avisar ANTES de
  crearlo: hay que prepararlo (ver `docs/referencia/bases-interclubs-2027.md`).

**Y la web pública**: las categorías que enseña la portada están escritas a mano en
`src/lib/club/publico.ts` (`EQUIPOS`). Con un ascenso o un descenso, cambiarlas ahí
(eso sí es código: commit y push del propietario).

## 6. Importar el calendario

Pulsar **"Importar calendario FACV"**. Debe decir cuántas jornadas ha creado (unas 11
por equipo). Si dice **"Se han ignorado N jornadas anteriores al inicio de la
temporada"**, el número del calendario es casi seguro el de la temporada pasada: volver
al paso 1 y 4. (Las jornadas viejas NO se han metido: la app las descarta por fecha.)

Desde el Interclubs 2027 el calendario **también se importa solo** en la sincronización
del domingo y del lunes (antes de los resultados), así que un cambio de fecha de la FACV
llega sin pulsar nada. La pasada corta del sábado por la noche (solo resultados y actas)
no lo pide.

## 7. Nombrar a los capitanes

En la lista de equipos de la misma página, nombrar al capitán de cada equipo. Los de la
temporada anterior **NO se copian** (viven en `team_captains` por equipo, y los equipos
son nuevos).

## 8. Pedir disponibilidad

Pulsar **"Pedir disponibilidad ahora (próximos 7 días)"**. Manda el "¿Puedes jugar?" de
la primera ronda a los socios. Hace falta la primera semana porque el cron del lunes 4
corre antes de que existan las jornadas. A partir de ahí, el cron lo hace solo cada lunes.

## Lo que NO depende de la temporada

Y por tanto no se pierde ni hay que rehacer:

- Fichas de socios (`players`) y sus perfiles, motes, aperturas, fotos.
- Repositorio de partidas (`games`) y torneos del club.
- Roles, códigos de acceso, suscripciones push.
- Las temporadas anteriores: siguen consultables (equipos, jornadas, orden de fuerza).

Lo que SÍ es por temporada y empieza vacío: orden de fuerza, equipos, capitanes,
jornadas, convocatorias y disponibilidad.

## Verificación

Al terminar, comprobar en la app:

- En Supabase, `select nombre, activa, calendario_id_facv, inicio from seasons;` →
  exactamente UNA activa (la base no deja dos desde la 0055), con su número y su fecha.
- `/club/orden-fuerza` enseña la lista nueva (o "Todavía no hay orden de fuerza" si la
  FACV aún no lo ha publicado: ver paso 3; nunca la del año pasado).
- `/club/socios` enseña los socios activos.
- `/club/equipos` enseña los equipos nuevos con capitanes.
- `/club/equipos/<id>` enseña las jornadas de 2027 (ninguna de 2026).
- `/club/disponibilidad` enseña la primera ronda.
- Cada socio puede vincular su cuenta si no está vinculado (la lista de `/vincular`
  sale del `force_order` de la temporada activa, o de la anterior mientras la activa
  no tenga orden).

Contexto completo del porqué en
[docs/decisiones.md#fuerza-del-jugador](../../../docs/decisiones.md#fuerza-del-jugador)
y [docs/decisiones.md#los-tres-elos-distintos](../../../docs/decisiones.md#los-tres-elos-distintos).
Diseño del flujo en `docs/superpowers/specs/2026-12-03-interclubs-2027-design.md`.
