# Noticias: los pendientes de la auditoría (diseño corto, 2026-12-01)

Aprobado por el propietario el 2026-12-01 ("vamos a solucionar todo lo que podamos"). Son
los puntos 4 y 5 y los menores de Noticias de `docs/auditorias/2026-12-01.md`.

## Qué se arregla

1. **Tope de 1 propuesta al día, de verdad** (punto 4). Hoy se cuenta y luego se inserta:
   N envíos a la vez pasan todos y mandan N avisos a la junta. Arreglo en la base
   (migración 0054): índice único parcial por socio y día de Madrid sobre `noticias`
   (`propuesta_por`, fecha de `created_at` en `Europe/Madrid`) donde `propuesta_por` no es
   nulo. La acción traduce el choque (`23505`) al mismo mensaje de hoy ("Ya has propuesto
   una noticia hoy…"). **Consecuencia aceptada**: el tope queda fijo en 1 dentro de la base;
   subir `PROPUESTAS_POR_DIA` obligará a quitar o cambiar el índice (dicho en un comentario
   junto a la constante).
2. **Retirar sin dejar la foto colgada** (punto 5). Junto a "Retirar" aparece "Retirar y
   quitar la foto" cuando la noticia tiene foto; borra el fichero del bucket y
   `imagen_ruta`. Las fotos nuevas se suben con caché corta (`cacheControl` 300 s) para que
   una foto quitada deje de servirse antes.
3. **Columnas internas fuera del alcance de un anónimo** (menor). En la 0054: a `anon` se le
   quita el permiso de lectura de la tabla y se le da solo sobre las columnas públicas
   (todas menos `propuesta_por`, `revisada_por` y `clave_origen`). La web pública lee con el
   cliente admin, así que no cambia nada visible. A `authenticated` no se le toca: el socio
   filtra sus propuestas por `propuesta_por`.
4. **Fotos de casi 1 MB** (menor): si tras bajar la calidad la foto sigue por encima del
   objetivo, se encoge a 1200 px de lado y se vuelve a intentar, en vez de fallar con un
   mensaje genérico.
5. **Un socio de baja no propone** (menor): `proponerNoticia` comprueba `players.activo`.

## Enfoques considerados

- Índice único en la base — ELEGIDO: es atómico y no necesita funciones nuevas.
- Función con cerrojo (`pg_advisory_xact_lock`) que respete `PROPUESTAS_POR_DIA`: más
  flexible, pero más código en la base para un tope que hoy es 1.
- Dejarlo como estaba (aceptado en su día): no cubre el aluvión de avisos a la junta.

## Decisiones de Claude (corregibles)

- La migración se pega en el chat y la aplica el propietario (regla del proyecto).
- La entrada vieja de Admin → Errores (6-nov, ruido de despliegue) se marca como resuelta.
