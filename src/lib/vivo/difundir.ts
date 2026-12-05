/**
 * Avisar a la mesa de que la partida ha cambiado, por difusión.
 *
 * POR QUÉ ESTO Y NO `postgres_changes`. La primera versión escuchaba los cambios de
 * la tabla, y NUNCA llegó ni un aviso: `postgres_changes` aplica la RLS al que
 * escucha, y algo de nuestras políticas lo deja fuera. La partida se sostenía a base
 * de repreguntar cada 400 ms, con el retardo que eso deja.
 *
 * La DIFUSIÓN va por el mismo socket —que sabemos sano, porque el círculo de
 * conectado funciona al instante— pero no consulta ninguna tabla: es un mensaje de
 * un canal a los que estén escuchando. Sin filas, no hay RLS que aplicar.
 *
 * NO ABRE UN AGUJERO: lo que se difunde ya lo ha decidido y validado la acción de
 * servidor, y quien escucha solo puede ver partidas que la RLS ya le deja leer al
 * abrir la pantalla. Esto no da acceso a nada, solo evita la espera.
 *
 * SI FALLA, NO PASA NADA: el reintento sigue ahí de red de seguridad. Por eso se
 * traga los errores en vez de tumbar la jugada, que ya está guardada.
 */

/** Lo que se manda: la fila tal cual, para que la mesa la pinte sin ir a buscarla. */
export type Difusion = Record<string, unknown>;

export async function difundirPartida(partidaId: string, fila: Difusion): Promise<void> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const clave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !clave) return;

  try {
    await fetch(`${url}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        apikey: clave,
        Authorization: `Bearer ${clave}`,
      },
      body: JSON.stringify({
        messages: [
          {
            // El nombre del canal es el mismo que abre la mesa. `private` desde
            // la 0033: un mensaje sin la marca no entra en un canal privado.
            topic: `partida-${partidaId}`,
            event: "cambio",
            payload: { fila },
            private: true,
          },
        ],
      }),
    });
  } catch {
    // Silencio a propósito: ver el comentario de arriba.
  }
}

/**
 * Lo mismo para un mensaje del chat.
 *
 * Lo usan los eventos de la partida, que los escribe el servidor. Los mensajes que
 * escribe la gente los difunde su propio navegador, que ya los tiene delante.
 */
export async function difundirChat(partidaId: string, mensaje: Difusion): Promise<void> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const clave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !clave) return;

  try {
    await fetch(`${url}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        apikey: clave,
        Authorization: `Bearer ${clave}`,
      },
      body: JSON.stringify({
        messages: [
          {
            topic: `partida-${partidaId}`,
            event: "chat",
            private: true,
            payload: {
              mensaje: {
                id: mensaje.id,
                playerId: mensaje.player_id ?? null,
                texto: mensaje.texto,
                evento: mensaje.evento ?? null,
                creadoEn: mensaje.creado_en,
              },
            },
          },
        ],
      }),
    });
  } catch {
    // Silencio a propósito: el reintento del navegador lo recogerá igual.
  }
}

/**
 * Avisar a UNA PERSONA de que algo ha pasado con un reto suyo.
 *
 * Mismo camino que la difusión de la mesa y por el mismo motivo: escuchar la tabla
 * `challenges` con `postgres_changes` obligaba a esperar al reintento, y aceptar un
 * reto es justo el momento en el que esperar cinco segundos se nota —el que aceptó
 * ya está en el tablero y el que retó sigue mirando la lista.
 *
 * El canal lleva la FICHA de quien tiene que enterarse, así que un aviso solo llega
 * a quien va dirigido. No viaja ningún dato: solo "mira otra vez, que hay novedad",
 * y quien escucha lo consulta con su propia sesión y su propia RLS.
 */
export async function difundirAviso(
  playerId: string,
  payload: Record<string, unknown>
): Promise<void> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const clave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !clave) return;

  try {
    await fetch(`${url}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        apikey: clave,
        Authorization: `Bearer ${clave}`,
      },
      body: JSON.stringify({
        messages: [{ topic: `avisos-${playerId}`, event: "reto", payload }],
      }),
    });
  } catch {
    // Silencio a propósito: el reintento del navegador lo recogerá igual.
  }
}

/**
 * Avisar a la pantalla de un TORNEO del club de que algo ha cambiado.
 *
 * Canal PÚBLICO a propósito (no lleva datos: solo "mira otra vez") y con el
 * mismo espíritu que difundirAviso: quien lo recibe vuelve a consultar con su
 * sesión y su RLS. Sin esto, la clasificación de un torneo en marcha solo se
 * movía al recargar — con el club entero jugando una tarde de torneo online,
 * la pantalla del torneo tiene que moverse sola.
 *
 * TODO EN TIEMPO REAL (pedido del propietario, 2026-12-06): al principio solo lo
 * llamaban los resultados; ahora lo llama TODA acción que cambia lo que se ve en el
 * torneo —inscripciones, rondas, hora, cierre, peticiones de jugar, partida guardada—.
 * El evento se sigue llamando "resultado" para no dejar sordas a las pantallas ya
 * abiertas con el código de antes. Va también al canal `torneos`, el de la lista.
 */
export async function difundirTorneo(tournamentId: string | null): Promise<void> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const clave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !clave) return;

  try {
    await fetch(`${url}/realtime/v1/api/broadcast`, {
      method: "POST",
      // Con tope: lo llama TODA acción del torneo, y un Realtime colgado no puede
      // dejar colgada la acción, que ya ha guardado lo suyo.
      signal: AbortSignal.timeout(3000),
      headers: {
        "content-type": "application/json",
        apikey: clave,
        Authorization: `Bearer ${clave}`,
      },
      body: JSON.stringify({
        // Sin torneo (uno recién creado), solo la lista.
        messages: [
          ...(tournamentId
            ? [{ topic: `torneo-${tournamentId}`, event: "resultado", payload: {} }]
            : []),
          { topic: "torneos", event: "cambio", payload: {} },
        ],
      }),
    });
  } catch {
    // Silencio a propósito: revalidatePath ya cubre la siguiente navegación.
  }
}
