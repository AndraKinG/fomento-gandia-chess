import { offsetMadrid } from "@/lib/import/facv-calendario";

/**
 * Fecha (YYYY-MM-DD) del calendario de Madrid en la que cae un instante
 * timestamptz (tal y como lo devuelve Supabase, en UTC). Usa `Intl` con la
 * zona horaria explícita para no depender de en qué zona corre el proceso
 * Node (dev local vs. Vercel) ni de la aritmética manual de DST.
 */
export function fechaMadrid(fechaHoraISO: string): string {
  // El formato "en-CA" es el truco habitual para obtener YYYY-MM-DD de Intl.
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(
    new Date(fechaHoraISO)
  );
}

/**
 * Formatea un instante ISO (timestamptz) para mostrarlo en pantalla, siempre
 * en la zona horaria de Madrid y locale es-ES — sin esto, cada pantalla que
 * usa `new Date(...).toLocaleString(...)` sin `timeZone` explícito muestra
 * una hora distinta según en qué TZ corre el proceso Node (dev local vs.
 * Vercel en UTC). Centraliza aquí el formateo para que no se repita (ni se
 * olvide) el `timeZone: "Europe/Madrid"` en cada pantalla.
 *
 * Devuelve "Sin fecha" si `fechaHoraISO` es null o no es una fecha válida.
 * `opciones` se pasan tal cual a `toLocaleString`, salvo `timeZone` que
 * siempre se fuerza a "Europe/Madrid".
 */
export function formatearFechaMadrid(
  fechaHoraISO: string | null,
  opciones?: Intl.DateTimeFormatOptions
): string {
  if (!fechaHoraISO) return "Sin fecha";
  const fecha = new Date(fechaHoraISO);
  if (Number.isNaN(fecha.getTime())) return "Sin fecha";
  return fecha.toLocaleString("es-ES", { ...opciones, timeZone: "Europe/Madrid" });
}

/**
 * Valor de un `<input type="datetime-local">` ("2026-12-12T19:00", sin zona) leído
 * COMO HORA DE MADRID → instante ISO en UTC. null si no tiene esa forma.
 *
 * POR QUÉ HACE FALTA (fallo de la hora de ronda, 2026-12-06): `new Date("2026-12-12T19:00")`
 * lo lee en la zona del PROCESO. En el PC del propietario es Madrid y salía bien; en
 * Vercel es UTC, así que se guardaban las 19:00 UTC —las 20:00 en Madrid, 21:00 en
 * verano— y el aviso de "empieza en una hora" llegaba cuando la ronda ya empezaba.
 */
export function instanteDesdeHoraMadrid(valor: string): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(valor.trim());
  if (!m) return null;
  const d = new Date(`${m[1]}T${m[2]}:${m[3]}:${m[4] ?? "00"}${offsetMadrid(m[1])}`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/**
 * Lo contrario: instante ISO → valor de un `<input type="datetime-local">` en hora de
 * Madrid, se abra la pantalla donde se abra. "" si no hay fecha o no vale.
 */
export function horaMadridParaInput(fechaHoraISO: string | null): string {
  if (!fechaHoraISO) return "";
  const d = new Date(fechaHoraISO);
  if (Number.isNaN(d.getTime())) return "";
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Madrid",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(d)
      .map((p) => [p.type, p.value])
  );
  return `${partes.year}-${partes.month}-${partes.day}T${partes.hour}:${partes.minute}`;
}

/** Día siguiente a `fecha` (YYYY-MM-DD), en aritmética UTC pura (sin DST). */
function diaSiguiente(fecha: string): string {
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Límites [desde, hasta) en timestamptz UTC del día `fecha` (YYYY-MM-DD) tal
 * y como transcurre en Madrid, para usar en comparaciones `>= desde AND <
 * hasta` sobre columnas `fecha_hora`.
 */
export function limitesDiaMadrid(fecha: string): { desde: string; hasta: string } {
  const manana = diaSiguiente(fecha);
  return {
    desde: `${fecha}T00:00:00${offsetMadrid(fecha)}`,
    hasta: `${manana}T00:00:00${offsetMadrid(manana)}`,
  };
}
