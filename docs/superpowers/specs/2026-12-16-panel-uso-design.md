# Panel de datos de uso, más visual, y quién da de baja — diseño

Fecha: 2026-12-16 · Pedido por el propietario: "haz el panel de admin de datos de uso más
visual y con datos relevantes", "sí, con nombres, y guarda quién da de baja".

## Para qué

`/club/admin/uso` responde hoy con cifras sueltas y una tabla de 11 columnas: los datos
están, pero no se ve de un vistazo **si el club está entrando en la app, si la usa y qué
usa**. Además, el 2026-12-16 aparecieron 3 bajas que nadie sabía quién había hecho: la
app no lo guarda.

El panel es **solo del admin** (lo garantiza el layout de `/club/admin`).

## Qué se construye

### 1. El club en la app (foto de hoy)
- **Embudo** en barras horizontales que se estrechan, con cifra y % de cada paso:
  socios activos → con cuenta → han entrado alguna vez → con avisos activados.
  "Socios activos" = `players` con `activo`, sin `de_prueba` ni `invitado` (lo de siempre).
  Avisos = cuentas de socios activos con al menos un dispositivo en `push_subscriptions`
  (cambiado al construir: antes eran dispositivos, y con dos móviles una cuenta contaba dos veces).
- **"Les falta cuenta (N)"**: nombres de los socios activos sin cuenta vinculada,
  ordenados por nombre, plegable si son muchos. Nombre con `nombreVisible` (mote si lo
  tiene, como en el resto de la app).
- **"No entran desde hace más de 3 semanas (N)"**: socios con cuenta cuya última
  visita (`max(dia)` de `uso_socios_dia`) es de hace más de 21 días, o que no han entrado
  nunca; con "hace X días" / "nunca". *21 días: decisión mía, constante en el código.*
- **"Hoy han entrado"** se queda como está, y **"En línea ahora"** también.
- **Últimas bajas**: las 5 más recientes con fecha y quién la hizo (ver punto 4). Las de
  antes de este cambio, "sin fecha registrada".

### 2. ¿Se usa? (periodo Día / Semana / Mes, como hoy)
- Las cifras del periodo en curso (activos, nuevos, entran al día, tiempo por socio,
  preguntas a la IA), **cada una con una flecha de tendencia** (▲ / ▼ / =) y la
  diferencia frente al **mismo tramo del periodo anterior**: si la semana va por el
  miércoles, se compara con lunes-miércoles de la semana pasada. Comparar un periodo a
  medias con uno entero haría que todo saliera siempre a la baja.
- **Gráfico de barras de socios activos** por periodo (14 días / 12 semanas / 12 meses),
  el periodo en curso destacado. SVG pintado en el servidor, con los tokens de color;
  sin librería de gráficos.

### 3. ¿Qué se usa? (mismo periodo)
Barras horizontales con el recuento del periodo en curso y su tendencia, agrupado por
zona del club (todas las fechas ya existen en la base):
- **Interclubs**: socios distintos que han contestado la disponibilidad (`availability.player_id`
  con `updated_at` en el tramo; cambiado al construir: contar filas daba ~10 por socio, una
  por jornada), convocatorias
  publicadas (`lineups.publicada_at`).
- **Torneos del club**: inscripciones (`club_tournament_players.created_at`), resultados
  apuntados por los jugadores (`club_pairings.firmado_en` con firma `rival`/`solo`;
  cambiado al construir: la 0057 borra `propuesto_en` al confirmar).
- **Partidas**: en vivo (`live_games`), retos (`challenges`), subidas (`games`).
- **Chat** (`live_chat`), **IA** (`uso_diario.mensajes_ia`), **Noticias** (propuestas
  `noticias.created_at` con origen propuesta; publicadas `publicada_en`).

Sin pantallas ni horas por persona: se mantiene la decisión de privacidad de la 0032.

### 4. Guardar quién da de baja
- Migración **0065**: `players.baja_en timestamptz` y `players.baja_por uuid references
  profiles(id) on delete set null`. Sin cambios de RLS (columnas de una tabla que ya
  tiene las suyas; las escribe el servidor).
- `cambiarActivoSocio`: al dar de baja, guarda `baja_en = now()` y `baja_por = quien lo
  hace` (de `sesionVerificada()`); al reactivar, los pone a null.
- La ficha del socio, para la junta, dice "De baja desde el 12 de diciembre (lo hizo X)".
- El panel lo enseña en "Últimas bajas".

### 5. La tabla de siempre
Se queda, **plegada** en un `<details>` "Ver el detalle por periodo", al final.

## Lo que no entra
Gráficos de líneas o librerías de gráficos; exportar a CSV; historial completo de altas y
bajas (solo la última); datos por pantalla o por hora.

## Cómo
Lógica pura con tests en `src/lib/uso/` (embudo, "sin entrar desde", tramo equivalente
del periodo anterior y tendencia, escala del gráfico); consultas en `Promise.all`;
componentes de servidor salvo lo que ya es cliente (`EnLineaAhora`). Móvil primero,
tema oscuro con tokens, sin desbordes a 375 px.
