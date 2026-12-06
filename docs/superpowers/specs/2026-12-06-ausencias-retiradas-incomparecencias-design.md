# Descansos pedidos, retiradas, incorporaciones tardías, incomparecencias y cambios a mano

Fecha: 2026-12-06. Aprobado por el propietario en el chat ("sí, me vale, hazlo").

## Por qué

El club quiere dejar ChessPairings y llevar sus torneos presenciales enteros en la app. Al
comparar las dos (2026-12-06) faltaban cinco cosas que pasan en cualquier torneo del club:
alguien que no puede venir a una ronda, alguien que lo deja a medias, alguien que llega
tarde, alguien que no se presenta, y el árbitro que tiene que tocar un emparejamiento.

## Objetivos

1. **Descanso pedido** ("No vengo a la ronda X"), por el propio jugador o la junta, antes de
   que se genere esa ronda. Vale ½ o 0 según una regla que fija la junta en cada torneo.
2. **Retirada**: no se le empareja más; sus partidas jugadas cuentan. La junta la puede
   deshacer.
3. **Incorporación tardía**: la junta apunta a alguien con el torneo empezado.
4. **Incomparecencia** como resultado: gana blancas, gana negras o no vino ninguno.
5. **Cambiar un emparejamiento a mano** (junta), con aviso si crea una revancha o rompe
   colores.

## No objetivos

- Liguilla: solo recibe las incomparecencias. Descansos pedidos, retiradas, tardíos y
  cambios a mano son del suizo (en una liguilla el calendario es fijo desde la ronda 1).
- Torneos de ChessPairings: siguen de solo lectura.
- Que el jugador marque una incomparecencia: es cosa de la junta (árbitro).
- Tabla cruzada, impresión, TRF, categorías: otra tanda.

## Anti-objetivos

- Que una ronda pueda salir con revancha o con alguien dos veces sin que la junta lo haya
  hecho a mano y se le haya avisado.
- Que la clasificación cambie de criterio respecto a la FIDE sin decirlo.

## Reglas (FIDE, leídas el 2026-12-06 en handbook.fide.com)

- **C.04.2 3.3**: quien se sabe que no juega una ronda no se empareja y puntúa 0 salvo que
  el reglamento del torneo diga otra cosa → el reglamento del club es el cupo de ½.
- **C.04.2 3.2**: quien se retira no se empareja más. **C.07 16.1.1**: toda ronda tras la
  retirada es un bye de cero.
- **C.04.2 2.4**: los tardíos no puntúan las rondas que no jugaron (salvo reglamento), y
  reciben un TPN adecuado. **2.3**: los TPN se pueden reasignar, pero no después de
  emparejar la ronda 4.
- **C.04.2 3.4 y 3.5**: solo cuentan las partidas jugadas para colores; dos que no jugaron
  su partida pueden volver a emparejarse → una incomparecencia NO cuenta como rival ni
  como color.
- **C.04.1 regla 4 / C.04.3 C2**: no recibe el bye asignado quien ya lo tuvo o ya sumó sin
  jugar los puntos de una victoria (victoria por incomparecencia).
- **C.04.3 1.4.3**: reciben flotante hacia abajo el bye asignado y quien, sin jugar, suma
  más que una derrota (victoria por incomparecencia, bye pedido de ½). Los demás, ninguno.
- **C.04.2 4.4**: el árbitro solo cambia emparejamientos publicados en casos tasados
  (revancha accidental, tardío, imprevistos) → la app lo permite y avisa; no lo limita.
- **C.07 Art. 16** (desempates con rondas no jugadas), categorías: 16.2.1 bye asignado;
  16.2.2 victoria por incomparecencia; 16.2.3 bye pedido seguido de alguna ronda que no es
  VUR; 16.2.4 derrota por incomparecencia; 16.2.5 bye pedido seguido solo de VUR o en la
  última ronda. VUR = bye pedido o derrota por incomparecencia.
  - Para los RIVALES (16.3): 16.2.1–16.2.4 cuentan con los puntos dados; 16.2.5 como
    tablas.
  - Para el PROPIO (16.4): rival ficticio con sus mismos puntos; tope = puntos ajustados
    del rival que le tocaba (16.2.2/16.2.4) o ½ × rondas (resto).
  - 16.5: con VUR, en el BH-C1 se corta la aportación más baja que venga de una VUR.
  - Art. 6 (encuentro directo) y 7.2 (WON) solo cuentan partidas jugadas.

## Enfoques considerados

1. **Tablas nuevas y columnas** (elegido): tabla `club_tournament_byes` (una fila por
   descanso pedido), `club_tournament_players.retirado_desde` / `entra_en_ronda`, y
   `club_pairings.incomparecencia`. Los puntos NO se guardan: se calculan, como ya pasa con
   el descanso del impar. Cambiar la regla no exige migración.
2. Guardar ausencias como emparejamientos con un solo jugador: descartado; rompe la
   restricción `blancas <> negras`, el trigger de duplicados y a todos los que leen mesas.
3. Valores de resultado nuevos (`'1F'`, `'0F'`, `'0F0F'`): descartado; el `check` y todos
   los consumidores de `resultado` (propuestas, firmas, triggers 0057/0059, partidas en
   vivo) tendrían que cambiar. Con una columna aparte, `resultado` sigue siendo 1/½/0.

## Diseño

### Datos (migración 0060)

- `club_tournaments.byes_medio_punto int not null default 2` (≥ 0): cuántos descansos
  pedidos de ½ tiene cada jugador.
- `club_tournaments.rondas_finales_sin_bye int not null default 1` (≥ 0): en las últimas N
  rondas un descanso pedido vale 0.
- `club_tournament_players.entra_en_ronda int not null default 1` (> 0): primera ronda en
  la que se le empareja. Las anteriores, no jugadas a 0 (salvo descanso pedido).
- `club_tournament_players.retirado_desde int` (null = sigue): primera ronda en la que ya
  no se le empareja.
- Tabla `club_tournament_byes (id, tournament_id, player_id, ronda, pedido_por uuid
  profiles on delete set null, created_at)`, `unique (tournament_id, player_id, ronda)`,
  FK compuesta a `club_tournament_players` con `on delete cascade`. RLS como el resto de
  tablas del torneo: lectura para vinculados y escritura para la junta (`es_junta()`); el
  jugador que lo pide para sí mismo escribe por una acción con clave de servicio.
- `club_pairings.incomparecencia text check in ('blancas','negras','ambas')`: quién NO
  se presentó. Con `'blancas'` el resultado es `'0'`; con `'negras'`, `'1'`; con `'ambas'`
  se guarda `'0'` y los dos puntúan 0 (lo decide el código, ver abajo). Un `check` ata
  resultado e incomparecencia. El trigger de la 0057 NO se amplía (decisión al
  construirlo): fuera del `service_role` solo la junta puede tocar `club_pairings` por la
  RLS, y la junta es justo quien apunta incomparecencias; el `check` basta para que no
  descuadre.

### Lógica pura

- **`src/lib/club/situacion.ts`** (nuevo): para cada ronda generada y cada inscrito, su
  situación: `partida` (rival, color, puntos), `incomparecencia` (rival, color, gana/pierde;
  "ambas" = pierden los dos), `descanso` (el del impar), `pedido` (½ o 0), `fuera` (antes de
  entrar, tras retirarse, o sin mesa y sin motivo: 0), o `pendiente` (mesa sin resultado).
  Los ½ del pedido salen de recorrer sus descansos pedidos por ronda: ½ mientras le quede
  cupo y la ronda no esté entre las finales; si no, 0. Es la ÚNICA fuente de puntos de
  rondas no jugadas: la usan clasificación y emparejador.
- **Clasificación** (`clasificacion.ts`): puntos de todas las situaciones; `jugadas`,
  `victorias` (WON), encuentro directo y estadísticas solo con partidas jugadas; BH/SB con
  el Art. 16 completo (categorías, puntos ajustados para rivales, ficticio con tope, corte
  de VUR en BH-C1). Nueva columna `retirado` para pintar la chapa.
- **Emparejador** (`derivarEstado`): puntos de todo; rivales y colores solo jugadas;
  `haTenidoBye` = descanso del impar o victoria por incomparecencia; flotante "abajo" para
  descanso del impar, victoria por incomparecencia y pedido de ½.
- **`decidirRonda`**: empareja solo a los ACTIVOS de esa ronda (entrados, no retirados,
  sin descanso pedido). Con menos de 2 activos, error. La comprobación "cada inscrito una
  vez" pasa a "cada activo una vez". `repiteEnfrentamiento` ignora incomparecencias.
- **TPN del tardío**: si aún no se ha emparejado la ronda 4, se le coloca por fuerza (misma
  regla de `siembra.ts`) y se renumera; después, va al final.

### Acciones (servidor)

- `pedirDescanso(tournamentId, ronda, fichaJugador?)` / `quitarDescanso(...)`: el jugador
  para sí mismo; la junta para cualquiera. Solo suizo de la app en curso o en inscripción,
  ronda > rondas generadas y ≤ rondas totales, jugador inscrito, activo en esa ronda.
- `retirarJugador(tournamentId, ficha?)` / `deshacerRetirada(...)`: retirarse lo puede
  hacer el propio jugador o la junta; deshacer, solo la junta. `retirado_desde` = siguiente
  ronda sin generar. En inscripción, retirarse = desapuntarse (ya existe).
- `cambiarInscripcion` en curso (suizo): apuntar = incorporación tardía
  (`entra_en_ronda` = siguiente ronda; casilla opcional "contar las rondas perdidas como
  descansos pedidos", que gastan cupo); quitar = retirar.
- `anotarResultado` admite incomparecencia (`'blancas' | 'negras' | 'ambas'`), firma junta.
- `cambiarEmparejamiento(tournamentId, roundId, mesas, descansa)`: suizo, ronda sin
  resultados, sin propuestas y sin partidas en vivo. Reescribe las mesas de la ronda
  (borrar + insertar, porque el trigger de duplicados no deja intercambiar fila a fila) y
  el descanso. Devuelve aviso si hay revancha o colores rotos (tercera seguida o diferencia
  > 2). La UI ofrece "intercambiar dos jugadores" e "invertir colores de una mesa".
- Todo pasa por `refrescar()` → tiempo real.

### Pantallas

- Torneo: tarjeta "Tus ausencias" (pedir/quitar descanso para rondas futuras, "Me retiro"
  con confirmación). La junta, en la lista de inscritos: descansos, retirar/deshacer,
  añadir tardío.
- Rondas: incomparecencias como "+ / −" (y "− / −"); "No juegan: X (descanso pedido ½), Y
  (retirado)". Junta: anotar incomparecencia y "Cambiar emparejamientos".
- Clasificación: chapa "retirado".
- Crear torneo (suizo): los dos números del descanso pedido, con 2 y 1 por defecto,
  editables mientras esté en inscripción (`cambiarFormato`).
- Guía: añadir lo nuevo en Jugar y en Organizar torneos.

## Lo que decide quien lo construye

- Textos exactos, colocación de botones, nombres de funciones internas.
- Cómo se valida en la UI (el servidor manda).

## Riesgos aceptados

- `cambiarEmparejamiento` borra e inserta sin transacción: si falla el insert, se intenta
  reponer lo anterior; si eso también falla, la ronda queda vacía y la pantalla ya lo dice
  ("bórrala y genérala otra vez").
- Un descanso pedido justo mientras la junta genera esa ronda: la ronda se generó con lo
  que había al leer; el descanso se rechaza si la ronda ya existe al escribir (se comprueba
  después de insertar y se deshace).
