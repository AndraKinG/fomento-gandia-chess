# Bases del Campeonato Interclubs 2027 (FACV) — resumen

Fuente: Circular 36/2026 de la FACV, publicada el 17 de diciembre de 2026
(https://www.facv.org/circular-36-2025-bases-del-campeonato-interclubs-2027). Resumen
para el trabajo en la app; si algo no cuadra, manda la circular.

## Fechas y horario

- **11 jornadas, todas en sábado a las 17:00**: 9, 16, 23 y 30 de enero; 6, 13, 20 y 27
  de febrero; 13 y 20 de marzo; 3 de abril de 2027.
- Excepción: si esa mañana hay competición provincial o autonómica por edades, o
  interuniversitaria, un equipo afectado puede pedir a la FACV empezar a las 17:30
  (avisando al rival y a la FACV con 48 h; hace falta autorización expresa).
- Promoción a Primera Autonómica (segundos de cada grupo): sábado 24 de abril de 2027,
  en la sede del mejor segundo; solo jugadores con al menos 3 jornadas en Primera
  Autonómica esa temporada.

## Equipos, ritmo y actas

- **Todas las categorías a 8 tableros, salvo Segunda Provincial**, que tiene grupos de
  8 y de 4 tableros. En 2027 aún hay 4 tableros con derecho a ascenso en Segunda
  Provincial; desde 2028 los 4 tableros pasan a una categoría nueva, **Tercera
  Provincial**, y quien ascienda o se quede en Segunda tendrá que jugar a 8.
- **Ritmo: 90 minutos + 30 segundos por jugada. Tolerancia: 30 minutos.**
- Planilla obligatoria y firmada; acta obligatoria y firmada por los dos capitanes.
- **El equipo LOCAL manda al grupo de WhatsApp del árbitro principal** una foto del
  acta rellena antes de empezar y otra del acta final firmada, **antes de las 22:00**
  (si queda alguna partida, nada más acabar y siempre el mismo día). No comunicarlo sin
  justificación cuesta **1 punto** en la clasificación.
- Los capitanes pueden tener el móvil en silencio (si suena, el capitán pierde su
  partida); otro jugador, solo con permiso de los dos capitanes, apuntado en el acta.

## Puntuación y desempates

- **8 tableros**: 2 puntos por encuentro ganado, 1 empatado, 0 perdido; incomparecencia,
  −1. Desempates: puntos de tablero → resultado particular (puntos de encuentro) →
  Sonneborn-Berger FIDE → sorteo.
- **4 tableros**: cuentan los puntos de tablero; incomparecencia, −2 de tablero.
  Desempates: puntos de encuentro (2/1/0) → resultado particular → Sonneborn-Berger →
  sorteo.
- Mejores y peores entre grupos: porcentaje de puntos de encuentro, luego porcentaje de
  puntos de tablero, luego sorteo.

## Ascensos y descensos

- **División de Honor**: bajan los 3 últimos.
- **Primera Autonómica (2 grupos)**: sube el primero de cada grupo; los segundos juegan
  la promoción por la tercera plaza (24 de abril); bajan los 3 últimos de cada grupo.
- **Segunda Autonómica (3 grupos)**: suben los 2 primeros de cada grupo; bajan los 3
  últimos.
- **Primera Provincial (5 grupos)**: en Alicante suben los 3 primeros; en el resto, el
  primero de cada grupo y los 2 mejores segundos; bajan los 3 últimos de cada grupo.
- **Segunda Provincial**: se publicará cuando se sepa el número de grupos (anexo).

## Órdenes de fuerza

- **Se usa el ELO FIDE del 1 de enero de 2027**, conforme al Reglamento General de
  Competiciones (lo que ya hace el validador; ver `docs/decisiones.md#validador-rgc`).
- **Promoción tiene orden de fuerza y bases propios**, independientes del resto del club.
  Los jugadores con licencia competitiva pueden estar a la vez en el orden general y en el
  de Promoción (nunca alineados dos veces en la misma ronda); los de licencia **Escolar
  solo pueden jugar en Promoción**. Un equipo de Promoción no cuenta como "último equipo
  del club".

## Qué significa para la app

- **Encaja sin cambios**: el calendario se importa de la FACV con el id de la temporada
  (Admin → Equipos); las pasadas automáticas de resultados (sábado 22:00 y 23:55,
  domingo 14:00) cubren el plazo del acta de las 22:00; el validador sigue el RGC; la
  app no calcula la clasificación de la liga, la lee.
- **Al crear el equipo de Segunda Provincial**: poner 4 u 8 tableros según su grupo (por
  defecto sale 8).
- **PENDIENTE DE DECIDIR (propietario, 2026-12-18)**: si el club inscribe algún equipo
  en **Promoción**. La app lleva **un solo orden de fuerza por temporada**; un equipo de
  Promoción, con su orden propio, no encajaría tal cual y habría que prepararlo antes
  de su primera jornada.
- Idea para más adelante: recordar al capitán LOCAL lo de las fotos del acta antes de
  las 22:00 (cuesta un punto si no se manda).
