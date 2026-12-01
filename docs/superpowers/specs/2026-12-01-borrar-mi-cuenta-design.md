# Borrar mi cuenta (diseño corto, 2026-12-01)

Aprobado por el propietario el 2026-12-01 ("sí, constrúyelo").

## Por qué

Pendiente 2 de la auditoría del 2026-12-01: hoy un socio que quiere irse depende de que el
admin lo borre a mano en Supabase. Es un derecho (RGPD, supresión) y lo menciona la
política de privacidad en preparación (`docs/referencia/politica-privacidad-borrador.md`).
También lo exigiría Google Play si un día se retoma.

## Qué hace

- **Dónde**: al final de Perfil (`/club/perfil`), plegado en un `details` "Borrar mi cuenta".
- **Confirmación**: escribir `BORRAR` (mayúsculas o minúsculas, sin espacios alrededor) y
  pulsar el botón. Nada se borra con un toque despistado.
- **Se borra**: la cuenta (usuario de Supabase Auth → `profiles` y todo lo que cuelga en
  cascada: suscripciones push, avisos, favoritas, días de uso, rangos, solicitudes de
  vinculación). De su ficha, lo personal que puso él: foto (fichero del bucket `fotos` y
  `players.foto_url`), `aperturas`, `apodo` y `apodo_solicitado`.
- **Se queda**: la ficha (`players`) con el nombre oficial, `activo` sin tocar, y su historial
  de competición (resultados, actas, partidas, inscripciones): son datos del club y de la
  FACV. Las noticias que propuso quedan sin autor (`on delete set null`, ya en la 0053). Puede
  volver a registrarse con el código del club y pedir vincularse a la misma ficha.
- **Protección**: si es el ÚNICO administrador (por `profiles.is_admin` o rol `admin`), no se
  deja: el club se quedaría sin nadie que lo gestione. Mensaje claro de por qué.
- **Después**: se cierra la sesión en este navegador y se le lleva a `/login` con el aviso
  "Tu cuenta se ha borrado".
- **Sin migración**: todas las claves que apuntan a `profiles` ya son `cascade` o
  `set null` (revisado el 2026-12-01).

## Enfoques considerados

- **Botón con confirmación escrita — ELEGIDO.** Simple y suficiente con la sesión verificada.
- Pedir la contraseña otra vez: más seguro ante un móvil prestado, pero el socio que no
  recuerda su contraseña (la recuperación está apagada sin SMTP) no podría borrarse.
- Solo "pedirlo por correo": no cumple "desde la app" y depende de que alguien lo atienda.

## Decisiones de Claude (corregibles)

- La acción vive en `src/app/club/perfil/actions.ts` (ahí están las del perfil) y usa
  `sesionVerificada()`: es una acción que escribe.
- La lógica que decide (confirmación válida, ¿es el último admin?) va pura y con tests.
- ~~No se avisa a la junta del borrado.~~ **Cambiado el mismo día a petición del propietario**:
  se avisa a la junta y a los admins (tipo `cuenta_borrada`, grupo `gestion`) con el nombre
  oficial y un enlace a la ficha, solo si el borrado ha ido bien.
