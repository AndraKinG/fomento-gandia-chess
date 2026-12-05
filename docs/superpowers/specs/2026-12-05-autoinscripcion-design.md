# Los socios se apuntan solos a un torneo del club — diseño corto

Fecha: 2026-12-05. Aprobado por el propietario en el chat ("me encaja así, hazlo").

## Por qué

Hasta hoy solo la junta inscribe (casillas en la pantalla del torneo). El propietario creó
un torneo de prueba y vio que el enlace que se comparte no deja apuntarse a nadie: quien lo
abre ve el torneo, pero tiene que pedir a la junta que lo marque. Con la tarjeta "Tu mesa"
los jugadores ya apuntan sus resultados; apuntarse es el paso que faltaba.

## Qué se hace

1. **Botón "Apuntarme" / "Desapuntarme"** en la página del torneo, para cualquier socio con
   ficha aprobada, solo mientras el torneo está en `inscripcion`. Desaparece al generar la
   ronda 1 (la lista se cierra, como hoy).
2. **Cada uno solo a sí mismo.** La junta conserva su lista de casillas (a cualquiera,
   también a socios sin cuenta).
3. ~~**También en torneos de ChessPairings**~~ **CORREGIDO en la revisión (2026-12-05):
   solo en los de la app.** El diseño citaba la 0050, pero el 2026-10-07 el propietario
   decidió que en los de ChessPairings las inscripciones van por sus bases (WhatsApp) y
   la lista de inscritos de la app ni se enseña allí; un "Apuntarme" escribiría en una
   lista que nadie ve. Si se quiere, se reabre esa decisión aparte.
4. **El servidor lo comprueba todo**: sesión verificada con ficha propia, torneo en
   `inscripcion` y sin rondas, ficha activa (no de baja). La escritura va con la clave de
   servicio tras esas comprobaciones (mismo patrón que la 0057). **Sin migración.**
5. **Sin aviso a la junta** por cada inscripción (ruido en la bandeja); la junta ve la
   lista de inscritos.

## No objetivos

- Ver el torneo sin cuenta: el enlace sigue pidiendo cuenta y ficha aprobada.
- Un interruptor por torneo para abrir o cerrar la autoinscripción.
- Plazas máximas o fecha límite de inscripción.

## Enfoques

- **(Elegido) Acción con clave de servicio y comprobaciones en el servidor.** Sin
  migración, mismo patrón que las propuestas de resultado (0057).
- Policy RLS nueva de insert/delete para el propio socio: exige migración, y la condición
  "torneo en inscripción y sin rondas" en una policy es más difícil de leer y probar.
- Que la junta siga inscribiendo y el socio "pida" plaza: más pasos para todos; el
  propietario quiere que se apunten solos.

## Decisiones de quien construye (calls de Claude)

- **Carrera con la ronda 1** (sin migración): `generarRonda` leía la lista ANTES de
  reclamar el torneo, y lo que cambiara en ese hueco se perdía (ya le pasaba a la lista de
  la junta). Ahora, ya reclamado, la vuelve a leer y si no es la misma vuelve a
  "Alguien se ha apuntado o desapuntado justo ahora…"; también para si la fila de un
  inscrito desaparece al escribirle el TPN. **No vuelve a inscripción** (otra llamada a
  la vez podría estar escribiendo su ronda 1): se queda en curso sin rondas y la junta
  pulsa otra vez. La relectura va en TODA llamada de ronda 1, no solo en la que reclama. Lo que llegue después de esa
  segunda lectura lo arregla `apuntarme`: si tras escribir el torneo ya no está en
  inscripción, espera (hasta ~6 s) a ver la ronda 1 y decide por ella
  (`desenlaceTrasEmpezar`): quien se apuntó y no sale se quita, quien se desapuntó y sí
  sale vuelve con su misma fila (TPN incluido). Si no se aclara, avisa y no toca nada.
- **De baja**: no se apunta (se le dice por qué en vez del botón), pero sí puede
  desapuntarse si seguía dentro.
- **Fichas de prueba** (0040): se pueden apuntar solas, como cualquiera. Es la cuenta
  de pruebas del propietario y sirve justo para probar esto; la junta ya podía
  inscribirlas.
- Las reglas de "¿puede apuntarse / desapuntarse?" van en un módulo puro con pruebas
  (`src/lib/torneos/autoinscripcion.ts`, `motivoParaNoApuntarse` y `mostrarApuntarme`),
  y la pantalla y la acción usan las mismas.
- El ELO de partida, el mismo que pone la junta (`ELO_POR_DEFECTO`).
