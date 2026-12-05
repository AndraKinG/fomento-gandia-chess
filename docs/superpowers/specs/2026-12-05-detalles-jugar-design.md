# Tres detalles de Jugar — diseño corto

Fecha: 2026-12-05. Pedido del propietario en su lista de notas ("Los 3 detalles ya"),
dentro del rumbo "salirse de ChessPairings y tenerlo todo en la app".

## Qué se hace

1. **Volver al torneo desde su partida.** En `/club/jugar/[id]`, la flecha de volver de
   una partida de torneo lleva al torneo (`/club/jugar/torneos/<id>`); las amistosas
   siguen volviendo a Jugar.
2. **Pedir y aceptar para jugar una partida de torneo.** "Jugar aquí" ya no abre la mesa
   a uno solo: manda una petición al rival (aviso al momento + push `partida_pedida`).
   El rival la acepta desde el aviso, desde Jugar o desde el propio torneo ("Aceptar y
   jugar"), y entran los dos. Colores del emparejamiento y ritmo del torneo, como antes.
3. **Al repositorio solo si se quiere.** Las partidas de torneo ya no se suben solas al
   repositorio. Al acabar cualquier partida en vivo (torneo o amistosa), cada jugador ve
   "Guardar en el repositorio de partidas"; se guarda una vez, a nombre de quien pulsa, y
   el otro ve el enlace. Si es de torneo, también enlaza el "Ver jugadas" del torneo.

## Enfoques

- **(Elegido) Reutilizar la tabla de retos** con `challenges.club_pairing_id` (0059):
  aviso en vivo, número rojo, Aceptar/No, gracias y entrada de los dos ya existen.
  Exige migración (dos columnas).
- Una mesa "en espera" en `live_games`: otro estado más en la tabla que más se toca, y
  rehacer los avisos que los retos ya tienen.
- Sin migración, solo push: no deja ver "estás esperando" ni aceptar desde la app.

## Decisiones de quien construye (calls de Claude)

- **Cualquiera de los dos pide**, no solo blancas: quien llega primero pide, el otro
  acepta. El propietario lo dijo como "blancas solicita"; atarlo a blancas solo haría
  esperar a negras si están ellas antes.
- Rival sin cuenta: no se puede pedir (nadie aceptaría); se le dice que jueguen en el
  tablero y apunten el resultado en "Tu mesa".
- Una sola petición pendiente por emparejamiento (índice único); si los dos piden a la
  vez, el segundo acepta la del primero.
- Las amistosas TAMPOCO se guardaban; ahora se ofrece guardarlas también.
- Las jugadas no se pierden si nadie la guarda: siguen en `live_games` y el botón sigue
  ahí en la partida terminada.
