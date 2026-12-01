# Google Play: estudio de viabilidad (2026-12-01)

Pregunta del propietario: ¿se puede publicar la app del club en Google Play de forma que
**la misma cuenta y los mismos datos** valgan en la web y en la app? Qué opciones hay,
cuánto cuesta cada una, cuál recomiendo y qué pasos hay que dar.

Esto es un **estudio, no la spec**: no se construye nada hasta que el propietario cierre
las decisiones abiertas (al final) y apruebe el diseño. Los datos de Google llevan la
fuente al lado y se consultaron el 2026-12-01; lo que no se pudo confirmar en una fuente
oficial está marcado **[sin confirmar]**.

## Respuesta corta

**Sí es viable, y por el camino barato: una TWA (Trusted Web Activity).** La app de Play
es un "envoltorio" de unos pocos KB que abre nuestra propia web a pantalla completa con el
Chrome del móvil. Lo que se ve es exactamente la PWA de hoy: **misma web, misma base de
Supabase, misma cuenta**. Ni siquiera hay que "sincronizar" nada, porque no hay dos copias.
Cada despliegue en Vercel llega a la app al momento, sin pasar por la tienda.

- **Dinero**: 25 US$ una sola vez (cuenta de desarrollador). Si se abre a nombre del club,
  el número D-U-N-S puede ser gratis o costar 9 € + IVA.
- **Trabajo en el repo (Claude)**: el envoltorio es poco. **Lo que lleva tiempo son los
  requisitos de Google que hoy la app no cumple**: política de privacidad, borrar la
  cuenta desde la app, y poder denunciar o bloquear en el chat de partida.
- **Trabajo del propietario**: unas horas de formularios en Play Console, repartidas en
  **3 a 5 semanas de calendario**. La espera la ponen Google (una prueba cerrada de 14
  días seguidos con 12 personas, si la cuenta es personal) o el D-U-N-S (hasta 2 semanas,
  si la cuenta es del club).

**Antes de decidir, un dato incómodo** (auditoría de hoy): 11 cuentas de 42 socios, y 6
socios distintos entraron en todo noviembre. Hoy la app ya se instala desde Chrome con un
botón (`InstalarApp`). Una ficha en Play da confianza ("está en la tienda") y facilita
encontrarla, pero **no trae socios por sí sola**. Si el objetivo es que la usen más, lo
que mueve la aguja puede ser otra cosa, y la ficha en Play debería ir junto a eso.

## Cómo está hoy la PWA (lo que la TWA aprovecha)

| Pieza | Estado | Para la TWA |
|---|---|---|
| `public/manifest.json` | nombre, nombre corto, `start_url: /club`, `standalone`, colores, iconos 192/512 y uno *maskable* de 512 | Vale. Conviene añadir `id`, `scope`, `description` y `lang` (5 minutos) |
| Service worker (`public/sw.js`) | página sin conexión para navegaciones, push, rescate de suscripción (`pushsubscriptionchange`) | Vale: es lo que hace la web instalable, y la TWA pide lo mismo |
| Dónde se registra el service worker | solo dentro de `/club` (`PushSubscriber`) | Vale: la app arranca en `/club` |
| Avisos push | Web Push con VAPID; la lista de servicios (`src/lib/push/servicios.ts`) ya incluye `fcm.googleapis.com`, que es el que usa Chrome en Android | **Sin cambios en el servidor.** Con la "delegación de notificaciones" salen como avisos de la app y no de Chrome. Hay que probarlo en un móvil real con Android 13+: hay informes no oficiales de fallos |
| `/.well-known/assetlinks.json` | **no existe** (404 en producción) | **Falta.** Es el fichero que demuestra a Android que la app y la web son del mismo dueño; sin él, la app enseña la barra de direcciones como si fuera un navegador |
| Sesión | cookies de Supabase en el navegador | En la TWA la sesión vive en Chrome: quien ya entró en Chrome entra directo en la app |
| Dominio | `fomento-gandia-chess-swart.vercel.app` | Funciona, pero **el dominio va grabado en la app**. Si algún día el club usa un dominio propio, hay que publicar una versión nueva del envoltorio. Mejor decidirlo ANTES |
| Ficha de prueba | `players.de_prueba` (0040) ya existe | Sirve para la cuenta que Google exige para revisar la app |

Rendimiento y accesibilidad (Lighthouse de hoy): 98–100 en móvil en las páginas públicas.
Google exige que la TWA cumpla los criterios de "instalable", que ya se cumplen; no hay
puntuación mínima.

## Las tres opciones

| | **TWA** (Bubblewrap o PWABuilder) | **Capacitor** | **App nativa** (React Native / Kotlin) |
|---|---|---|---|
| Qué es | Envoltorio que abre nuestra web en Chrome a pantalla completa | Una app que lleva la web empaquetada dentro, con acceso a APIs nativas | Una app nueva, escrita aparte |
| Datos y cuenta compartidos con la web | De serie: es la misma web | Sí (mismo Supabase), pero el login y la sesión hay que rehacerlos dentro de la app | Sí (mismo Supabase), rehaciendo login, pantallas y lógica |
| Avisos push | Los Web Push de hoy | **Otro sistema**: Firebase Cloud Messaging, con su propio registro de móviles en el servidor | Igual que Capacitor |
| Cambios en la web | Llegan solos | Hay que publicar versión nueva en la tienda para casi todo | Siempre por la tienda |
| Encaje con Next | Total | Malo: Capacitor quiere la web **empaquetada**, y la nuestra depende del servidor (86 acciones de servidor, páginas que se generan en cada visita). Cargar la web remota (`server.url`) "no está pensado para producción" según su propia documentación | Nada que reaprovechar de la interfaz |
| Esfuerzo | Días (la mayor parte, requisitos de Google) | Semanas, más mantener dos sistemas de push | Meses: es rehacer las 48 pantallas |
| Cuándo compensa | Cuando la app ES la web | Si hiciera falta algo que la web no puede (Bluetooth, contactos, widgets…) o si se quisiera también el App Store de Apple | Para un club de 42 socios, nunca |

**Recomendación: TWA.** Es la única opción que cumple "misma cuenta y mismos datos" sin
duplicar nada, y la app no necesita ninguna función que la web no tenga ya. La app nativa
es desproporcionada: rehacer meses de trabajo para un resultado que el socio no notaría.
Capacitor solo tendría sentido si un día se quisiera publicar en el App Store: Apple
rechaza las apps que son solo una web (directriz 4.2) y ahí sí haría falta algo nativo
**[a revisar si llega el caso]**. Para iPhone se sigue como hoy: la PWA instalada desde
Safari, que ya recibe avisos desde iOS 16.4.

**Con qué herramienta: PWABuilder** (web, gratis, de Microsoft). Se pega la dirección,
se eligen opciones y descarga un zip con la app firmada (`.aab`), la llave de firma y el
`assetlinks.json`. Por dentro usa Bubblewrap, la herramienta de Google, y genera el nivel
de Android que Play exige hoy (API 36). Bubblewrap a pelo pide instalar Java 17 exacto y
el SDK de Android en una ruta **sin espacios** (la carpeta del proyecto, "APP-WEB Chess",
los tiene). Para una primera vez, PWABuilder ahorra esa instalación.

## Lo que exige Google Play, y cómo está el club

| Requisito | Qué pide | Hoy | Quién |
|---|---|---|---|
| Cuenta de desarrollador | 25 US$ una vez, mayor de 18, identidad verificada ([fuente](https://support.google.com/googleplay/android-developer/answer/6112435)) | — | Propietario |
| Tipo de cuenta | **Personal**: en la ficha sale su **nombre legal, país y correo** de desarrollador ([fuente](https://support.google.com/googleplay/android-developer/answer/13628312)). **Organización**: exige D-U-N-S y enseña **dirección, teléfono y correo** del club | Decisión abierta | Propietario / junta |
| Prueba cerrada | Solo cuentas personales nuevas: **12 personas apuntadas durante 14 días seguidos** antes de poder publicar ([fuente](https://support.google.com/googleplay/android-developer/answer/14151465)). Que las de organización estén exentas: **[sin confirmar]** en fuente oficial | Hay 10 socios con ficha: harían falta más (familiares, amigos) | Propietario |
| Nivel de Android | Apps nuevas, API 36 desde el 31-08-2026 ([fuente](https://developer.android.com/google/play/requirements/target-sdk)). **Sube cada año**: habrá que regenerar el envoltorio una vez al año | PWABuilder/Bubblewrap actuales ya generan API 36 | Claude prepara, propietario sube |
| Política de privacidad | URL pública, enlazada en la ficha y **dentro de la app** ([fuente](https://support.google.com/googleplay/android-developer/answer/9859455)) | **No existe** (también la pide el RGPD; ver la auditoría) | Claude redacta el borrador, la junta lo aprueba |
| Data safety | Qué datos se recogen, para qué, si van cifrados y si se pueden borrar ([fuente](https://support.google.com/googleplay/android-developer/answer/10787469)). Si no cuadra con la realidad, Google bloquea actualizaciones | — | Claude prepara las respuestas, propietario las rellena |
| Borrar la cuenta | Botón dentro de la app **y** una página web para pedirlo ([fuente](https://support.google.com/googleplay/android-developer/answer/13327111)) | **No existe**: hoy lo hace el admin a mano | Claude |
| Contenido de usuarios | El chat de partida es mensajería entre dos: Google pide **poder bloquear** a un usuario, **denunciar** contenido y unas **normas aceptadas** antes de publicar nada ([fuente](https://support.google.com/googleplay/android-developer/answer/9876937)). Las noticias propuestas ya pasan por la junta antes de verse | **Falta** bloquear, denunciar y las normas | Claude |
| Público y menores | Se declaran tramos de edad. Con **menores de 13** se aplica la política de Familias, que **prohíbe que la app sea "solo una web"** ([fuente](https://support.google.com/googleplay/android-developer/answer/9893335)): eso descarta la TWA. PWABuilder lo avisa: una PWA no puede dirigirse a niños. Con 13–17 Google puede tratarlo como menores según el país **[sin confirmar para España]**. Declarar 18+ cuando hay socios Sub-18 sería falso, y eso es causa de retirada | Decisión abierta: ¿hay socios menores de 13 que usen la app? | Propietario |
| Clasificación de contenido | Cuestionario IARC; sin él, la app se retira ([fuente](https://support.google.com/googleplay/android-developer/answer/9898843)) | — | Propietario (Claude prepara las respuestas) |
| Acceso para la revisión | Una cuenta que funcione, con instrucciones ([fuente](https://support.google.com/googleplay/android-developer/answer/10788890)) | El registro va con código y aprobación de ficha: hay que darle a Google una cuenta **ya aprobada**, vinculada a una ficha de prueba (`de_prueba`) | Claude crea la cuenta con un script; propietario pega los datos en Play Console |
| "Solo una web" | Prohibido si no eres el dueño de la web, o si tiene muy poco contenido ([fuente](https://support.google.com/googleplay/android-developer/answer/9899034), [fuente](https://support.google.com/googleplay/android-developer/answer/9898783)) | Somos los dueños (lo demuestra `assetlinks.json`) y la app tiene login, partidas en vivo, chat y avisos. **Riesgo bajo** | — |

**Datos que habría que declarar en Data safety** (de lo que la app guarda hoy): nombre y
correo (cuenta), foto de perfil, partidas y su chat, disponibilidad e inscripciones, uso
diario (qué socio entró qué día, sin IP), la suscripción de avisos y los fallos de la app
(sin quién ni IP). Todo cifrado en el viaje (HTTPS). Supabase, Vercel y Google (Gemini, para
el asistente y las noticias) **tratan datos por encargo del club**; según Play, eso cuenta
como "proveedor de servicios", no como "compartir" **[confirmar al rellenarlo]**.

## Coste y calendario

- **Dinero**: 25 US$. D-U-N-S, si se abre a nombre del club: gratis en 10–14 días o 9 € +
  IVA al momento con Informa D&B. Que una asociación (CIF que empieza por G) tenga la vía
  gratis: **[sin confirmar]** (teléfono de Informa: 900 176 076).
- **Calendario realista: 3–5 semanas**, casi todo esperas:
  1. Requisitos en el repo (privacidad, borrar cuenta, chat, normas) mientras se abre la
     cuenta.
  2. Prueba cerrada: 14 días seguidos (cuenta personal), o D-U-N-S: hasta 14 días (cuenta
     del club).
  3. Revisión de Google: de días a una semana **[varía]**.
- **Mantenimiento**: regenerar el envoltorio una vez al año (nivel de Android), guardar la
  llave de firma (si se pierde, no se puede actualizar el envoltorio), y mantener al día
  la política de privacidad y Data safety cuando la app recoja algo nuevo.

## Pasos (borrador; el plan detallado sale después de aprobar la spec)

**A. En el repo (Claude), que además mejora la web aunque no se publique en Play**

1. Página pública `/privacidad` con el borrador de la política (datos reales de la app)
   y enlace desde el pie de las públicas, desde el registro y desde Perfil.
2. "Borrar mi cuenta" en Perfil, y una página pública que explique cómo pedirlo.
3. Chat de partida: botón para silenciar o bloquear al rival y otro para denunciar un
   mensaje (le llega a la junta como aviso).
4. Normas de convivencia que se aceptan al registrarse.
5. Manifest completo (`id`, `scope`, `description`, `lang`) y la ruta
   `/.well-known/assetlinks.json` (al principio vacía; se rellena en el paso C.4).
6. Script que crea la cuenta de revisión de Google con una ficha `de_prueba`.

**B. Cuentas (propietario)**

1. Decidir cuenta personal o del club (ver decisiones abiertas). Si es del club: pedir el
   D-U-N-S en informa.es con el CIF del club.
2. Ir a <https://play.google.com/console/signup>, entrar con la cuenta de Google que se
   vaya a usar para siempre (mejor una del club que una personal), elegir el tipo, pagar
   los 25 US$ con una tarjeta que no sea de prepago y completar la verificación de
   identidad. Si es personal, instalar la app "Google Play Console" en un Android y
   verificar el móvil desde ella.

**C. La app (Claude prepara, propietario sube)**

1. En <https://www.pwabuilder.com>: pegar la dirección de la web, "Package for stores" →
   Android → Google Play. Opciones: nombre del paquete (por ejemplo
   `es.fomentogandia.ajedrez`, **no se puede cambiar nunca**), "Notification delegation"
   activada, y que **genere una llave nueva**. Descargar el zip.
2. **Guardar el zip fuera del repo** (el repo es público): la llave y su contraseña, en
   dos sitios privados distintos.
3. En Play Console: "Crear aplicación" → nombre, idioma español, "Aplicación", "Gratis" →
   aceptar las declaraciones. En "Pruebas" → "Pruebas internas" → "Crear versión" → subir
   el `.aab` del zip.
4. En "Configuración" → "Integridad de la aplicación" → "Firma de aplicaciones", copiar la
   huella **SHA-256 del certificado de la clave de firma de la app** (la de Google, no la
   del zip) y pasársela a Claude. Claude la pone en `assetlinks.json` junto con la de la
   llave del zip; el propietario hace `git push`.
5. Instalar desde la prueba interna en un Android y comprobar: sin barra de direcciones,
   sesión, avisos (pedir permiso, recibir uno de prueba desde Admin → Push).

**D. La ficha y los formularios (propietario, con las respuestas que prepara Claude)**

1. "Ficha de Play Store principal": descripción corta y larga, icono 512×512, gráfico de
   funciones 1024×500 y al menos 2 capturas de móvil (Claude las prepara).
2. "Contenido de la aplicación": política de privacidad (URL de A.1), acceso a la app
   (cuenta de A.6), anuncios (no), clasificación de contenido, público objetivo, Data
   safety (con la URL de borrar cuenta de A.2), aplicaciones de gobierno (no), funciones
   financieras (no), salud (no).
3. Si la cuenta es personal: "Prueba cerrada" con 12 personas o más (sus correos de
   Google en una lista) durante 14 días seguidos, y pedir el acceso a producción.
4. "Producción" → "Crear versión" → enviar a revisión.

## Decisiones abiertas (del propietario)

1. **Para qué se quiere la app en Play.** Cambia qué se prioriza: si es para que más
   socios la usen, la ficha en Play es una pieza más junto a otras; si es imagen del club
   o comodidad para los que ya la usan, basta lo de arriba.
2. **¿Hay socios menores de 13 que usen o vayan a usar la app?** Si los hay, la TWA queda
   descartada por la política de Familias y habría que replantearlo entero.
3. **Cuenta personal o a nombre del club.** Personal: más rápida de abrir, pero sale el
   nombre legal y el correo de quien la abra, y hay prueba cerrada de 14 días. Del club:
   hace falta el D-U-N-S (y el CIF) y sale la dirección y el teléfono del club.
4. **¿Dominio propio antes de publicar?** El dominio queda grabado en la app; cambiarlo
   después obliga a publicar otra versión.
