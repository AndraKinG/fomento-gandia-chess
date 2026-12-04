# El suizo oficial para los torneos del club (diseño, 2026-12-04)

Pedido por el propietario el 2026-12-04 con estas palabras: *"en los torneos oficiales no se
repite y aunque sean internos del club también son serios"*. Afecta a los torneos de
`/club/jugar/torneos` con `organizado_en = 'app'`. Los de ChessPairings no cambian, porque
allí empareja ChessPairings.

## Por qué

Hasta ahora `emparejarSuizo` (`src/lib/club/emparejar.ts`) era un suizo de club. Tenía tres
problemas:

1. **Repite rival** cuando no le queda otra. `rondasSinRepetir` y `avisoDeSuizo` solo avisan.
2. **La ronda 1 sale casi al azar.** Todos los inscritos tienen `elo_inicial = 1000`
   (decisión del 2026-08-11 para el ELO del club), así que "ordenar por ELO" acaba ordenando
   por el uuid de la ficha.
3. **El único desempate es el Buchholz total**, también en la liguilla, donde la FIDE ya no
   lo permite (C.07 de 2026, nota del Art. 8).

Esta decisión corrige otra de `docs/decisiones.md` ("Un torneo del club: app o chesspairings"),
que decía que lo serio va a ChessPairings y que bbpPairings no se replica. **Lo de la app
también es serio** y se empareja con el reglamento FIDE.

## Objetivos

- **Nunca hay revancha.** Ni con aviso ni con permiso de la junta.
- El suizo se empareja **con el sistema holandés de la FIDE (C.04.3, vigente desde el
  1-feb-2026)**: grupos de puntuación, flotantes, colores y descanso. Se sigue el reglamento
  artículo por artículo, con la redacción de 2026: sin PPB/CLB, con C5 y C9 para el bye y los
  criterios de calidad C6–C21.
- **Desempates oficiales** según la C.07 vigente desde el 1-mar-2026, con la lista que eligió
  el propietario (más abajo).
- **Orden inicial por fuerza real**, congelado al empezar el torneo.

## Fuera de alcance

- Las peticiones de bye (descanso pedido, de medio o de cero puntos), las retiradas a mitad
  de torneo y las inscripciones tardías. La lista de inscritos sigue cerrada desde la ronda 1,
  como hoy.
- Las incomparecencias como resultado propio. Hoy no existen: un resultado es `1`, `0.5` o
  `0`, y todas las partidas cuentan como jugadas.
- El export TRF y la homologación FIDE.
- Que la junta elija los desempates. Van fijos.
- Los sistemas acelerados.

## Lo que NO puede pasar (anti-objetivos)

- **Una revancha**, por el camino que sea, incluidos los torneos que ya estén en curso
  cuando esto se publique.
- Un emparejamiento que cambie entre dos llamadas con los mismos datos. Tiene que ser
  determinista: la FIDE exige que dos árbitros saquen lo mismo (C.04.2 1.4). El único azar
  es el sorteo de color de la ronda 1, y se guarda.
- Un motor que dependa en producción de una librería ajena.

## Enfoques considerados

1. **Motor propio en TypeScript, puro, siguiendo C.04.3 de 2026 artículo por artículo.**
   Se comprueba contra una librería externa solo en las pruebas. **ELEGIDO por el
   propietario.**
   - A favor: sin dependencias en producción, se puede leer y explicar a un jugador, y la
     regla de "nunca repetir" la controlamos nosotros.
   - En contra: es lo que más trabajo lleva. Ayuda que la versión de 2026 es más simple que
     la de 2017 y que los torneos del club son pequeños (de 4 a ~30 jugadores).
2. **Usar `@echecs/swiss` (TS, MIT) en producción.** Es lo más rápido. Descartado porque
   tiene muy poco recorrido: existe desde marzo de 2026, tiene 4 estrellas, ha sacado 5
   versiones mayores en 2 meses y no documenta qué hace cuando no hay emparejamiento.
3. **bbpPairings v6**, el motor de referencia en C++ con TRF-2026. Descartado porque es un
   binario aparte y habría que ejecutarlo en Vercel: frágil de montar y mantener para el
   propietario.

## Decisiones del propietario (2026-12-04)

1. **Peor repetir que jugar menos rondas.** El número de rondas lo limita la app (ver
   "Rondas").
2. **Desempates:**
   - **Suizo:** Buchholz −1 → Buchholz total → encuentro directo → Sonneborn-Berger →
     victorias.
   - **Liguilla:** encuentro directo → Sonneborn-Berger → victorias.
   - Fijos, sin poder elegirlos, y escritos en la pantalla del torneo.
3. **Motor propio** (enfoque 1).
4. **Colores cuando no queda otra: automático con aviso** (opción A). Si para no repetir hay que
   romper la regla de color absoluta, la app lo hace sola, con el mínimo de jugadores
   afectados, y lo dice en el aviso de la ronda.

Calls de Claude que el propietario vio y no corrigió:

- **El descanso sigue valiendo medio punto** (`PUNTOS_POR_DESCANSO = 0.5`). La FIDE lo
  permite si está en las bases (C.04.1 art. 3). Es el mismo para todos, y nadie descansa
  dos veces (C2).
- **Orden inicial por fuerza real**: `eloParaOrdenar` (FIDE de clásicas → estimado →
  orden de fuerza), congelado al generar la ronda 1. El ELO 1000 del ranking del club
  (`elo_inicial`) no se toca y sigue siendo lo que alimenta `src/lib/club/elo.ts`.

## Rondas

- **Se eligen al crear el torneo.** Es un campo nuevo del formulario
  (`FormularioTorneoInterno.tsx`), solo para el suizo. FIDE C.04.1 art. 1: el número de
  rondas se declara antes. En la liguilla sigue saliendo solo (N−1 o N).
- **Tope sin repetir: `ceil(N/2)`**, siendo N los inscritos al generar la ronda 1.
  - Ejemplos: 5 → 3, 6 → 3, 8 → 4, 16 → 8.
  - Por qué este tope: antes de la ronda R cada jugador ha jugado R−1 partidas. En el grafo
    de "no se han enfrentado todavía" el grado mínimo es N−R. Con un vértice ficticio para
    el bye cuando N es impar, son N+1 vértices y el grado mínimo es N+1−R. Si R ≤ ceil(N/2),
    ese grado es al menos la mitad de los vértices, así que por Dirac hay ciclo
    hamiltoniano y, por tanto, emparejamiento perfecto. Es decir: **los rivales y el bye
    nunca atascan.**
  - `rondasSinRepetir` cambia de significado: deja de ser el techo de una liguilla y pasa a
    ser este tope garantizado. Hay que renombrarla o reescribirla (lo decide quien
    construye) y dejar el porqué en el comentario.
- **Antes de la ronda 1** la junta puede cambiar el sistema (suizo o liguilla) y las rondas.
  Es una acción nueva, permitida solo con `estado = 'inscripcion'` y en torneos de la app.
- **Al generar la ronda 1**, si `rondas_totales > ceil(N/2)`, no se genera nada y se
  devuelve un error que dice qué hacer:
  > "Con 6 jugadores caben 3 rondas sin repetir rival y el torneo tiene 5. Baja a 3 rondas
  > o cámbialo a liguilla: 5 rondas, todos contra todos."
- El aviso de antes (`avisoDeSuizo` en `GestionTorneo.tsx`) pasa a usar este tope y a decir
  lo mismo ANTES de pulsar el botón, mientras el torneo está en inscripción.
- **Si aun así una ronda no tiene emparejamiento legal**, solo puede pasar por los colores
  (C3), porque los rivales y el bye están garantizados por el tope:
  1. El motor lo reintenta **relajando C3** (la regla de color absoluta) **con el MENOR
     número de jugadores que la rompen**. No se quita C3 para toda la ronda: entre los
     emparejamientos posibles gana el que menos la viola y, a igualdad, el que elegiría el
     proceso normal. Es la decisión que C.04.3 1.9.3 deja al árbitro.
     - **Precisión (2026-12-04, durante la ejecución):** ese mínimo se busca **grupo a grupo,
       de arriba abajo**, igual que el resto del sistema holandés, donde los grupos de más
       puntos tienen prioridad. No se busca en la ronda entera. En casos construidos a mano,
       un grupo alto puede evitar romper un color a cambio de que se rompan más abajo (en el
       ejemplo del revisor, 3 en vez de 1). Sacar el mínimo de toda la ronda exigiría un
       emparejamiento de coste mínimo que el procedimiento FIDE no contempla, y este camino
       solo se usa cuando la ronda estricta es imposible, cosa que el tope de rondas hace
       rarísima. **(Call de Claude, pendiente de que el propietario lo vea.)**
     - Sale solo, sin paso de confirmación.
     - `generarRonda` devuelve un `aviso` con el nombre y qué regla se rompe. Por ejemplo:
       "Ronda 4 generada. Pedro lleva negras por tercera vez seguida: era eso o repetir rival".
     - **Decisión del propietario (2026-12-04): opción A, automático con aviso.**
  2. Si tampoco así hay emparejamiento (en teoría no puede pasar con el tope), no se genera
     la ronda y el error dice: "No hay emparejamiento posible sin repetir rival: el torneo
     termina aquí". La junta lo cierra con el botón de terminar que ya existe.
- **Torneos que ya estén en curso** cuando esto se publique: se aplican el motor nuevo y
  el "nunca repetir". Si su `rondas_totales` supera el tope, no se recorta solo. Si una
  ronda no tiene emparejamiento legal, pasa lo del punto anterior: se relaja C3 y, si no,
  termina. Sus TPN se asignan en la siguiente `generarRonda` con la fuerza de ese momento, y
  ese hueco se documenta.
- **Guarda en los dos sistemas:** antes de insertar una ronda, `generarRonda` comprueba que
  ningún emparejamiento repite uno ya jugado en el torneo. Si alguno repite, no inserta nada
  y devuelve un error. Es una red de seguridad aparte del motor, para que una revancha no
  pueda entrar por ningún camino. **(Call de Claude.)**
- **Si se borra la ronda 1** (`borrarUltimaRonda` deja el torneo otra vez en inscripción),
  se borran también `tpn`, `elo_siembra` y `color_inicial`. Al generarla de nuevo se
  recalcula todo, porque entre medias pueden haber cambiado los inscritos o sus ELO. Se
  acepta que eso permita repetir el sorteo de color. **(Call de Claude.)**

## Orden inicial (TPN)

- Al generar la ronda 1 se ordena a los inscritos por:
  1. `eloParaOrdenar`, de mayor a menor. Sin ELO van al final.
  2. Título FIDE, si lo tenemos. **No lo tenemos**: se salta y se documenta.
  3. Nombre oficial (`players.nombre`), alfabético. No el mote: el mote se puede cambiar y
     el TPN tiene que ser estable.

  El que queda primero tiene el TPN 1 (C.04.2 art. 2).
- Se guarda en la migración **0058**:
  - `club_tournament_players.tpn` (int).
  - `club_tournament_players.elo_siembra` (int, nullable): la foto del ELO usado, para poder
    explicarlo después.
  - Restricción: el TPN es único por torneo.
- **Sorteo de color (C.04.3 5.1)**: se hace al generar la ronda 1 y se guarda en
  `club_tournaments.color_inicial` (`'blancas'`/`'negras'`, también en la 0058). Es lo único
  aleatorio del sistema. El motor lo recibe como parámetro, así que las pruebas son
  deterministas.
- La 0058 sigue la skill `aplicar-migracion-sql`. La 0057 es de la otra sesión.
- Se aplica también a la liguilla, y ahí **arregla un fallo que ya existe**:
  - `calendarioLiguilla(fichas)` usa el método del círculo, así que quién juega contra quién
    en cada ronda depende del orden de la lista.
  - `generarRonda` recalcula el calendario entero en cada llamada, con los inscritos tal como
    los devuelve `leerTorneo`, que los ordena por `elo_inicial`. Como todos tienen 1000,
    Postgres no garantiza el orden entre ellos.
  - Resultado: la ronda 3 puede salir de un calendario distinto al de las rondas 1 y 2, y
    repetir rival.

  **Arreglo:** el calendario se calcula **siempre en orden de TPN**, que se congela en la
  ronda 1. **Liguillas en curso sin TPN:** la ronda siguiente no sale del círculo. Se busca
  entre los cruces que faltan, como un emparejamiento perfecto de los pares aún no jugados
  (con el bye como vértice si son impares), de forma que las rondas que quedan sigan
  pudiendo completarse sin repetir. Es una búsqueda con vuelta atrás, que con los tamaños
  de una liguilla (≤ ~14) cuesta nada. Los colores, con la misma regla que hoy
  (`colorearEnfrentamiento`). **(Call de Claude.)**

## El motor holandés

Es un módulo puro nuevo. Quien construye decide dónde va, por ejemplo
`src/lib/club/holandes.ts`, con sus pruebas al lado.

**Entrada:**
- Por jugador: TPN, puntos, rivales, colores de las partidas jugadas (en orden) y si ha
  tenido bye.
- Del torneo: número de la ronda a emparejar, `rondas_totales`, el color inicial y los
  puntos del bye.
- Historial de flotantes. Se puede derivar de las rondas anteriores: quién jugó contra
  quién y con qué puntos llegaba cada uno a esa ronda. El bye cuenta como flotante
  descendente. Mejor derivarlo que guardarlo.

**Salida:**
- `{ emparejamientos, descansa }` ordenados para publicar según C.04.2 3.6, que da el número
  de mesa.
- O un fallo explícito: "no hay emparejamiento legal".
- Las violaciones de color, si se tuvo que relajar C3.

**Reglas que tiene que cumplir:**
- Definiciones del Art. 1 de C.04.3 2026: preferencias de color absoluta, fuerte y suave;
  topscorers en la última ronda; flotantes.
- Criterios absolutos C1–C3, de completitud C4, del bye C5, y de calidad C6–C21 en ese
  orden de prioridad.
- Proceso por grupos del Art. 3–4:
  - Grupos homogéneos y heterogéneos, MDP y limbo.
  - S1/S2, transposiciones y luego intercambios, en el orden del 4.2–4.3, y conjuntos de MDP
    emparejables (4.4).
  - Aceptar el primer candidato perfecto. Si ninguno lo es, el mejor según C5 → C6…C21, y el
    primero generado si empatan.
- Colores del Art. 5.2 (5.2.1 a 5.2.5). Solo cuentan las partidas jugadas (C.04.2 3.4), así
  que el bye no tiene color.

**Rendimiento:**
- Torneos de hasta ~40 jugadores tienen que emparejarse en menos de 1 s en una función de
  Vercel.
- Si la enumeración literal de transposiciones se dispara en algún caso real, quien
  construye puede podar. Lo que nunca puede cambiar es el resultado: tiene que salir el
  mismo candidato que daría la enumeración completa.

**Sustituye a `emparejarSuizo`:**
- `emparejarSuizo` y su campo `repeticiones` desaparecen.
- `generarRonda` deja de devolver el aviso de revanchas.
- `colorearEnfrentamiento` y `balanceColor` se quedan solo si algo más los usa.

## Desempates (`src/lib/club/clasificacion.ts`)

**Puntos:** igual que hoy. Una victoria es 1, unas tablas 0,5 y el bye 0,5.

**Suizo**, en este orden (C.07 2026):
1. **BH-C1:** Buchholz quitando el valor menos significativo (Art. 8.1 y 14.1.1).
2. **BH:** la suma de los puntos finales de los rivales.
3. **DE, encuentro directo (Art. 6):**
   - Los puntos sacados en las partidas entre los empatados.
   - Solo decide si todos los empatados han jugado entre ellos (6.2), salvo la regla 6.3 del
     suizo: si uno queda primero del subgrupo pase lo que pase en las partidas que faltan, va
     primero.
4. **SB, Sonneborn-Berger (Art. 9.1):** la suma, partida a partida, de los puntos finales
   del rival multiplicados por lo que sacaste contra él.
5. **WON (Art. 7.2):** victorias en el tablero. Como hoy no hay incomparecencias, WON y WIN
   coinciden. Se usa WON y se dice así.

**Liguilla:** DE → SB → WON. Ni BH ni BH-C1 (C.07 Art. 8, nota de 2026).

**El bye en el suizo (Art. 16):**
- Es de la categoría 1 (bye asignado por el emparejamiento).
- **Para los rivales (16.3):** cuentan los puntos que de verdad se dieron, es decir, los
  puntos totales del que descansó.
- **Para su propio Buchholz y SB (16.4):** se cuenta como una partida contra un rival
  ficticio. Los puntos de ese rival son los del propio jugador, con un tope de
  `0.5 × rondas_totales` (16.4.2). El resultado de esa "partida" son los puntos del bye
  (0,5).
- **El corte de BH-C1:** el bye no es una ronda no jugada voluntaria (VUR), así que la
  excepción 16.5 no aplica y se corta el valor más bajo de la lista, sea el del rival
  ficticio o no.

**El bye en la liguilla:** no entra en el SB (no hay rival) y sí suma sus puntos. **(Call de
Claude.)**

**Cómo se aplica la lista (Art. 4.2 de 2026):**
- Se aplica **a cada subgrupo que sigue empatado**. Importa sobre todo para el DE: después de
  que un desempate parta un grupo, el DE se recalcula dentro del subgrupo que queda.
- Si se acaba la lista, el último criterio es el **TPN** (Art. 7.8, nuevo en 2026), en vez
  de un sorteo. Así es determinista. **(Call de Claude.)**

**Datos que devuelve:** `FilaClasificacion` lleva los valores para pintarlos (BH-C1, BH, SB,
victorias) y, si se puede, qué desempate decidió cada puesto. `buchholz` se renombra o se
sustituye. Hay que adaptar a quien lo usa: `[id]/page.tsx` y `src/lib/noticias/torneo.ts`.

**Pantalla:**
- La tabla de `[id]/page.tsx` enseña las columnas del sistema del torneo.
- El pie dice la lista en palabras. Por ejemplo, para el suizo: "Desempates: Buchholz −1,
  Buchholz, encuentro directo, Sonneborn-Berger, victorias."
- El pulido visual va al ledger, salvo que se rompa el layout.

## Pruebas

- **Casos de la FIDE:** los ejemplos del propio reglamento y de los documentos de la SPP/TEC
  (por ejemplo, el de transposiciones con 11 jugadores, 720 y 72) y los ejercicios de
  desempates de C.07 ("C.07 2023 Tiebreak exercises", revisados con las reglas de 2026). Si
  un ejemplo no se puede traer, se escribe a mano un caso con el resultado calculado según
  el reglamento y se cita el artículo.
- **Propiedades, sobre miles de torneos aleatorios** (de 4 a 30 jugadores, con resultados
  al azar y las rondas dentro del tope):
  - Nunca hay revancha.
  - Nadie tiene dos byes.
  - Nunca hay diferencia de color de ±3 ni tres colores iguales seguidos, salvo topscorers
    en la última ronda o C3 relajado.
  - Todos menos como mucho uno están emparejados.
  - El resultado es determinista.
- **Diferencial:** `@echecs/swiss` como **devDependency**, fijado a una versión exacta,
  empareja los mismos torneos aleatorios y se compara.
  - Si no coinciden, se investiga con el reglamento delante y el caso queda como prueba
    fija con el artículo que lo resuelve.
  - Que el diferencial no esté al 100 % no bloquea si cada discrepancia queda explicada
    por el reglamento.
  - **Esta prueba NO puede entrar en `npm test` si tarda**: un script aparte o una prueba
    marcada. Lo decide quien construye.
  - No toca la base (regla 5 de CLAUDE.md).
- **Tope de rondas:** que `ceil(N/2)` nunca atasca, sobre torneos aleatorios.
- **Liguilla:** el calendario es el mismo aunque los inscritos lleguen en otro orden (sale
  del TPN), y una liguilla en curso sin TPN se completa sin repetir desde cualquier estado
  alcanzable.
- **C3 relajado:** un caso construido a mano donde solo cabe romper un color, con
  comprobación de que se rompe el mínimo y de que sale el aviso.
- **Acciones:**
  - La ronda 1 rechaza el exceso de rondas.
  - Se guardan el TPN y el color.
  - Una ronda sin emparejamiento legal da error.
  - El cambio de sistema o de rondas solo funciona en inscripción.

## Coordinación con la otra sesión

La sesión "Torneos del club: los jugadores ponen su resultado" (rama
`claude/trusting-poincare-240a69`, migración 0057) toca `actions.ts` (sus acciones nuevas,
`anotarResultado` y `cambiarEstadoTorneo`), `datos.ts`, `[id]/page.tsx`, `GestionTorneo.tsx`
(la fila de la mesa) y `TuMesa.tsx`.

**Esta tarea no toca nada de eso** salvo:
- `generarRonda` y `crearTorneoInterno`, más la acción nueva de cambiar formato.
- Campos nuevos de inscritos y del torneo en `datos.ts`.
- La tabla de clasificación de `page.tsx`.
- El aviso del suizo y el control de rondas en `GestionTorneo.tsx`.

El que llegue segundo a `main` rebasa. `decisiones.md`: la sección "Un torneo del club" es
suya y remitirá a la nueva sección **"El suizo oficial"**, que es de esta tarea. Esta tarea
también reescribe "El suizo repite y ahora se dice".

## Lo que queda a quien construye

- Dónde va el motor, los nombres de los tipos y cómo se trocea.
- Cómo se enumeran transposiciones e intercambios y cómo se comprueba C4. Por ejemplo, un
  emparejamiento máximo en un grafo general sobre los que quedan.
- Cómo se derivan los flotantes de las rondas guardadas.
- El nombre y la forma de la acción de cambiar formato y su control en la pantalla.
- La forma exacta de `FilaClasificacion`.
