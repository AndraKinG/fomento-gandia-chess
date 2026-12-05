/**
 * Política de avisos: a quién se le manda push y qué hacer con los fallos.
 *
 * PURO a propósito: decide, no ejecuta. Lo que toca Supabase o el servicio de
 * push (leer suscripciones, mandar el POST, borrar filas) va en otro módulo,
 * que puede probarse contra una base real sin arrastrar esta lógica, y esta
 * lógica puede probarse sin arrastrar la base.
 */

export type GrupoAviso = "interclubs" | "torneos" | "partidas" | "gestion";

export type TipoAviso =
  | "convocatoria"
  | "disponibilidad_peticion"
  | "disponibilidad_recordatorio"
  | "torneo_interes"
  | "torneo_primer_apuntado"
  | "ronda_hora"
  | "resultado_propuesto"
  | "resultado_rechazado"
  | "mote_pedido"
  | "mote_resuelto"
  | "coche_plaza_libre"
  | "coche_sin_plaza"
  | "coche_jornada"
  | "reto_aceptado"
  | "partida_pedida"
  | "alta_socio"
  | "vinculacion"
  | "fichas_nuevas"
  | "ficha_no_encontrada"
  | "error_nuevo"
  | "noticia_pendiente"
  | "noticia_resuelta"
  | "cuenta_borrada";

/** A qué grupo pertenece cada tipo (tabla de la spec): así se silencia por grupo. */
export const GRUPO_DE: Record<TipoAviso, GrupoAviso> = {
  convocatoria: "interclubs",
  disponibilidad_peticion: "interclubs",
  disponibilidad_recordatorio: "interclubs",
  torneo_interes: "torneos",
  torneo_primer_apuntado: "torneos",
  // "Tu ronda empieza a las 19:00", una hora antes (migración 0037). Va en
  // `torneos` y no en `partidas` porque lo manda el torneo, no un rival: quien
  // silencia los torneos del club está silenciando también sus horarios.
  ronda_hora: "torneos",
  // "Confirma el resultado" y "Resultado rechazado": los manda la mesa de un
  // torneo del club, no un rival fuera de él. Van en `torneos` y no en
  // `partidas`, igual que ronda_hora.
  resultado_propuesto: "torneos",
  resultado_rechazado: "torneos",
  // Los motes son gestión del club: "X pide llamarse Ximo" va a la junta y la
  // respuesta al socio. No es de partidas ni de torneos.
  // "No me encuentro en la lista": lo manda un socio que se ha registrado y no
  // puede vincularse porque su ficha no está en el orden de fuerza. Es gestión pura
  // y va a la junta — y es de lo más urgente que reciben, porque al otro lado hay
  // alguien que NO puede entrar en la app.
  ficha_no_encontrada: "gestion",
  mote_pedido: "gestion",
  mote_resuelto: "gestion",
  coche_plaza_libre: "torneos",
  coche_sin_plaza: "torneos",
  // Coches de las jornadas de Interclubs fuera de casa (Interclubs 2027): "X lleva coche
  // a <jornada>" y los cambios de plaza de esos coches. En Interclubs y no en Torneos
  // (decisión de la spec): es de la jornada que juegas, no de un torneo.
  coche_jornada: "interclubs",
  reto_aceptado: "partidas",
  // "Fulano quiere jugar ya vuestra partida del torneo" (0059): la pide el rival de un
  // torneo del club, no un reto amistoso. En `torneos`, como ronda_hora.
  partida_pedida: "torneos",
  alta_socio: "gestion",
  vinculacion: "gestion",
  fichas_nuevas: "gestion",
  // Un fallo de la app (monitorización propia, 0052). Solo les llega a los admins.
  error_nuevo: "gestion",
  // Noticias del club: "hay una para revisar" va a la junta y la respuesta al
  // socio que propuso. Gestión pura, como los motes.
  noticia_pendiente: "gestion",
  noticia_resuelta: "gestion",
  // "Fulano ha borrado su cuenta": a la junta y a los admins. Gestión pura.
  cuenta_borrada: "gestion",
};

/**
 * Tipos que ignoran el silencio del socio (decisión del propietario).
 *
 * Solo la convocatoria: si el capitán te convoca, te enteras aunque hayas
 * silenciado Interclubs, porque de eso depende si vas a jugar o no.
 */
export const NO_SILENCIABLES: readonly TipoAviso[] = ["convocatoria"];

/** ¿Se le manda push a este socio por este aviso? */
export function debePush(
  tipo: TipoAviso,
  destinatario: { silenciados: string[]; tieneSuscripcion: boolean }
): boolean {
  // Sin suscripción no hay dónde mandarlo. No es un fallo: el aviso se queda
  // en la bandeja igual, así que esto no es "fallido", es que no aplica.
  if (!destinatario.tieneSuscripcion) return false;

  if (NO_SILENCIABLES.includes(tipo)) return true;

  return !destinatario.silenciados.includes(GRUPO_DE[tipo]);
}

/** Qué hacer con un fallo de envío, según lo que respondió el servicio de push. */
export function tratarFallo(
  statusCode: number | undefined
): { estado: "no_tocaba"; borrarSuscripcion: true } | { estado: "fallido"; borrarSuscripcion: false } {
  // 404/410: el navegador ya no reconoce esa suscripción (desinstalada,
  // caducada...). Reintentar es tirar el aviso a un buzón que ya no existe;
  // lo que corresponde es limpiar la suscripción, no marcarlo como fallo.
  if (statusCode === 404 || statusCode === 410) {
    return { estado: "no_tocaba", borrarSuscripcion: true };
  }
  return { estado: "fallido", borrarSuscripcion: false };
}

/** ¿Se reintenta este aviso fallido? Una sola vez (spec). */
export function debeReintentar(aviso: { push: string; push_intentos: number }): boolean {
  return aviso.push === "fallido" && aviso.push_intentos < 1;
}

/**
 * Qué pasó al mandar el push a UN dispositivo concreto de un socio (ver
 * `intentarPush` en `src/lib/push/send.ts`, que es quien produce estos
 * valores). Vive aquí y no en `send.ts` porque es la forma de dato que
 * `estadoPushDeAviso` decide, y las dos deben cambiar juntas.
 */
export type ResultadoDispositivo =
  | { entregado: true }
  | { entregado: false; estado: "fallido" | "no_tocaba" };

/**
 * Agrega el resultado de mandar el push a TODOS los dispositivos de un socio
 * (0, 1 o varios: la suscripción es por dispositivo y navegador) en el
 * estado único que se guarda en la fila de `notifications`.
 *
 * Reglas:
 * - Si al menos un dispositivo lo recibió, el aviso llegó: da igual que otro
 *   dispositivo del mismo socio haya fallado. `entregado`.
 * - Si no llegó a ninguno pero al menos uno fue un fallo "de verdad" (no una
 *   suscripción muerta que `tratarFallo` ya limpió), hay algo que reintentar:
 *   `fallido`, y el cron lo recoge (una vez, ver `debeReintentar`).
 * - Si todos acabaron en `no_tocaba` (suscripciones muertas, 404/410) o no
 *   había NINGÚN dispositivo en el momento de mandar (lista vacía: pudo
 *   borrarse justo entre comprobar `tieneSuscripcion` y intentar el push), no
 *   queda nada que reintentar: `no_tocaba`.
 */
export function estadoPushDeAviso(
  resultados: ResultadoDispositivo[]
): "entregado" | "fallido" | "no_tocaba" {
  if (resultados.some((r) => r.entregado)) return "entregado";
  if (resultados.some((r) => !r.entregado && r.estado === "fallido")) return "fallido";
  return "no_tocaba";
}
