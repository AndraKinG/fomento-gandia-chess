/**
 * Peticiones a webs externas con tiempo límite.
 *
 * POR QUÉ EXISTE ESTE FICHERO: ninguno de los importadores tenía límite, y un
 * `fetch` sin límite espera para siempre. Con fide.com bloqueando las IPs de
 * centro de datos, en producción las acciones de actualizar ELO no fallaban —se
 * colgaban, y con ellas la pantalla, hasta que el usuario recargaba. Lo mismo
 * podía pasar con cualquier sincronización de la FACV si su web tardaba.
 *
 * Todas las llamadas a fuentes externas deben pasar por aquí.
 */

/** Perfil de FIDE o página HTML pequeña: si tarda más, es que no va a contestar. */
export const LIMITE_PAGINA_MS = 15_000;

/** Páginas grandes de la FACV (el calendario de torneos son ~600 KB). */
export const LIMITE_PAGINA_GRANDE_MS = 30_000;

/**
 * `fetch` con tiempo límite y user-agent por defecto.
 *
 * Al agotarse el límite lanza `TimeoutError`, que es lo que hay que dejar
 * escapar hasta el `catch` de cada importador para que lo cuente como error en
 * vez de quedarse esperando.
 */
export function fetchConLimite(
  url: string,
  opciones: {
    headers?: Record<string, string>;
    limiteMs?: number;
    /** "POST" para los formularios (el ranking FACV filtra por club así). */
    metodo?: "GET" | "POST";
    cuerpo?: string;
  } = {}
): Promise<Response> {
  const { headers, limiteMs = LIMITE_PAGINA_MS, metodo = "GET", cuerpo } = opciones;
  const pedir = () =>
    fetch(url, {
      method: metodo,
      body: cuerpo,
      headers: { "user-agent": "Mozilla/5.0", ...headers },
      signal: AbortSignal.timeout(limiteMs),
    });
  return conReintentos(pedir);
}

/**
 * SI LA WEB DICE "ESPERA", SE ESPERA UN POCO Y SE VUELVE A PEDIR (2026-12-01).
 *
 * El propietario pulsó "Sincronizar con la FACV" y le salió "HTTP 429" (demasiadas
 * peticiones). Desde una conexión de casa, diez peticiones seguidas a la misma página
 * dieron diez 200, y el cron no había perdido ningún torneo: no es un bloqueo fijo como
 * el de fide.com, sino uno de vez en cuando. Lo más probable es que la FACV limite por
 * IP y la de Vercel la comparten muchísimas webs. Un 429 o un 503 ("vuelve luego") se
 * reintenta hasta dos veces, esperando lo que diga la web si es poco.
 */
async function conReintentos(pedir: () => Promise<Response>): Promise<Response> {
  for (let intento = 0; ; intento++) {
    const respuesta = await pedir();
    const espera = esperaAntesDeReintentar(
      respuesta.status,
      respuesta.headers.get("retry-after"),
      intento,
      Date.now()
    );
    if (espera === null) return respuesta;
    // Se descarta el cuerpo de la respuesta fallida para no dejar la conexión colgada.
    await respuesta.body?.cancel().catch(() => {});
    await new Promise((r) => setTimeout(r, espera));
  }
}

const REINTENTOS = 2;
const ESPERA_POR_DEFECTO_MS = 3_000;
/** Si la web pide esperar más que esto, no se espera: hay alguien delante de la
 *  pantalla, y es mejor decirle ya que pruebe en unos minutos. */
const ESPERA_MAXIMA_MS = 10_000;

/**
 * Cuánto esperar antes de volver a pedir, o `null` si no hay que reintentar.
 * `retryAfter` es la cabecera tal cual: segundos ("5") o una fecha HTTP.
 */
export function esperaAntesDeReintentar(
  status: number,
  retryAfter: string | null,
  intento: number,
  ahoraMs: number
): number | null {
  if (status !== 429 && status !== 503) return null;
  if (intento >= REINTENTOS) return null;
  let espera = ESPERA_POR_DEFECTO_MS;
  if (retryAfter) {
    const texto = retryAfter.trim();
    if (/^\d+$/.test(texto)) {
      espera = Number(texto) * 1000;
    } else {
      const fecha = Date.parse(texto);
      if (!Number.isNaN(fecha)) espera = Math.max(0, fecha - ahoraMs);
    }
  }
  return espera > ESPERA_MAXIMA_MS ? null : espera;
}

/** El código HTTP para un mensaje de error, explicado cuando hay algo que hacer. */
export function motivoHttp(status: number): string {
  if (status === 429) {
    return "HTTP 429: la web está recibiendo demasiadas peticiones; prueba otra vez en unos minutos";
  }
  return `HTTP ${status}`;
}

/**
 * Ejecuta trabajos en paralelo con un tope de simultáneos.
 *
 * Los importadores que piden una página por jugador lo hacían de uno en uno, y
 * con 48 jugadores eso son más de 30 segundos medidos. Con tope de simultáneos
 * baja a unos pocos, sin llegar a martillear la web de origen.
 *
 * `tareas` se consume con `shift()`, que es seguro porque JavaScript no
 * interrumpe una función a mitad: entre el `shift` y el `await` no se cuela otro
 * hilo.
 */
export async function enParalelo<T>(
  tareas: (() => Promise<T>)[],
  simultaneas: number,
  esperaEntreMs = 0
): Promise<T[]> {
  const pendientes = [...tareas];
  const resultados: T[] = [];

  async function trabajar(): Promise<void> {
    for (;;) {
      const tarea = pendientes.shift();
      if (!tarea) return;
      resultados.push(await tarea());
      if (esperaEntreMs > 0 && pendientes.length > 0) {
        await new Promise((r) => setTimeout(r, esperaEntreMs));
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.max(1, Math.min(simultaneas, pendientes.length)) }, trabajar)
  );
  return resultados;
}

/**
 * ¿Es una URL de chess-results de verdad?
 *
 * Los enlaces a las clasificaciones y a las actas NO los escribimos nosotros: se
 * extraen del HTML de la web de la FACV. Si esa página cambiara —o alguien
 * lograra colarle contenido—, el cron seguiría los enlaces CON PRIVILEGIO DE
 * SERVIDOR hacia donde apuntaran. Comprobar el host antes de seguirlos convierte
 * ese escenario en un aviso en el resultado de la sync en vez de en una petición
 * a un sitio desconocido (hallazgo "SSRF de baja probabilidad" de la auditoría
 * del 2026-08-10).
 */
export function esUrlDeChessResults(url: string): boolean {
  try {
    const { protocol, hostname } = new URL(url);
    return protocol === "https:" && (hostname === "chess-results.com" || hostname === "www.chess-results.com");
  } catch {
    return false;
  }
}
