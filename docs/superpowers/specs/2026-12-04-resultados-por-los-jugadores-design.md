# Los jugadores apuntan su resultado en los torneos del club (diseño, 2026-12-04)

Estado: **aprobado por el propietario el 2026-12-04 ("Sí, adelante").**

## Por qué

Lo pide Miguel Muñoz, que gestiona el club: los torneos internos se juegan **en persona**
y quiere que cada pareja apunte su resultado desde la app nada más acabar, sin esperar
a que alguien de la junta lo meta a mano. Hoy solo la junta puede anotar (`anotarResultado`,
RLS "interno gestiona junta" de la 0015), y en una tarde de torneo eso es un cuello de
botella: la ronda siguiente no se puede generar hasta que estén todos.

El propietario miró Jaquea (jaquea.com, de Ontinyent) como referencia: **copiar las ideas
y el flujo, no su diseño ni sus textos** — la identidad gandiblues se queda. De allí salen
tres cosas de este diseño: botones desde el punto de vista del jugador (Gané / Tablas /
Perdí), la tarjeta "Tu mesa" y la firma visible de quién dio el resultado por bueno.

**Éxito** = al acabar una partida, los dos jugadores dejan el resultado puesto entre los
dos en menos de un minuto, sin papeles, y la junta solo interviene cuando no se ponen de
acuerdo.

### Los torneos de la app también son serios

`decisiones.md` ("Un torneo del club: app o chesspairings") reparte: rápido y online →
en la app; presencial y en serio → ChessPairings. **El propietario lo corrige (2026-12-04)**:
un torneo presencial llevado en la app también es serio y debe ir con lo oficial. Este
diseño cubre los resultados; **el emparejamiento suizo sin revanchas y con las reglas
oficiales es un trabajo aparte** (ver "Fuera de alcance"). Se apunta en `decisiones.md`.

## Qué se construye

Solo en torneos con `organizado_en = 'app'` y `estado = 'en_curso'`.

1. **Propone cualquiera de los dos jugadores** de esa partida (lo normal será blancas,
   pero si blancas se va sin tocar el móvil, negras no se queda colgada). Contesta a
   "¿Cómo ha ido?" con **Gané / Tablas / Perdí**, desde SU punto de vista: quien lleva
   negras y gana no tiene que traducir a "0-1". Por dentro se guarda desde las blancas,
   como siempre. Queda como **resultado propuesto**, que **no cuenta**: ni en la
   clasificación, ni en el ELO del club, ni desbloquea la ronda siguiente.
2. **Confirma el otro.** Ve "Joan dice que ganó él" con dos botones: **Confirmar** (el
   propuesto pasa a ser el resultado de verdad, firmado por quien confirma) o **No es así**.
3. **Si el rival no tiene cuenta en la app** (su ficha no está vinculada a ningún perfil),
   **vale la palabra del jugador del club** (decisión del propietario): el resultado cuenta
   directamente, sin propuesta, firmado "lo ha puesto Joan · Miguel no usa la app". La
   junta lo puede corregir como cualquier otro.
4. **Si rechaza**: la propuesta se borra y se avisa a quien la hizo y a **quien creó el
   torneo** (decisión del propietario: no a toda la junta). Cualquiera de los dos puede
   volver a proponer; si no se ponen de acuerdo, la junta pone el resultado.
5. **Quien propuso puede cambiar o retirar su propuesta** mientras el otro no haya
   contestado. **No puede pisar la del rival**: si ya hay una del otro, solo le queda
   confirmar o rechazar.
6. **Sin plazo.** Una propuesta sin contestar queda así hasta que el rival conteste o la
   junta ponga el resultado. Nada se da por bueno sin que alguien diga que sí.
7. **La ronda siguiente se sigue bloqueando** mientras falte algún resultado de verdad; una
   propuesta sin confirmar cuenta como "falta". La junta ve qué partidas tienen propuesta
   pendiente y la puede dar por buena con un toque.
8. **No se puede cerrar el torneo con propuestas sin confirmar** (decisión del propietario):
   `cambiarEstadoTorneo(..., 'terminado')` lo niega con "Hay N resultados sin confirmar:
   dalos por buenos o corrígelos antes de cerrar". En la última ronda no hay "Generar
   ronda" que frene, y si no, la clasificación final y la crónica se harían con partidas a
   medias (y con el torneo cerrado los jugadores ya no podrían confirmar). Cerrar con
   partidas *sin nada apuntado* sigue permitido, como hoy.
9. **La junta sigue pudiendo poner o corregir cualquier resultado**, como ahora. Poner el
   resultado (por la junta o porque una partida jugada en la app terminó) **borra la
   propuesta pendiente**.
10. **Un jugador de la junta es un jugador más en su partida** (decisión del propietario):
    en su propia mesa propone y confirma como todos. Conserva su poder de junta para
    corregir —también su partida, si hace falta—, pero eso queda a la vista: la firma dirá
    "lo ha puesto la junta (Miguel)".
11. **Una vez confirmado, los jugadores ya no lo tocan.** Corregir es cosa de la junta.

### La firma

Cada resultado guarda **cómo se dio por bueno y quién**, y la pantalla lo enseña bajo la
mesa:

| Cómo | Texto |
|---|---|
| `rival` — confirmado por el rival | "1-0 · lo ha confirmado Miguel" |
| `solo` — rival sin cuenta, vale la palabra | "1-0 · lo ha puesto Joan (Miguel no usa la app)" |
| `junta` — puesto o corregido por la junta | "1-0 · lo ha puesto la junta (Ana)" |
| `app` — partida jugada en la app | "1-0 · jugada en la app" |

Los resultados de antes de la 0057 no tienen firma y no enseñan nada.

### Avisos (siempre con `avisar()`)

| Cuándo | A quién | Tipo (grupo `torneos`) |
|---|---|---|
| Alguien propone (o cambia su propuesta) | al rival | `resultado_propuesto` — "Joan ha apuntado que ganó él en la mesa 3. ¿Es así?" |
| El rival rechaza | a quien propuso y a quien creó el torneo (sin repetir y sin avisar a quien rechaza) | `resultado_rechazado` — "Miguel no está de acuerdo con el resultado de la mesa 3" |
| El rival confirma | a nadie | — |

Enlace de los dos avisos: `/club/jugar/torneos/<id>`. Si el torneo no tiene creador
(`creado_por` null porque se borró su cuenta), el rechazo va a la junta
(`destinatariosJunta`) para que no se pierda.

**En directo**: cada propuesta, confirmación o rechazo llama a `difundirTorneo(id)`, así la
pantalla del rival (que está sentado enfrente con la app abierta) se rehace sola.

## Enfoques considerados

- **A. Acción de servidor que comprueba y escribe con clave de servicio — ELEGIDO por el
  propietario.** Los jugadores siguen sin permiso de escritura en `club_pairings` (la RLS no
  cambia). Las acciones comprueban sesión, que la partida es suya, torneo de la app y en
  curso, y escriben con el cliente de servicio **con la condición dentro del propio
  UPDATE** (como `cerrarEnElTorneo` y publicar convocatoria): dos toques a la vez no se
  pisan. Reglas en un módulo puro con tests.
- B. Policies RLS para que el jugador escriba directo: una policy no limita columnas, haría
  falta un trigger que vigile que no cambie el emparejamiento ni el resultado. Frágil.
- C. Todo en funciones SQL `security definer`: sólido, pero sin tests de vitest y cada
  retoque es una migración que pega el propietario.

## Base de datos: migración 0057

`club_pairings` gana seis columnas:

- `resultado_propuesto text` con check `in ('1','0.5','0')` — **desde las blancas**, mismo
  criterio que `resultado`.
- `propuesto_por uuid references players(id) on delete set null` — la ficha que propuso.
- `propuesto_en timestamptz`.
- `firma text` con check `in ('rival','solo','junta','app')`.
- `firmado_por uuid references players(id) on delete set null` — la ficha de quien confirmó,
  de quien lo puso solo o del miembro de la junta (null si es un admin sin ficha, o `app`).
- `firmado_en timestamptz`.

Y un trigger `before update` en `club_pairings`:

- **si `new.resultado` no es null**, pone a null las tres de la propuesta (punto 9, venga de
  donde venga el resultado: junta, `cerrarEnElTorneo`, SQL Editor);
- **si el resultado cambia y la escritura no trae firma nueva** (`new.firmado_en` igual al
  de antes), pone las tres de la firma a null: un resultado cambiado a mano en el SQL Editor
  no puede quedarse con la firma del anterior. Las acciones siempre escriben la firma junto
  con el resultado.

- **blindaje** (como `convocados_anteriores` en la 0056): fuera del `service_role`, un
  INSERT con alguna de las seis columnas no nula, o un UPDATE que cambie alguna
  (`is distinct from`), se rechaza. Si no, un miembro de la junta podría escribir por REST
  una firma `rival` falsa, y la firma es justo la constancia de quién dijo qué. Por eso
  `anotarResultado` pasa a escribir con la clave de servicio (tras comprobar `esJunta`,
  como hoy). La junta sigue pudiendo cambiar `resultado` con su sesión (RLS de la 0015):
  entonces la propuesta se borra y la firma queda vacía, que es la verdad — nadie firmó.
  El orden dentro del trigger importa: primero el blindaje (mira lo que mandó quien
  escribe) y después lo que borra el propio trigger.

El trigger existente (`blindaje_emparejamiento_interno`) no se toca.

**RLS: sin cambios.** La lectura ya es de cualquier vinculado (ni la propuesta ni la firma
son secretas) y la escritura sigue siendo solo de la junta; los jugadores escriben a través
de la acción. Así "un jugador solo toca su partida" lo garantiza la acción, y la base no le
abre ninguna puerta nueva.

Verificación al final de la migración (columnas, checks, trigger) y comprobación por REST
después de aplicarla, como siempre.

## Las acciones (en `jugar/torneos/actions.ts`, `"use server"`)

Todas con `sesionVerificada()` y `sesion.playerId`; si no hay ficha, "No autorizado".
Leen el emparejamiento con su ronda y su torneo (cliente de servicio) y pasan la
decisión al módulo puro. Después: `difundirTorneo`, `refrescar`, y el aviso con `after()`
para no hacer esperar a nadie.

- `proponerResultado(tournamentId, pairingId, valor)`:
  - si el rival **no tiene perfil vinculado** → UPDATE `resultado = valor`, firma `solo`,
    `firmado_por = yo` **donde** `id` y `resultado is null`;
  - si no → UPDATE `resultado_propuesto`, `propuesto_por = yo`, `propuesto_en = now()`
    **donde** `id`, `resultado is null` y (`propuesto_por is null` **o** `= yo`).
- `retirarPropuesta(tournamentId, pairingId)` → borra las tres **donde** `propuesto_por = yo`
  y `resultado is null`.
- `responderPropuesta(tournamentId, pairingId, acepta, valorVisto)` → si acepta, UPDATE
  `resultado = valorVisto`, firma `rival`, `firmado_por = yo` **donde** `resultado is null`,
  `resultado_propuesto = valorVisto` y `propuesto_por` = el rival (no yo); el trigger borra la
  propuesta. Si rechaza, borra las tres con las mismas condiciones. `valorVisto` es lo que el
  jugador tenía en pantalla: si el rival lo cambió entre medias, no se confirma algo que no
  ha visto ("El resultado ha cambiado, mira otra vez").
- `anotarResultado` (la de la junta, ya existe) pasa a escribir firma `junta` y
  `firmado_por = sesion.playerId` (o null), y al quitar un resultado borra la firma.
- `cerrarEnElTorneo` (`src/lib/vivo/guardar.ts`) escribe firma `app`.
- `cambiarEstadoTorneo` niega cerrar con propuestas pendientes (punto 8).

Si el UPDATE no devuelve fila: mensaje claro ("Esto ha cambiado mientras tanto, mira otra
vez") y se refresca.

Ningún helper se exporta desde el fichero `"use server"`; lo compartido va a `src/lib/`.

### Módulo puro `src/lib/torneos/resultado-jugadores.ts` (con tests)

Decide, a partir del emparejamiento, el torneo y la ficha de quien pregunta:

- qué puede hacer (`proponer`, `cambiar/retirar la suya`, `confirmar/rechazar la del otro`,
  `nada`) y por qué no (no es tuya, torneo de ChessPairings, no está en curso, ya tiene
  resultado, se está jugando en la app);
- la traducción Gané / Tablas / Perdí ↔ `'1' | '0.5' | '0'` según el color, y al revés para
  pintar "Joan dice que ganó él";
- validación del valor;
- el texto de la firma y de los avisos;
- a quién avisar de un rechazo (proponente + creador, sin duplicar ni incluir a quien
  rechaza; junta si no hay creador).

Lo usan tanto las acciones (para negar) como la pantalla (para decidir qué botones salen).

## Choque con las partidas en vivo

- `cerrarEnElTorneo` escribe `resultado` solo si es null: una propuesta pendiente no lo
  impide, y el trigger la borra al escribirlo. **El resultado jugado en la app gana**, sin
  confirmación, como ahora.
- **Si hay una partida en vivo sin terminar Y CON ALGUNA JUGADA para ese emparejamiento,
  no se puede proponer** ("Esta partida se está jugando en la app: el resultado se apunta
  solo"). Si no, habría dos fuentes del mismo resultado a la vez.
- **Una mesa abierta sin ninguna jugada no bloquea**: es un "Jugar aquí" tocado sin querer, y
  el cron no la anula hasta pasada una hora — justo el atasco que esto quiere quitar. Al
  proponer, esa mesa vacía **se anula** (borrado condicionado: `club_pairing_id`,
  `resultado is null` y `jugadas` vacías, igual que hace `atenderAbandonada` con las que
  no llegaron a empezar, que tampoco difunde nada).
- **Riesgo aceptado**: la comprobación "no hay partida en vivo" se hace en la acción, leyendo
  antes de escribir, porque está en otra tabla y no cabe en la condición del UPDATE. Si en
  el mismo instante uno propone y el otro hace la primera jugada en la app, podría colarse;
  entonces `cerrarEnElTorneo` encontraría el resultado ya puesto y no guardaría el PGN. En
  un torneo presencial eso es prácticamente imposible y blindarlo exigiría dos triggers
  más; se deja escrito y no se blinda.
- **"Jugar aquí" no sale si hay una propuesta pendiente**, y `jugarEmparejamiento` lo niega
  también ("Ya hay un resultado apuntado: confírmalo o recházalo").
- El cron de abandonadas no cambia.

## Pantalla (`/club/jugar/torneos/[id]`)

Con el estilo de la app (gandiblues, `Tarjeta`, `Boton`), no el de Jaquea.

**Tarjeta "Tu mesa"**, arriba del todo, solo si juegas en la ronda en curso y a tu partida
le falta algo (sin resultado, o propuesta pendiente):

```
┌──────────────────────────────────────────┐
│ Ronda 3 · Tu mesa es la 3                 │
│ Llevas blancas contra Miguel              │
│ ¿Cómo ha ido?   [Gané] [Tablas] [Perdí]   │
└──────────────────────────────────────────┘
```

Tras proponer: "Has dicho que ganaste · esperando a que Miguel confirme  [Retirar]" (tocar
otro botón la cambia). El rival ve: "Joan dice que ganó él  [Confirmar] [No es así]".
Con el resultado ya confirmado, la tarjeta desaparece (la fila de la mesa lo dice).
Si descansas esa ronda: "Esta ronda descansas (+½)".

**Fila de cada mesa** (lo ve todo el mundo): resultado y debajo la firma en pequeño. Una
mesa con propuesta pendiente sale "1-0 · sin confirmar" en gris, distinto de un resultado de
verdad. La junta conserva sus tres botones; el valor propuesto se marca con un borde para
darlo por bueno de un toque. En **su propia mesa**, un jugador de la junta ve el flujo de
jugador en la tarjeta y los botones de junta solo tras tocar "Corregir como junta".
Bajo "Generar ronda", si falta algo, el mensaje dice cuántas tienen propuesta sin confirmar.

## Fuera de alcance (trabajos aparte)

- **Suizo con las reglas oficiales y sin revanchas** (propietario, 2026-12-04: "en los
  torneos oficiales no se repite, aunque sean internos del club también son serios"). Hoy
  `emparejarSuizo` repite cuando no le queda otra (`rondasSinRepetir`, `avisoDeSuizo`).
  Pide su propio diseño: sistema holandés FIDE, desempates oficiales y qué hacer cuando
  no hay emparejamiento posible sin repetir (limitar rondas al crear).
- Modo "tele del club", crear torneo paso a paso con cartel, sitio y "Cómo llegar" (ideas de
  Jaquea, para después).
- Plazos o confirmaciones automáticas.
- Subir el PGN al confirmar (sigue el enlace "Subir jugadas" de siempre).
- Torneos de ChessPairings y torneos de fuera.
- Dar a Miguel el rango de junta (otra sesión).

## Decisiones de Claude (corregibles)

- "El rechazo solo avisa al que lo crea" se lee como **quien creó el torneo** (además del
  que propuso, que tiene que enterarse para volver a proponer). Si el torneo no tiene
  creador, a la junta.
- Confirmar no avisa a nadie: quien propuso lo ve en pantalla al momento (difusión en
  directo) y un aviso más sería ruido.
- Un jugador no puede pisar la propuesta del rival: tiene que rechazarla primero.
- "Sin cuenta" = la ficha del rival no está en ningún `profiles.player_id`.
- Bloquear la propuesta solo con partida en vivo que ya tenga jugadas; la mesa vacía se
  anula al proponer. "Jugar aquí" no sale con propuesta pendiente.
- No blindar en la base la carrera propuesta/partida en vivo (riesgo aceptado, arriba).
- Tipos de aviso nuevos en el grupo `torneos` (quien silencia los torneos del club los
  silencia también); se siguen viendo en la pantalla del torneo y en la tarjeta.
- Los tres cambios de Jaquea (Gané/Tablas/Perdí, tarjeta "Tu mesa", firma) van dentro de
  este diseño: no cambian el flujo y la firma es lo que hace de esto "firmar el acta".
