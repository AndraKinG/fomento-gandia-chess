/**
 * Lógica pura del panel de uso de Admin: embudo, quién no entra, tramos de
 * comparación y tendencia. Sin I/O.
 *
 * Las fechas son "YYYY-MM-DD" y se operan en UTC, porque `uso_socios_dia.dia` se
 * escribe en UTC: mezclar la hora local de Madrid movería días en el límite.
 */
import { claveSemana, type Periodo } from "./agrupar";

/** Más de estos días sin entrar y la cuenta sale en "sin entrar". */
export const DIAS_SIN_ENTRAR = 21;

const MS_DIA = 86_400_000;

function aMs(dia: string): number {
  const [a, m, d] = dia.split("-").map(Number);
  return Date.UTC(a, m - 1, d);
}

function deMs(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function sumarDias(dia: string, n: number): string {
  return deMs(aMs(dia) + n * MS_DIA);
}

export type PasoEmbudo = {
  clave: "socios" | "cuenta" | "entraron" | "avisos";
  etiqueta: string;
  valor: number;
  /** 0-100, relativo al primer paso. */
  porcentaje: number;
};

export function embudo(c: { socios: number; conCuenta: number; entraron: number; conAvisos: number }): PasoEmbudo[] {
  const pct = (v: number) => (c.socios > 0 ? Math.round((v / c.socios) * 100) : 0);
  return [
    { clave: "socios", etiqueta: "Socios del club", valor: c.socios, porcentaje: pct(c.socios) },
    { clave: "cuenta", etiqueta: "Con cuenta", valor: c.conCuenta, porcentaje: pct(c.conCuenta) },
    { clave: "entraron", etiqueta: "Han entrado", valor: c.entraron, porcentaje: pct(c.entraron) },
    { clave: "avisos", etiqueta: "Con avisos activados", valor: c.conAvisos, porcentaje: pct(c.conAvisos) },
  ];
}

export type SinEntrar = { profileId: string; nombre: string; diasSinEntrar: number | null };

/** Cuentas que llevan MÁS de `dias` días sin entrar (o nunca han entrado). */
export function sinEntrarDesde(
  cuentas: { profileId: string; nombre: string }[],
  ultimaVisita: Map<string, string>,
  hoy: string,
  dias: number = DIAS_SIN_ENTRAR
): SinEntrar[] {
  const salida: SinEntrar[] = [];
  for (const c of cuentas) {
    const ultima = ultimaVisita.get(c.profileId);
    if (!ultima) {
      salida.push({ profileId: c.profileId, nombre: c.nombre, diasSinEntrar: null });
      continue;
    }
    const sin = Math.round((aMs(hoy) - aMs(ultima)) / MS_DIA);
    if (sin > dias) salida.push({ profileId: c.profileId, nombre: c.nombre, diasSinEntrar: sin });
  }
  return salida.sort((x, y) => {
    if (x.diasSinEntrar === null && y.diasSinEntrar !== null) return -1;
    if (y.diasSinEntrar === null && x.diasSinEntrar !== null) return 1;
    if (x.diasSinEntrar !== y.diasSinEntrar) return (y.diasSinEntrar ?? 0) - (x.diasSinEntrar ?? 0);
    return x.nombre.localeCompare(y.nombre, "es");
  });
}

type Tramo = { desde: string; hasta: string };

/**
 * El tramo en curso y el anterior, del MISMO largo: comparar la semana a medias
 * con la anterior entera hundiría siempre el número de hoy.
 */
export function tramos(hoy: string, periodo: Periodo): { actual: Tramo; anterior: Tramo } {
  if (periodo === "dia") {
    const ayer = sumarDias(hoy, -1);
    return { actual: { desde: hoy, hasta: hoy }, anterior: { desde: ayer, hasta: ayer } };
  }
  if (periodo === "semana") {
    const lunes = claveSemana(hoy);
    return {
      actual: { desde: lunes, hasta: hoy },
      anterior: { desde: sumarDias(lunes, -7), hasta: sumarDias(hoy, -7) },
    };
  }
  const [a, m, d] = hoy.split("-").map(Number);
  // Día 0 del mes siguiente = último día del mes anterior.
  const ultimoDelAnterior = new Date(Date.UTC(a, m - 1, 0));
  const hastaDia = Math.min(d, ultimoDelAnterior.getUTCDate());
  const prefijoAnterior = ultimoDelAnterior.toISOString().slice(0, 7);
  return {
    actual: { desde: `${hoy.slice(0, 7)}-01`, hasta: hoy },
    anterior: { desde: `${prefijoAnterior}-01`, hasta: `${prefijoAnterior}-${String(hastaDia).padStart(2, "0")}` },
  };
}

export type Tendencia = { direccion: "sube" | "baja" | "igual" | "nuevo"; diferencia: number; texto: string };

export function tendencia(actual: number, anterior: number): Tendencia {
  const diferencia = actual - anterior;
  if (diferencia === 0) return { direccion: "igual", diferencia: 0, texto: "=" };
  // "nuevo": no había nada con lo que comparar, un porcentaje no tendría sentido.
  if (anterior === 0) return { direccion: "nuevo", diferencia, texto: `+${diferencia}` };
  if (diferencia > 0) return { direccion: "sube", diferencia, texto: `+${diferencia}` };
  return { direccion: "baja", diferencia, texto: `−${Math.abs(diferencia)}` };
}

/** Alturas en píxeles para un gráfico de barras; el 0 se ve como raya de `minimo`. */
export function alturasBarras(valores: number[], alturaMax: number, minimo = 2): number[] {
  const max = Math.max(0, ...valores);
  if (max === 0) return valores.map(() => minimo);
  return valores.map((v) => Math.max(minimo, Math.round((v / max) * alturaMax)));
}
