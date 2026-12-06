# Torneos del club por parejas — diseño

Fecha: 2026-12-06. Migración 0062.

## Intención

Poder organizar en la app un torneo del club **por equipos de 2** ("jugar por parejas").
La consulta 2v2 (dos contra dos en el mismo tablero) no entra: el propietario la deja
para otro día.

## Decisiones del propietario

| Pregunta | Respuesta |
|---|---|
| Sistema entre parejas | Suizo y liguilla, como los individuales |
| Cómo se gana | Por encuentros: 2 ganar, 1 empatar; desempatan los puntos de las partidas |
| Quién juega en el tablero 1 | Fijo al formar la pareja, todo el torneo |
| Suplentes | No: si falta uno, su partida se pierde por incomparecencia |

## Enfoques considerados

1. **Encuentros como tabla propia** (una fila por encuentro y otra por tablero). Exigía
   duplicar resultados, propuestas, partidas en la app e incomparecencias. Descartado.
2. **Partidas de siempre y encuentros deducidos** (el elegido). Cada encuentro son dos
   `club_pairings` normales; quién juega con quién y su tablero dicen el encuentro, y la
   pareja que no juega descansa. Todo lo que ya funciona por partida sigue igual.
3. **Motor de emparejar propio para equipos**. Innecesario: el holandés y la liguilla
   tratan a cada pareja como un "jugador" si se les da la ronda vista desde las parejas.

## Diseño

- `club_tournaments.por_parejas` (se elige al crear, solo en la app).
- `club_tournament_teams (id, tournament_id, nombre)`, RLS como el resto del torneo.
- `club_tournament_players.team_id` + `tablero` (1 o 2), con clave compuesta al torneo y
  un jugador por tablero.
- Reglas puras en `src/lib/club/parejas.ts`: `parejasListas`, `ordenDeParejas`,
  `encuentrosDeRonda`, `rondaDeParejas`, `partidasDeEncuentros`, `clasificarParejas`.
- `decidirRondaParejas` en `jugar/torneos/decidir-ronda.ts`: torneo visto desde las
  parejas → `decidirRonda` → partidas. Colores: la pareja de blancas lleva blancas en el
  tablero 1 y negras en el 2.
- Orden de las parejas: suma de los TPN de sus jugadores, luego el mejor, luego el nombre.
- Descanso de una pareja = el individual en las dos escalas (1 de encuentro, 1 de partidas).
- Nadie de las dos parejas viene: pierden las dos.
- Clasificación: encuentro, partidas, directo (solo con dos empatadas), Buchholz o
  Sonneborn-Berger, nombre.
- Fuera por parejas: descansos pedidos, retiradas, tardíos, cambios a mano y "Apuntarme".

## Decisiones mías (revisables)

- Descanso de una pareja: igual que el individual (½ → 1 punto de encuentro).
- Desempates después de los puntos de partidas: encuentro directo y Buchholz / SB.
- Las parejas las forma solo la junta.
