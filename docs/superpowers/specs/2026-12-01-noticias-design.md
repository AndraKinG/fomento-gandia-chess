# Noticias del club — diseño

Fecha: 2026-12-01 · Estado: borrador para aprobar · Pedido por el propietario.

## Para qué

El propietario quiere que "cada X tiempo salgan noticias del club": resultados de torneos
donde han ido socios, fichajes, torneos internos y de fuera. Es como un blog: una lista de
tarjetas (imagen, titular y un trozo de texto) y, al pulsar, la noticia entera.

El motivo es que **la web pública no se quede quieta**. Desde el 2026-11-30 la portada la
ve Google, y quien llega tiene que ver que el club está vivo.

Dos ideas del propietario mandan sobre todo lo demás:

1. **Las noticias salen solas**, a partir de lo que pasa en el club, y **los socios también
   pueden proponerlas**.
2. **Nada sale a la web sin que la junta lo revise antes.**

## Objetivos

- Borradores automáticos para lo que la app ya sabe: la crónica semanal del Interclubs y
  el final de cada torneo del club.
- Cualquier socio con ficha aprobada puede proponer una noticia, con foto opcional.
- La junta revisa cada borrador (edita, cambia la foto, publica o descarta) y recibe un
  aviso cuando hay algo pendiente.
- Página pública `/noticias` con las tarjetas, una página por noticia, y las tres últimas
  en la portada.

## Lo que NO entra (por ahora)

- Comentarios, "me gusta", boletín por correo, RSS, publicar en redes sociales.
- Borradores automáticos de **torneos de fuera**: la app sabe quién va, pero no cómo le
  fue. Eso llega como propuesta de un socio.
- Borradores automáticos de **fichajes**: decisión del propietario. "Sería si se quiere
  destacar, no todo aquel que entre". Llegan como propuesta, igual que cualquier otra.
- Galerías de varias fotos, editor con formato (negritas, enlaces) y traducción al
  valenciano.

## Lo que sería un fracaso aunque funcione

- **Que se publique un dato inventado.** La IA redacta, pero solo con los datos que le pasa
  la app, y la junta ve esos datos junto al borrador para comprobarlo.
- Que algo llegue a la web sin que lo haya publicado una persona de la junta.
- Que salga en público una ficha de pruebas (`players.de_prueba`) o un socio dado de baja
  como si fuera actual.
- Que a la junta le lluevan avisos: uno por borrador nuevo, no uno por cada cambio.
- Que la portada o `/noticias` se vuelvan lentas por fotos enormes.
- Que entre en el repo (público) cualquier dato de contacto de un socio.

## Enfoque elegido: A, la IA redacta los borradores automáticos

Se consideraron tres formas:

- **A. Borradores redactados por Gemini (elegida por el propietario).** La app reúne los
  datos reales y Gemini escribe una crónica que se lee como de persona. Si Gemini falla,
  el borrador sale con una plantilla fija, así nunca se pierde una noticia. Contra: puede
  colar algún adorno que la junta tenga que quitar.
- **B. Plantillas fijas, sin IA.** Cero sorpresas, pero todas las crónicas suenan igual y
  la junta acabaría reescribiéndolas. Se queda solo como respaldo de A.
- **C. Un blog o Notion aparte.** Descartado: no podría generar borradores con los datos
  del club, y sería otra cuenta que gestionar.

## Cómo funciona

```
  Cron del lunes (Interclubs) ──┐
  Torneo del club → terminado ──┼──► BORRADOR ──► la junta revisa ──► PUBLICADA (web)
  Un socio propone ─────────────┘                 (edita, foto,      └─► o DESCARTADA
                                                   publica/descarta)
```

### Datos

Tabla nueva `noticias` (migración **0053**, con la skill `aplicar-migracion-sql`):

| Columna | Qué es |
|---|---|
| `id` | uuid |
| `slug` | texto único para la URL pública (`/noticias/<slug>`). Se fija al publicar por primera vez y **ya no cambia**, porque el enlace se habrá compartido. |
| `estado` | `borrador` · `publicada` · `descartada` |
| `origen` | `interclubs` · `torneo_club` · `propuesta` |
| `clave_origen` | única y nullable. Evita duplicar borradores automáticos (p. ej. `interclubs:<fecha de la jornada>`, `torneo_club:<id>`). Las propuestas la dejan en null. |
| `titulo`, `entradilla`, `cuerpo` | texto plano. El cuerpo, en párrafos separados por una línea en blanco. **Sin HTML ni Markdown**: se pinta como texto, así no hay forma de colar código. |
| `imagen_ruta` | ruta dentro del bucket `noticias`, o null (entonces se usa la portada por defecto del `origen`) |
| `redactado_por` | `ia` · `plantilla` · `persona` |
| `propuesta_por` | profile que la propuso (null en las automáticas) |
| `revisada_por` | profile de la junta que la publicó o descartó |
| `publicada_en`, `created_at`, `updated_at` | fechas |

**`datos_origen` va en una tabla aparte, `noticias_origen`** (`noticia_id` como clave,
`datos` jsonb), con RLS solo para la junta. *Decisión mía, tras la revisión*: la RLS
filtra filas, no columnas, así que si esos datos fueran en `noticias`, quien lee una
noticia publicada sin sesión los leería también.

**Permisos, en las tres capas de siempre:**
- **RLS**: cualquiera, sin sesión, puede leer las `publicada`; la junta lee todo; el socio
  que propuso lee las suyas.
- **Server actions**: todas las escrituras pasan por acciones que vuelven a comprobar la
  sesión (`sesionVerificada()`) y escriben con service role.
- **UI**: los botones de revisar solo los ve la junta.

**Fotos:** bucket nuevo `noticias`, **público** (la web pública las pinta, y una URL
firmada caducaría). El nombre de cada fichero es aleatorio. Mismo trato que las fotos de
perfil: el navegador encoge la foto antes de subirla (apaisada, ~1600 px de ancho) y el
servidor vuelve a comprobar tipo y tamaño.

**Portadas por defecto:** una imagen por `origen`, dibujada en los colores del club y
servida desde `public/`. Así una noticia sin foto no queda vacía.

### Borradores automáticos

**Crónica del Interclubs.** En el cron director, el **lunes**, después de la
sincronización (las actas pueden llegar tarde el domingo, y el lunes ya está todo). Busca
las jornadas de nuestros equipos de los últimos 7 días que ya tienen resultado y, si no
existe ya una noticia con esa `clave_origen`, crea **un solo borrador para toda la
jornada**, con los equipos que jugaron.

**Si el lunes falta el resultado o el acta de algún equipo** (*decisión mía*): el borrador
sale igual, con los equipos que estén. Los que falten van en los datos como "sin resultado
todavía", para que la junta los vea y los complete a mano si quiere. No se espera, porque
una crónica del sábado publicada el jueves ya no es noticia. Tampoco se regenera más
tarde: la clave es por jornada, y si ya existe no se toca.

Datos por equipo:
- categoría, rival, si jugamos en casa o fuera;
- marcador, usando `marcadorPreferido` (`src/lib/marcador.ts`), que es el que manda en
  toda la app;
- tablero a tablero, sacado de `match_boards`: nuestro jugador, su rival y el resultado,
  marcando las incomparecencias como tales, no como partidas ganadas;
- la posición en la clasificación, si la app la tiene guardada (si no, se omite).

Fuera de temporada no hay jornadas, así que no sale nada.

**Torneo del club terminado.** Cuando `cambiarEstadoTorneo` pasa un torneo a `terminado`,
se crea el borrador con su clasificación final: campeón, podio y número de participantes.
Fuentes de la clasificación:
- **Organizados en la app**: `clasificar()` de `src/lib/club/clasificacion.ts`, la misma
  que pinta la pantalla del torneo.
- **De chesspairings**: la clasificación de su página pública (`chesspairings-publico.ts`).

**Si se vuelve a terminar un torneo** (`terminado` → `en_curso` → `terminado`, que se
puede): si su borrador sigue pendiente, se rehace con los datos nuevos; si ya está
publicado o descartado, no se toca. **Un torneo con menos de 2 jugadores o sin ningún
resultado no genera borrador.** *Decisiones mías.* La redacción va **después de contestar** a quien
pulsó el botón (`after()` de Next; comprobar la guía de Next 16), para que no tenga que
esperar a Gemini.

**Quién sale y con qué nombre:** fuera las fichas de pruebas y los socios dados de baja.
En público se usa el **nombre oficial** (`players.nombre`, presentado como "Nombre
Apellidos"), **no el mote**. *Decisión mía*: el mote es cosa de dentro del club, y los
nombres oficiales ya los publican la FACV y chess-results. La junta puede cambiarlo al
revisar.

**Menores** (decisión del propietario, 2026-12-01): la app no sabe la edad de nadie, así que
no filtra. **Los nombres salen**, que ya los publican la FACV y chess-results. **Las fotos de
menores, solo con permiso de su familia**: la pantalla de revisión lo recuerda junto al
botón Publicar, cada vez que la noticia lleve foto.

**Redacción.** Módulo nuevo `src/lib/noticias/redactar.ts`. Llama a Gemini **sin
herramientas**, con el mismo modelo y suplente que el asistente (`LLM_MODEL`). Recibe los
datos en JSON y devuelve `{ titulo, entradilla, cuerpo }`. Instrucciones:
- en español;
- solo con los datos dados: si falta un dato, no se menciona;
- tono de crónica de club, sin exagerar;
- largo máximo fijado.

Si Gemini falla, o la respuesta no pasa la validación (campos vacíos o demasiado largos),
se usa la plantilla fija (`redactado_por = 'plantilla'`).

**Lógica pura con tests**, como el resto del proyecto:
- qué jornadas tocan y la `clave_origen`;
- montar los datos;
- la plantilla de respaldo;
- validar la respuesta de la IA;
- generar el slug.

La parte que habla con Supabase y con Gemini va aparte.

### Propuestas de los socios

Desde `/club`, un formulario "Proponer una noticia": título, texto y foto opcional. Entra
como `borrador` con `origen = 'propuesta'` y `redactado_por = 'persona'`.

**Tope: 1 propuesta por socio y día**, contada en la base (decisión del propietario,
2026-12-01, "de momento"; empezó siendo 3).

El socio ve sus propuestas y en qué estado están.

**Firma** (decisión del propietario): todas las noticias salen firmadas por el club, se
propongan o las haga la app. En público no aparece quién la propuso; `propuesta_por` solo
sirve para avisarle y para el tope diario.

### Revisión de la junta

Pantalla `/club/noticias`:
- la junta ve los borradores pendientes arriba y las publicadas debajo;
- en cada borrador puede editar título, entradilla, cuerpo y foto, y ve al lado los
  `datos_origen` ("esto es lo que le dimos a la IA");
- botones **Publicar** y **Descartar**;
- una publicada se puede editar o **retirar** (vuelve a `borrador`), y el slug se mantiene.

**Avisos, siempre con `avisar()`:** dos tipos nuevos en `politica.ts`, grupo `gestion`.
- `noticia_pendiente`, a la junta (`member_roles` con rol `junta` o `admin`, más
  `profiles.is_admin`; un helper compartido, sin repetir la consulta), uno por borrador
  nuevo, sea automático o propuesto. Si quien propone es de la junta, no se le avisa a
  sí mismo.
- `noticia_resuelta`, al socio que la propuso, cuando se publica o se descarta. Es el mismo
  patrón que los motes: se avisa al pedir y al resolver.

**Dónde se entra:** desde **Perfil**, con una fila "Noticias del club" para todo socio
(proponer y ver sus propuestas); para la junta, la misma fila dice cuántos borradores hay
pendientes y se destaca si hay alguno. Es el mismo patrón que "Solicitudes de ingreso" y
"Vinculaciones pendientes". *Decisión mía, cambiada al hacer el plan*: el menú ya lleva
ocho entradas. El aviso `noticia_pendiente` lleva directo a la pantalla.

### Web pública

- **`/noticias`**: tarjetas de las publicadas, de la más nueva a la más vieja (foto,
  titular, entradilla, fecha), 12 por página.
- **`/noticias/<slug>`**: la noticia entera, con foto, fecha y cuerpo. La fecha que se enseña (aquí y
  en las tarjetas) es la de publicación; en `/club/noticias` cada borrador enseña cuándo se creó. `metadata` con su
  título, descripción e imagen OG, para que se vea bien al compartirla por WhatsApp.
- **Portada**: sección "Noticias." con las tres últimas y un enlace a `/noticias`. **Si
  no hay ninguna publicada, la sección no aparece.**
- **Para Google**: `robots.ts` ya deja entrar a `/noticias` (permite todo menos la zona de
  socios, la cuenta y la API), y `sitemap.ts` añade
  `/noticias` y cada noticia publicada.
- **Fotos**: con `next/image` y `sizes`, como el logo de la portada, para que el móvil no
  descargue la versión grande.
- Sigue valiendo la CSP con nonce: si se añade algún `<script>` (p. ej. JSON-LD
  `NewsArticle`), lleva el nonce.
- Al publicar, retirar o editar se revalidan la portada, `/noticias` y la noticia.

## Lo que queda a quien lo construya

- La forma exacta de las pantallas, dentro de la identidad visual y los componentes
  existentes (`Contenedor`, `BotonAccion`, `loading.tsx`).
- El formato exacto del slug, el límite de caracteres de cada campo y el texto de las
  instrucciones a Gemini.
- Cómo se dibujan las portadas por defecto.
- El reparto en tareas del plan.

## Docs a actualizar al terminar

`docs/decisiones.md` (sección nueva), `CLAUDE.md` (una línea), `ESTADO.md` y la migración
0053 en la lista de aplicadas.
