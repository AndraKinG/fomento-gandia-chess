"use server";

import { createServerSupabase } from "@/lib/supabase/server";
import { sesionVerificada } from "@/lib/auth/sesion";
import {
  columnaDeEvento,
  esteEvento,
  filaDeEvento,
  leerEvento,
  yaTienesCoche,
  type Evento,
} from "@/lib/coches/evento";
import {
  participantesDeJornada,
  puedeUsarCochesDeJornada,
  type MotivoSinCocheJornada,
} from "@/lib/coches/jornada";
import {
  aplicar,
  avisarCocheNuevo,
  avisarDeCoches,
  leerEstado,
  leerJornadaParaCoches,
  nombreDeEvento,
  refrescarEvento,
  type InfoJornada,
} from "@/lib/coches/servidor";
import {
  efectosDeApuntarse,
  efectosDeBajarse,
  efectosDeBorrarCoche,
  puedeApuntarse,
  puedeCambiarPlazas,
  type MotivoRechazo,
} from "@/lib/torneos/coches";

// Acciones de COCHES, para los dos eventos: torneos de fuera y jornadas de Interclubs
// fuera de casa (Interclubs 2027, punto 17). Vivían en `torneos/facv/actions.ts`; se
// mudaron aquí al abrirse a las jornadas, con el MISMO comportamiento para los torneos.
// Lo que tocan la base y comparten con la asistencia a torneos está en
// `src/lib/coches/servidor.ts`: aquí TODA exportación es una acción llamable desde el
// navegador, así que no se exporta nada más.
//
// QUIÉN, EN LAS JORNADAS (comprobado aquí, en el servidor, no solo en la pantalla):
// ofrecer coche y coger plaza, solo los convocados de la convocatoria PUBLICADA de esa
// jornada y los capitanes de su equipo, si se juega fuera y no se ha jugado
// (`puedeUsarCochesDeJornada`). Bajarse y quitar el coche propio, siempre: salir de un
// coche no se le niega a nadie. Los demás socios ven los coches en solo lectura (la RLS
// de la 0010 ya deja leerlos a cualquier vinculado; esconderlos no protegería nada y
// saber quién lleva coche le sirve a un suplente).

type Resultado = { error?: string };

/**
 * Mensajes de los rechazos del módulo de reglas. Viven aquí y no en el módulo
 * puro porque el módulo no debe saber nada de cómo se le habla al usuario.
 */
function mensajeRechazo(motivo: MotivoRechazo, evento: Evento): string {
  const este = esteEvento(evento.tipo);
  const MENSAJES: Record<MotivoRechazo, string> = {
    coche_lleno: "Ese coche ya está completo.",
    ya_va_en_otro_coche: `Ya tienes plaza en otro coche de ${este}.`,
    es_el_conductor_de_este: "Es tu coche: el conductor no ocupa plaza de pasajero.",
    es_conductor_de_otro: `Ya llevas coche a ${este}.`,
    coche_inexistente: "Ese coche ya no existe.",
  };
  return MENSAJES[motivo];
}

const MENSAJE_JORNADA: Record<MotivoSinCocheJornada, string> = {
  en_casa: "Esta jornada se juega en casa: no hay coches que organizar.",
  jugada: "Esta jornada ya se ha jugado.",
  sin_convocatoria: "Los coches se organizan cuando el capitán publica la convocatoria.",
  no_convocado: "Solo los convocados y el capitán pueden ofrecer coche o apuntarse a uno.",
};

type Yo = { playerId: string; esAdmin: boolean };

/**
 * PUERTA DE LAS ACCIONES DE COCHES. El evento llega del navegador, así que se valida la
 * forma (`leerEvento`) y se vuelve a mirar la sesión con `sesionVerificada()` (pregunta
 * a Supabase si sigue viva) porque todas escriben.
 *
 * `para`: "entrar" (ofrecer coche, coger plaza) exige, en una jornada, poder usar sus
 * coches; "salir" (bajarse, quitar o editar el coche propio) no.
 */
async function puerta(
  valor: unknown,
  para: "entrar" | "salir"
): Promise<{ evento: Evento; yo: Yo; jornada: InfoJornada | null } | { error: string }> {
  const evento = leerEvento(valor);
  // "Ese torneo no existe." es el mensaje de siempre para un evento mal formado (antes
  // solo había torneos): sin forma válida no se sabe qué era.
  if (!evento) return { error: "Ese torneo no existe." };

  const sesion = await sesionVerificada();
  if (!sesion?.playerId) return { error: "No tienes una ficha vinculada" };
  const yo = { playerId: sesion.playerId, esAdmin: sesion.esAdmin };

  if (evento.tipo === "torneo") return { evento, yo, jornada: null };

  const jornada = await leerJornadaParaCoches(evento.id);
  if (!jornada) return { error: "Esa jornada no existe." };
  if (para === "entrar") {
    const permiso = puedeUsarCochesDeJornada(yo.playerId, jornada.jornada);
    if (!permiso.puede) return { error: MENSAJE_JORNADA[permiso.motivo] };
  }
  return { evento, yo, jornada };
}

/** Estado de coches del evento; en jornadas, con sus participantes como "voy". */
function estadoDe(evento: Evento, jornada: InfoJornada | null) {
  return leerEstado(evento, {
    participantes: jornada ? participantesDeJornada(jornada.jornada) : undefined,
  });
}

/**
 * Ofrecer coche. En un torneo exige ir (`voy` o `duda`): ofrecer coche a un torneo al
 * que no vas no tiene sentido, y es una decisión expresa del propietario. En una
 * jornada, ser convocado o capitán (la puerta); y avisa a los convocados.
 */
export async function ofrecerCoche(
  eventoPedido: Evento,
  datos: { plazas: number; horaSalida?: string; puntoSalida?: string; notas?: string }
): Promise<Resultado> {
  const p = await puerta(eventoPedido, "entrar");
  if ("error" in p) return p;
  const { evento, yo, jornada } = p;

  if (!Number.isInteger(datos.plazas) || datos.plazas < 1) {
    return { error: "Di cuántas plazas ofreces (al menos 1)." };
  }

  const estado = await estadoDe(evento, jornada);
  const miAsistencia = estado.asistencias[yo.playerId];
  if (miAsistencia !== "voy" && miAsistencia !== "duda") {
    // Solo puede pasar en torneos: en una jornada la puerta ya ha comprobado que va.
    return { error: "Primero di que vas al torneo y luego ofrece tu coche." };
  }
  // Comprobación previa para el caso normal. El doble clic (dos peticiones a la vez)
  // la pasa dos veces: lo para el índice único de la 0055 con un 23505, que abajo se
  // traduce al MISMO mensaje. Hasta que la 0055 esté aplicada, solo queda esta.
  if (estado.coches.some((c) => c.conductorId === yo.playerId)) {
    return { error: yaTienesCoche(evento.tipo) };
  }
  // Un pasajero no puede además conducir: tendría que bajarse primero.
  if (estado.asientos.some((a) => a.playerId === yo.playerId)) {
    return { error: "Bájate del coche en el que vas antes de ofrecer el tuyo." };
  }

  const supabase = await createServerSupabase();
  const { error } = await supabase.from("cars").insert({
    ...filaDeEvento(evento),
    conductor_id: yo.playerId,
    plazas: datos.plazas,
    hora_salida: datos.horaSalida?.trim() || null,
    punto_salida: datos.puntoSalida?.trim() || null,
    notas: datos.notas?.trim() || null,
  });
  if (error) {
    // 23505 = unique_violation: `cars_un_coche_por_torneo` / `_por_jornada` (0055).
    if (error.code === "23505") return { error: yaTienesCoche(evento.tipo) };
    return { error: error.message };
  }

  if (jornada) await avisarCocheNuevo(evento.id, jornada, yo.playerId, datos.plazas);
  refrescarEvento(evento);
  return {};
}

/** Coger plaza en un coche. En un torneo implica decir que vas (regla 2). */
export async function apuntarseACoche(
  eventoPedido: Evento,
  cocheId: string
): Promise<Resultado> {
  const p = await puerta(eventoPedido, "entrar");
  if ("error" in p) return p;
  const { evento, yo, jornada } = p;

  const estado = await estadoDe(evento, jornada);
  const permiso = puedeApuntarse(yo.playerId, cocheId, estado);
  if (!permiso.puede) return { error: mensajeRechazo(permiso.motivo, evento) };

  const { cambios } = efectosDeApuntarse(yo.playerId, cocheId, estado);
  const error = await aplicar(cambios, evento);
  if (error) return { error };

  refrescarEvento(evento);
  return {};
}

/** Bajarse de un coche sin cambiar la asistencia al torneo. */
export async function bajarseDeCoche(eventoPedido: Evento): Promise<Resultado> {
  const p = await puerta(eventoPedido, "salir");
  if ("error" in p) return p;
  const { evento, yo, jornada } = p;

  const estado = await estadoDe(evento, jornada);
  const { cambios, avisos } = efectosDeBajarse(yo.playerId, estado);
  if (cambios.length === 0) {
    return { error: `No vas en ningún coche de ${esteEvento(evento.tipo)}.` };
  }

  const error = await aplicar(cambios, evento);
  if (error) return { error };

  // "<Nombre> ya no va en tu coche a <evento>": sigue yendo, solo deja este coche.
  await avisarDeCoches(avisos, evento, await nombreDeEvento(evento, jornada));
  refrescarEvento(evento);
  return {};
}

/**
 * Borrar un coche. Sus pasajeros pierden la plaza y reciben aviso, pero **su
 * asistencia al torneo no se toca** (regla 5).
 *
 * ORDEN: permiso → borrar → avisar (2026-12-04). Antes se avisaba ANTES de borrar
 * y sin comprobar de quién era el coche: si la RLS paraba el borrado (no eras el
 * conductor), el borrado no tocaba ninguna fila sin dar error y los pasajeros ya
 * habían recibido "te has quedado sin coche" de un coche que seguía en pie.
 *
 * Quién puede: el conductor o un admin, lo mismo que la RLS de la 0010 (que sigue
 * siendo la barrera). A quién avisar se lee ANTES (los asientos caen en cascada con
 * el coche), pero SI se avisa lo decide lo que devuelve el propio borrado.
 */
export async function borrarCoche(eventoPedido: Evento, cocheId: string): Promise<Resultado> {
  const p = await puerta(eventoPedido, "salir");
  if ("error" in p) return p;
  const { evento, yo, jornada } = p;

  const estado = await estadoDe(evento, jornada);
  const coche = estado.coches.find((c) => c.id === cocheId);
  if (!coche) return { error: "Ese coche ya no existe." };
  if (coche.conductorId !== yo.playerId && !yo.esAdmin) {
    return { error: "Solo quien lleva el coche puede quitarlo." };
  }

  const { avisos } = efectosDeBorrarCoche(cocheId, estado);

  // Basta borrar el coche: sus asientos caen en cascada (FK de la 0010).
  const supabase = await createServerSupabase();
  const { data: borrados, error } = await supabase
    .from("cars")
    .delete()
    .eq("id", cocheId)
    .eq(columnaDeEvento(evento), evento.id)
    .select("id");
  if (error) return { error: error.message };
  if (!borrados || borrados.length === 0) {
    // Otro lo borró antes, o la RLS no dejó: en los dos casos no hay nada que avisar.
    return { error: "Ese coche ya no existe." };
  }

  await avisarDeCoches(avisos, evento, await nombreDeEvento(evento, jornada));
  refrescarEvento(evento);
  return {};
}

/** Editar el coche propio. No permite dejar menos plazas que pasajeros. */
export async function editarCoche(
  eventoPedido: Evento,
  cocheId: string,
  datos: { plazas: number; horaSalida?: string; puntoSalida?: string; notas?: string }
): Promise<Resultado> {
  const p = await puerta(eventoPedido, "salir");
  if ("error" in p) return p;
  const { evento, yo, jornada } = p;

  const estado = await estadoDe(evento, jornada);
  // LA ACCIÓN RE-VERIFICA, como en `borrarCoche` (repaso del 2026-12-16): la RLS ya no
  // deja tocar un coche ajeno, pero sin esto el update no cambiaba nada y la acción
  // respondía "hecho" igual.
  const coche = estado.coches.find((c) => c.id === cocheId);
  if (!coche) return { error: "Ese coche ya no existe." };
  if (coche.conductorId !== yo.playerId && !yo.esAdmin) {
    return { error: "Solo quien lleva el coche puede cambiarlo." };
  }
  const permiso = puedeCambiarPlazas(cocheId, datos.plazas, estado);
  if (!permiso.puede) {
    return {
      error:
        permiso.motivo === "minimo_una_plaza"
          ? "Un coche tiene que ofrecer al menos una plaza."
          : `Ya llevas ${permiso.ocupadas} ${permiso.ocupadas === 1 ? "pasajero" : "pasajeros"}: no puedes dejarlo en ${datos.plazas}.`,
    };
  }

  const supabase = await createServerSupabase();
  const { data: cambiados, error } = await supabase
    .from("cars")
    .update({
      plazas: datos.plazas,
      hora_salida: datos.horaSalida?.trim() || null,
      punto_salida: datos.puntoSalida?.trim() || null,
      notas: datos.notas?.trim() || null,
    })
    .eq("id", cocheId)
    .eq(columnaDeEvento(evento), evento.id)
    .select("id");
  if (error) return { error: error.message };
  // Otro lo borró entre medias, o la RLS no dejó: no se ha cambiado nada.
  if (!cambiados || cambiados.length === 0) return { error: "Ese coche ya no existe." };

  refrescarEvento(evento);
  return {};
}
