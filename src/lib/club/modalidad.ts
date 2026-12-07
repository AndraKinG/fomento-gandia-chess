/**
 * La modalidad de un torneo del club y el ELO con el que se siembra (2026-12-07, petición
 * del propietario): un torneo de rápidas se ordena por el ELO FIDE de rápidas, no por el
 * de clásicas.
 *
 * LA MODALIDAD SALE DE LA CADENCIA, con la regla de la FIDE (Leyes del Ajedrez, apéndices
 * A y B): se cuenta el tiempo base más 60 jugadas de incremento (60 × s segundos = s
 * minutos). 10 minutos o menos es blitz; más de 10 y menos de 60, rápidas; 60 o más,
 * clásicas. Así un 10+5 es de rápidas (10 + 5 = 15) y un 5+3 es blitz (5 + 3 = 8).
 *
 * SI FALTA EL ELO DE ESA MODALIDAD, el de la más cercana y luego el de siempre
 * (`eloParaOrdenar`: FIDE de clásicas → estimado → orden de fuerza). Es lo que hacen los
 * árbitros con quien no tiene ELO de rápidas: ordenarlo por el de clásicas antes que
 * mandarlo al final. En clásicas no cambia nada respecto a antes.
 */
import { eloParaOrdenar } from "@/lib/elo/ranking-oficial";

export type Modalidad = "clasicas" | "rapidas" | "blitz";

export function modalidadDeCadencia(baseMin: number, incrementoS: number): Modalidad {
  const total = baseMin + incrementoS;
  if (total <= 10) return "blitz";
  if (total < 60) return "rapidas";
  return "clasicas";
}

/** Para decirlo en pantalla: "ELO FIDE de rápidas". */
export const NOMBRE_MODALIDAD: Record<Modalidad, string> = {
  clasicas: "clásicas",
  rapidas: "rápidas",
  blitz: "blitz",
};

export type ElosDeFicha = {
  /** FIDE de clásicas (`players.elo_fide`). */
  eloFide: number | null;
  eloFideRapidas: number | null;
  eloFideBlitz: number | null;
  /** Estimado de la junta (`players.elo_otro`). */
  eloOtro: number | null;
  /** El del documento del orden de fuerza. */
  eloOficial: number | null;
};

export function eloParaSembrar(e: ElosDeFicha, modalidad: Modalidad): number | null {
  const deSiempre = eloParaOrdenar({
    numero: null,
    bisIndex: 0,
    nombre: "",
    eloFide: e.eloFide,
    eloOtro: e.eloOtro,
    eloOficial: e.eloOficial,
  });
  if (modalidad === "rapidas") return e.eloFideRapidas ?? deSiempre;
  if (modalidad === "blitz") return e.eloFideBlitz ?? e.eloFideRapidas ?? deSiempre;
  return deSiempre;
}
