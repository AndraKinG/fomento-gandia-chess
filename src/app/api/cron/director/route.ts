import { NextResponse, type NextRequest } from "next/server";
import { cronAutorizado } from "@/lib/seguridad/secreto-cron";
import { pedirDisponibilidadSemana, recordarPendientes } from "@/lib/push/disponibilidad";
import {
  sincronizarResultadosYActas,
  sincronizarSemanalCore,
} from "@/lib/import/sync-semanal";
import { reintentarAvisosFallidos } from "@/lib/avisos/reintentar";
import { atenderPartidasAbandonadas } from "@/lib/vivo/abandonadas";
import { prepararCronicaInterclubs } from "@/lib/noticias/interclubs";
import { prepararNoticiaTorneo } from "@/lib/noticias/torneo";
import { limpiarDatosViejos } from "@/lib/privacidad/limpiar";

export const maxDuration = 300;

/** La crónica nunca debe tumbar la acción del día: si falla, se cuenta en el JSON. */
async function cronicaSinRomper(): Promise<unknown> {
  try {
    return await prepararCronicaInterclubs();
  } catch (e) {
    console.error("[noticias] crónica del Interclubs", e);
    return { error: e instanceof Error ? e.message : "fallo desconocido" };
  }
}

// Ventana ampliada SOLO para el parámetro de prueba `?forzar=`, para poder
// verificar el cron en local/producción sin depender de que haya una
// jornada real dentro de la ventana semanal habitual. La lógica real
// (lunes/jueves sin forzar) sigue usando los valores por defecto de
// `pedirDisponibilidadSemana`/`recordarPendientes` (7 y 4 días).
const DIAS_VENTANA_PRUEBA = 60;

/**
 * Cron "director de orquesta": según el día de la semana (UTC), decide qué toca.
 *
 * EL CALENDARIO SALE DE CUÁNDO SE JUEGA DE VERDAD, y esto se corrigió el 2026-08-26
 * mirando las 31 jornadas de la temporada 2026: **28 se jugaron en SÁBADO y 3 en
 * domingo, todas a las 17:00**. Ninguna en viernes. Y la sincronización estaba puesta el
 * VIERNES, o sea el día ANTES de la jornada: recogía los resultados del sábado anterior
 * con **seis días de retraso**, y durante toda la semana la app enseñaba la clasificación
 * vieja. Era el peor día posible de los siete.
 *
 * - **Domingo (0): sincroniza.** El día después de la jornada, que es cuando la FACV
 *   publica los resultados —el mismo sábado por la noche o el domingo—.
 * - **Lunes (1): pide disponibilidad Y VUELVE A SINCRONIZAR.** La segunda pasada es la
 *   red: si el domingo la FACV aún no había subido las actas, el lunes ya están, y así no
 *   hay que esperar una semana entera. Es lo que pidió el propietario ("dos crones para
 *   el resultado, por si el primero llama y no recoge info").
 * - **Jueves (4): recuerda** a quien no ha contestado la disponibilidad (2 días antes de
 *   la jornada del sábado).
 * - Resto de días: solo las dos redes de seguridad de abajo (reintento de avisos y
 *   partidas en vivo abandonadas: cerrar o anular), que corren TODOS los días.
 *
 * POR QUÉ DOS PASADAS Y NO DOS CRONES DE VERCEL: el plan Hobby permite UNA ejecución al
 * día, así que un segundo cron no existe. Pero un día puede hacer dos cosas, y sale
 * gratis. La sincronización es idempotente (crea o actualiza, nunca duplica) y tarda
 * ~18 s, así que repetirla no cuesta nada.
 *
 * SE HACE TODO EL AÑO y no solo en temporada de Interclubs: fuera de temporada no hay
 * jornadas nuevas que traer, la pasada no encuentra nada y termina igual de rápido.
 * Condicionarlo por meses sería una fecha más que mantener a cambio de nada.
 *
 * Acepta `?forzar=pedir|recordar|sync|resultados|noticias` (gated por el mismo CRON_SECRET;
 * `pedir` y `recordar` admiten además `&seco=1`, que no guarda ni manda nada),
 * y `?forzar=torneo&id=<uuid>` para preparar a mano el borrador de un torneo del club ya
 * cerrado (idempotente por su clave; dice qué ha pasado: creada, rehecha, nada, sin-datos).
 * `sync` y `resultados` no dependen de ventana de días, a diferencia de pedir/recordar:
 * traer resultados no tiene "ventana semanal", se puede ejecutar cualquier día.
 *
 * **`forzar=resultados` NO ES SOLO PARA PRUEBAS**: es lo que llaman las tres tareas de
 * pg_cron del fin de semana de jornada (migración 0049) — sábado 22:00, sábado 23:55 y
 * domingo 14:00, hora de Madrid. Recién acabada la jornada lo único que puede haber
 * cambiado son el marcador y el acta, así que esa pasada se salta el orden de fuerza, el
 * calendario de Interclubs, el ELO, el calendario de torneos y los enlaces. **Van por pg_cron y no por Vercel porque
 * el plan Hobby permite UNA ejecución al día**, y aquí hacen falta tres a horas
 * concretas.
 */
export async function GET(request: NextRequest) {
  if (!cronAutorizado(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const forzar = searchParams.get("forzar");

  // EN SECO (`?forzar=pedir&seco=1` / `?forzar=recordar&seco=1`): dice a cuántos iría el
  // "¿Puedes jugar?", por qué jornadas y con qué texto, SIN guardar ni mandar nada. Va
  // ANTES de las redes de seguridad de abajo a propósito: el reintento de avisos manda
  // push y la limpieza borra filas, y una prueba en seco no debe escribir nada.
  const seco = searchParams.get("seco") === "1";
  if (seco && forzar === "pedir") {
    const resultado = await pedirDisponibilidadSemana(DIAS_VENTANA_PRUEBA, { seco: true });
    return NextResponse.json({ accion: "pedir", forzado: true, ...resultado });
  }
  if (seco && forzar === "recordar") {
    const resultado = await recordarPendientes(DIAS_VENTANA_PRUEBA, { seco: true });
    return NextResponse.json({ accion: "recordar", forzado: true, ...resultado });
  }
  // `seco` con cualquier otra cosa se RECHAZA antes de escribir nada: la sync, los
  // resultados o la crónica no tienen modo seco, y aceptarlo en silencio haría creer que
  // una "sync en seco" es inofensiva cuando escribiría de verdad.
  if (seco) {
    return NextResponse.json(
      { error: "El modo seco solo vale con forzar=pedir o forzar=recordar" },
      { status: 400 }
    );
  }

  // Reintento de avisos fallidos (y `pendiente` huérfanos): TODOS LOS DÍAS,
  // no solo el día que le tocaría si se multiplexara como lo de abajo. El
  // multiplexado por día de semana es para tareas SEMANALES (pedir una vez,
  // recordar una vez, sincronizar una vez); un aviso que se quedó sin
  // entregar no tiene "su día de la semana", cuanto antes se reintente
  // mejor. Es barato — `notifications_a_reintentar` es un índice parcial y
  // lo normal es 0 filas — así que no hace falta ahorrárselo ningún día.
  // `reintentarAvisosFallidos` nunca lanza (ver su cabecera): un fallo ahí
  // no puede tumbar la acción del día, así que va suelta y antes que nada.
  const avisos = await reintentarAvisosFallidos();

  // Partidas en vivo abandonadas (se cierran por tiempo, o se anulan si no llegaron a
  // empezar; ver `abandonadas.ts`): MISMO TRATO que
  // los avisos —todos los días y en cada pasada— porque tampoco tienen día de la semana.
  // Nunca lanza (ver `abandonadas.ts`), así que tampoco tumba la tarea del día.
  const partidas = await atenderPartidasAbandonadas();

  // Borrado de datos personales que han pasado su plazo (política de privacidad):
  // IP de envíos (30 días), días de uso por socio (12 meses) y solicitudes no aceptadas
  // (1 año). Todos los días, sin día de la semana, y nunca lanza (ver `limpiar.ts`).
  const limpieza = await limpiarDatosViejos();

  if (forzar === "pedir") {
    const resultado = await pedirDisponibilidadSemana(DIAS_VENTANA_PRUEBA);
    return NextResponse.json({ accion: "pedir", forzado: true, avisos, partidas, limpieza, ...resultado });
  }
  if (forzar === "recordar") {
    const resultado = await recordarPendientes(DIAS_VENTANA_PRUEBA);
    return NextResponse.json({ accion: "recordar", forzado: true, avisos, partidas, limpieza, ...resultado });
  }
  if (forzar === "sync") {
    const resultado = await sincronizarSemanalCore();
    return NextResponse.json({ accion: "sync", forzado: true, avisos, partidas, limpieza, ...resultado });
  }
  // LA PASADA CORTA, la que llama pg_cron el sábado por la noche: solo resultados y
  // actas, que es lo único que cambia recién acabada la jornada. Ver la migración 0049.
  if (forzar === "resultados") {
    const resultado = await sincronizarResultadosYActas();
    return NextResponse.json({ accion: "resultados", forzado: true, avisos, partidas, limpieza, ...resultado });
  }

  // Crónica del Interclubs a mano (el lunes también corre sola). Idempotente por clave.
  if (forzar === "noticias") {
    const noticias = await cronicaSinRomper();
    return NextResponse.json({ accion: "noticias", forzado: true, avisos, partidas, limpieza, noticias });
  }

  // El borrador de un torneo del club, a mano. Existe porque al cerrar el Social Fomento
  // 2026 (2026-12-01) el `after()` de la acción no llegó a crearlo y no dejó rastro: aquí
  // hay 300 s de margen y la respuesta dice qué ha pasado. Idempotente por `clave_origen`.
  if (forzar === "torneo") {
    const id = searchParams.get("id") ?? "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      return NextResponse.json({ error: "Falta un id de torneo válido" }, { status: 400 });
    }
    let torneo: string;
    try {
      torneo = await prepararNoticiaTorneo(id);
    } catch (e) {
      torneo = `error: ${e instanceof Error ? e.message : String(e)}`;
    }
    return NextResponse.json({ accion: "torneo", forzado: true, avisos, partidas, limpieza, torneo });
  }

  const dia = new Date().getUTCDay();
  switch (dia) {
    case 0: {
      // Domingo: el día después de la jornada. Primera pasada por los resultados.
      const resultado = await sincronizarSemanalCore();
      return NextResponse.json({ dia, accion: "sync", avisos, partidas, limpieza, ...resultado });
    }
    case 1: {
      // Lunes: la disponibilidad de la semana Y la segunda pasada de la sync.
      //
      // EL ORDEN IMPORTA: primero sincronizar y después pedir. La sync trae el calendario
      // de Interclubs (desde el Interclubs 2027; antes NO creaba jornadas, solo ponía
      // marcadores en las que ya había), así que puede crear la jornada de este fin de
      // semana si la FACV la publicó tarde o mover su fecha. Pidiendo antes, se pediría
      // disponibilidad para una jornada que todavía no existe o con la fecha vieja.
      const sync = await sincronizarSemanalCore();
      const resultado = await pedirDisponibilidadSemana();
      // Crónica de la jornada del fin de semana, ya con los resultados sincronizados.
      // Un fallo aquí no puede romper la petición de disponibilidad.
      const noticias = await cronicaSinRomper();
      return NextResponse.json({ dia, accion: "pedir+sync", avisos, partidas, limpieza, sync, noticias, ...resultado });
    }
    case 4: {
      // Jueves: recordar a quien no ha contestado, dos días antes del sábado.
      const resultado = await recordarPendientes();
      // Reintento de la crónica: si el lunes falló, desde el jueves la ventana de 7 días
      // aún cubre el sábado anterior. Idempotente por clave: lo ya creado da "nada".
      const noticias = await cronicaSinRomper();
      return NextResponse.json({ dia, accion: "recordar", avisos, partidas, limpieza, noticias, ...resultado });
    }
    default:
      return NextResponse.json({ dia, accion: "nada", avisos, partidas, limpieza });
  }
}

/**
 * POST, IGUAL QUE GET. Las tres pasadas de resultados del fin de semana (pg_cron, migración
 * 0049) llaman con `net.http_post`, y esta ruta solo tenía GET: Next contestaba 405 y las
 * pasadas NO HAN FUNCIONADO NUNCA (descubierto en la revisión del Interclubs del
 * 2026-12-03). Los "200" que se veían en `net._http_response` eran de `avisar-rondas`, que
 * llama a `/api/cron/rondas` (esa sí acepta los dos). El cron de Vercel sigue usando GET.
 */
export async function POST(request: NextRequest) {
  return GET(request);
}
