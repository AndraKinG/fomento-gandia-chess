/**
 * Texto de los avisos de coches. Módulo PURO: las acciones solo buscan a quién
 * mandarlo y llaman a `avisar()`.
 *
 * El tipo de aviso va SIEMPRE en la misma rama que el texto: así no pueden
 * desparejarse (un cuerpo de "sin coche" guardado con el tipo de "plaza liberada").
 *
 * JORNADAS: todos sus avisos de coche van con el tipo `coche_jornada`, del grupo
 * "interclubs" (decisión de la spec: el aviso de coche cuenta en Interclubs). Así quien
 * silencia Interclubs silencia todo lo de los coches de las jornadas, y quien silencia
 * Torneos no se pierde que se ha quedado sin coche para jugar.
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
  const deJornada = datos.evento.tipo === "jornada";
  const donde = datos.nombreEvento;

  switch (aviso.tipo) {
    case "plaza_liberada": {
      const quien = datos.nombrePasajero ?? "Un socio";
      // Quien solo se baja del coche SIGUE YENDO: decir "ya no va a <torneo>" era
      // falso y confundía al conductor.
      const cuerpo =
        aviso.motivo === "se_baja"
          ? `${quien} ya no va en tu coche a ${donde}.`
          : aviso.motivo === "no_convocado"
            ? `${quien} ya no está convocado y deja libre su plaza en tu coche a ${donde}.`
            : `${quien} ya no va a ${donde}.`;
      return {
        tipo: deJornada ? "coche_jornada" : "coche_plaza_libre",
        titulo: "Se ha liberado una plaza",
        cuerpo,
        url,
      };
    }
    case "te_quedas_sin_coche":
      return {
        tipo: deJornada ? "coche_jornada" : "coche_sin_plaza",
        titulo: "Te has quedado sin coche",
        cuerpo: `El coche al que ibas a ${donde} ya no está disponible.`,
        url,
      };
    case "conductor_fuera": {
      // Solo pasa en jornadas (`limpiezaTrasPublicar`), pero el tipo se decide igual
      // que en las demás ramas por si algún día se reutiliza.
      const tipo: TipoAviso = deJornada ? "coche_jornada" : "coche_sin_plaza";
      if (aviso.cocheQuitado) {
        return {
          tipo,
          titulo: "Hemos quitado tu coche",
          cuerpo: `Ya no estás convocado para ${donde} y no llevabas a nadie, así que tu coche se ha quitado.`,
          url,
        };
      }
      const n = aviso.pasajeros;
      return {
        tipo,
        titulo: "Ya no estás convocado",
        cuerpo: `Ya no estás convocado para ${donde}, pero llevas ${n} ${
          n === 1 ? "pasajero" : "pasajeros"
        } en tu coche. Si no lo vas a llevar, quítalo para que ${
          n === 1 ? "busque" : "busquen"
        } otro.`,
        url,
      };
    }
  }
}

/** "Ximo lleva coche a <jornada> · 3 plazas": a los convocados, cuando alguien ofrece coche. */
export function avisoCocheNuevo(datos: {
  matchId: string;
  conductor: string;
  jornada: string;
  plazas: number;
}): TextoAviso {
  return {
    tipo: "coche_jornada",
    titulo: "Hay coche para la jornada",
    cuerpo: `${datos.conductor} lleva coche a ${datos.jornada} · ${datos.plazas} ${
      datos.plazas === 1 ? "plaza" : "plazas"
    }`,
    url: urlDeEvento({ tipo: "jornada", id: datos.matchId }),
  };
}
