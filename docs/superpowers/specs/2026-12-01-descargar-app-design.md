# Descargar la app: página pública `/app` (diseño corto, 2026-12-01)

Aprobado por el propietario el 2026-12-01 ("Sí, adelante" al enfoque A y al boceto).

## Por qué

El club va a hacer promoción para que los socios se bajen la app. La gente no entiende
qué es una PWA, y la guía de instalar (`InstalarApp`) **solo se ve después de entrar con
cuenta** y es todo texto. Quien llega por la promo (un cartel, un mensaje de WhatsApp) no
la encuentra nunca. Google Play queda aplazado (estudio en
`2026-12-01-google-play-estudio.md`).

## Objetivo, y lo que no

- **Sí**: que cualquiera, sin cuenta y con cualquier móvil, vea en una página qué tocar
  para tener la app, con dibujos y en su propio móvil (no los pasos de todos).
- **Sí**: se dice "descargar", no "instalar": es la palabra que se entiende.
- **No**: Google Play, vídeos grabados, ni cambiar cómo funciona la app instalada.
- **Fracaso aunque funcione**: que alguien que viene de WhatsApp no sepa salir de
  WhatsApp, o que la página afirme "ya la tienes" cuando no se puede saber.

## Enfoques considerados

- **A. Página pública `/app` con pasos dibujados según el móvil — ELEGIDO.** Sirve para
  la promo (enlace corto y QR) y para quien aún no tiene cuenta.
- B. Solo mejorar la tarjeta de dentro de la app: no llega a quien viene de la promo.
- C. Vídeo o GIF grabado: pesa y caduca con cada cambio de menús de los móviles.

## Diseño

- **Ruta `/app`**, pública (como `/unirse`), en el sitemap. Enlace corto para el cartel.
- **Detecta el móvil** (lógica pura y probada, sacada de `InstalarApp`) y enseña UN
  bloque:
  - *Android con Chrome* (o cualquier navegador que dé el aviso de instalar): botón
    grande "Descargar la app" que abre la instalación de verdad, con los pasos de menú
    dibujados debajo por si el botón no sale.
  - *Android con Samsung Internet o Firefox*: sus pasos de menú, dibujados.
  - *iPhone con Safari*: tres pasos dibujados (Compartir → "Añadir a pantalla de inicio"
    → abrirla desde su icono) y la nota de que en iPhone hace falta para recibir avisos.
  - *iPhone con otro navegador*, o *dentro de WhatsApp/Instagram*: primero el botón
    "Abrir en Safari/Chrome" y "Copiar enlace"; después, los pasos.
  - *Ordenador*: el QR para escanearlo con el móvil y, si el navegador lo permite, el
    botón para instalarla también en el ordenador.
  - *Ya dentro de la app instalada*: "Ya la tienes" y el enlace para entrar.
- **Abajo, siempre**: "Cómo se hace en cada navegador" plegado (la lista de hoy), y
  "Para entrar necesitas tu cuenta del club: créala con el código del club" con enlaces
  a entrar y a registrarse.
- **QR**: SVG estático en `public/qr-app.svg` apuntando a `${URL_APP}/app`, descargable
  desde la página para imprimir el cartel.
- **La página registra el service worker** (el mismo `sw.js`): sin él, Chrome no da el
  aviso de instalar fuera de `/club`, que es donde se registra hoy.
- **Enlaces a `/app`**: portada (junto a "Ya soy socio ›", en la sección final y en el
  pie), `/unirse` (en "¿Qué pasa después?") y la guía de la app.
- **La tarjeta de dentro (`InstalarApp`)** usa los mismos pasos dibujados del móvil
  detectado en vez del párrafo de texto, y enlaza a `/app` para la lista completa.

## Decisiones de Claude (corregibles)

- Dibujos como SVG en línea con `currentColor`, al estilo de `Iconos.tsx`: siguen el tema
  claro/oscuro y no caducan como una captura.
- El QR se genera una vez y se guarda como fichero; si cambia el dominio, se regenera
  (orden apuntada en la página).
- `/app` y no `/descargar`: más corto para el cartel.
