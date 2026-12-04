/**
 * Texto de los avisos de coches. Módulo PURO: las acciones solo buscan a quién
 * mandarlo y llaman a `avisar()`.
 *
 * El tipo de aviso va SIEMPRE en la misma rama que el texto: así no pueden
 * desparejarse (un cuerpo de "sin coche" guardado con el tipo de "plaza liberada").
 */

import type { Aviso } from "@/lib/torneos/coches";
import type { TipoAviso } from "@/lib/avisos/politica";
import { urlDeEvento, type Evento } from "./evento";

export type TextoAviso = { tipo: TipoAviso; titulo: string; cuerpo: string; url: string };

export function avisoDeCoche(
  aviso: Aviso,
  datos: { evento: Evento; nombreEvento: string; nombrePasajero: string | null }
): TextoAviso {
  const url = urlDeEvento(datos.evento);
  if (aviso.tipo === "plaza_liberada") {
    const quien = datos.nombrePasajero ?? "Un socio";
    return {
      tipo: "coche_plaza_libre",
      titulo: "Se ha liberado una plaza",
      // Quien solo se baja del coche SIGUE YENDO: decir "ya no va a <torneo>" era
      // falso y confundía al conductor.
      cuerpo:
        aviso.motivo === "se_baja"
          ? `${quien} ya no va en tu coche a ${datos.nombreEvento}.`
          : `${quien} ya no va a ${datos.nombreEvento}.`,
      url,
    };
  }
  return {
    tipo: "coche_sin_plaza",
    titulo: "Te has quedado sin coche",
    cuerpo: `El coche al que ibas a ${datos.nombreEvento} ya no está disponible.`,
    url,
  };
}
