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
| Bases                        | 15-dic-2026       |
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

## 1. Dónde se encuentra el número del calendario

1. Abrir https://www.facv.org/toda-la-informacion-del-interclubs-2027 (cada año cambia
   el año del final de la dirección).
2. En la zona "Calendario Oficial", abrir el enlace del calendario. Lleva a una página
   como `https://www.facv.org/appwebfacv/public/staff/interclubs/calendario_publico.php?id=NNNN`.
3. El número es el `NNNN` que va tras `id=`. En la app vale escribir ese número **o
   pegar la URL entera**: la app saca el número sola.

Ojo: la temporada 2026 era el **1428**. Si el número que encuentras es ese, es el del
año pasado. (Si se cuela, la app lo nota: ver el paso 5.)

## 2. Abrir la temporada nueva

**Mejor a partir del 5 de enero** (cuando la FACV ya ha publicado los órdenes de fuerza).

1. Admin → **ELO de los socios** (`/club/admin/orden-fuerza`).
2. Desplegar **"Abrir temporada nueva"**.
3. Rellenar:
   - **Nombre**: `Interclubs 2027`.
   - **Id del calendario FACV**: el número del paso 1 (si aún no está publicado,
     dejarlo vacío y ponerlo en el paso 4).
   - **Fecha de inicio**: el primer día de la temporada, p. ej. `01/01/2027`. Desde ese
     día se aceptan jornadas del calendario; las de antes se ignoran.
   - Escribir otra vez el nombre para confirmar.
4. Pulsar **"Abrir temporada"**. Cierra la temporada anterior (sigue consultable), abre
   la nueva y trae su orden de fuerza de la FACV. Si la FACV no contesta, no cambia nada.

## 3. Comprobar el aviso de "orden igual al anterior"

Si al terminar sale un aviso en ámbar diciendo que **el orden de fuerza es igual al de
la temporada anterior**, la FACV todavía enseñaba el del año pasado (se abrió antes del
5 de enero, o la FACV va con retraso). No hay que deshacer nada: cuando la FACV publique
el nuevo, pulsar **"Sincronizar con la FACV"** en la misma página (ELO de los socios).
El cron también lo trae solo el domingo y el lunes, pero la primera ronda no espera.

## 4. Admin → Equipos y capitanes: el número del calendario

1. Admin → **Equipos y capitanes** (`/club/admin/equipos`).
2. En **"Id del calendario FACV de Interclubs 2027"**: poner el número (o confirmar el
   que se puso al abrir la temporada) y pulsar **"Guardar id"**. Si está vacío, la app
   usa el de código (`TEMPORADA_ID_FACV` en `src/lib/import/facv-config.ts`), que es el
   de la temporada pasada.

## 5. Crear los equipos

En la misma página, desplegar **"Nuevo equipo"**, uno por equipo del club:

- **Nombre**: tal cual lo escribe la FACV, con la letra del equipo: `Fomento de Gandia`,
  `Fomento de Gandia B`, `Fomento de Gandia C`. **La app relaciona las jornadas con cada
  equipo por esa letra final (" B", " C"; sin letra = A).**
- **Categoría**: la del grupo de la FACV (p. ej. `1ª Autonómica Sur`).
- **Margen de ELO**: ≥100 en División de Honor, ≥200 en Autonómicas, sin margen
  (orden estricto) en el resto.
- **Número de tableros**: 4 u 8, según la categoría.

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
- `/club/orden-fuerza` enseña la lista nueva (y no la del año pasado: ver paso 3).
- `/club/socios` enseña los socios activos.
- `/club/equipos` enseña los equipos nuevos con capitanes.
- `/club/equipos/<id>` enseña las jornadas de 2027 (ninguna de 2026).
- `/club/disponibilidad` enseña la primera ronda.
- Cada socio puede vincular su cuenta si no está vinculado (la lista de `/vincular`
  sale del `force_order` de la temporada activa).

Contexto completo del porqué en
[docs/decisiones.md#fuerza-del-jugador](../../../docs/decisiones.md#fuerza-del-jugador)
y [docs/decisiones.md#los-tres-elos-distintos](../../../docs/decisiones.md#los-tres-elos-distintos).
Diseño del flujo en `docs/superpowers/specs/2026-12-03-interclubs-2027-design.md`.
