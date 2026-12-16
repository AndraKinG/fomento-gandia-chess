"use server";

import { normalizarFideId } from "@/lib/club/fide-id";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { esAdmin, esJunta } from "@/lib/auth/es-admin";
import { sesionVerificada } from "@/lib/auth/sesion";
import { actualizarEloActualCore } from "@/lib/import/facv-elo-actual-apply";
import { parseOrdenFuerza } from "@/lib/import/orden-fuerza-parser";
import { sincronizarOrdenFuerzaFACVCore } from "@/lib/import/facv-of-apply";
import {
  avisoCruceAproximado,
  buscarFicha,
  buscarFichaDelOrden,
  claveNombre,
  indicePorNombre,
} from "@/lib/import/cruzar-nombres";
import { colocarFichaManual, eloOficialDe, ordenPublicado } from "@/lib/elo/colocar-ficha";
import { fichaEsDePrueba } from "@/lib/club/equipos-de-prueba";
import { moteOcupado, textoOcupado, validarMote } from "@/lib/club/mote";
import { avisar } from "@/lib/avisos/enviar";
import {
  AVISO_TEMPORADA_SIN_ORDEN,
  peticionRepetida,
  validarTemporadaNueva,
  type TemporadaReciente,
} from "@/lib/temporada-nueva";
import { registrarError } from "@/lib/errores/registrar";
import { avisosBajasEnOrden } from "@/lib/import/bajas-en-orden";

/**
 * Descarga la página pública del orden de fuerza oficial FACV del club y la
 * sincroniza con `force_order` de la temporada activa.
 * Acción de servidor gateada por sesión admin.
 */
export async function sincronizarOrdenFuerzaFACV(importarAunqueParezcaViejo = false): Promise<{
  creados: number;
  actualizados: number;
  avisos?: string[];
  ordenDeOtraTemporada?: boolean;
  error?: string;
}> {
  if (!(await esAdmin())) {
    return { creados: 0, actualizados: 0, error: "Solo el admin puede hacer esto" };
  }
  // La casilla "Importar aunque se parezca…": solo un booleano de verdad cuenta (a una
  // acción se la puede llamar a mano con cualquier cosa), y solo vale aquí, con el admin
  // ya comprobado arriba. El cron no pasa por esta acción.
  const resultado = await sincronizarOrdenFuerzaFACVCore({
    importarAunqueParezcaViejo: importarAunqueParezcaViejo === true,
  });
  if (!resultado.error) revalidatePath("/club/admin/orden-fuerza");
  return resultado;
}

/**
 * El 23505 de los dos índices de `seasons` de la migración 0055, en castellano. Cualquier
 * otro error se devuelve tal cual.
 */
function mensajeAltaTemporada(error: { code?: string; message: string }): string {
  if (error.code === "23505" && error.message.includes("seasons_nombre_unico")) {
    return "Ya hay una temporada con ese nombre (sin mirar mayúsculas). Elige otro.";
  }
  if (error.code === "23505" && error.message.includes("seasons_una_activa")) {
    return "Ya hay otra temporada activa: solo puede haber una. Recarga la página y vuelve a probar.";
  }
  return error.message;
}

/**
 * Deja las temporadas como estaban tras un alta a medias: borra la nueva (si llegó a
 * crearse) y reactiva las de antes. Devuelve null si lo consiguió, o el texto que hay que
 * enseñar si no — y en ese caso ya lo ha mandado a Admin → Errores. Lo usan "Abrir
 * temporada nueva" y la importación manual. Sin exportar: en un fichero "use server" todo
 * lo exportado es una acción llamable desde el navegador.
 */
async function deshacerAltaTemporada(
  admin: ReturnType<typeof createAdminClient>,
  idNueva: string | null,
  idsPrevios: readonly string[],
  quien: string
): Promise<string | null> {
  const fallos: string[] = [];
  if (idNueva) {
    const { error } = await admin.from("seasons").delete().eq("id", idNueva);
    if (error) fallos.push(`borrar la temporada nueva (${error.message})`);
  }
  if (idsPrevios.length > 0) {
    const { error } = await admin
      .from("seasons").update({ activa: true }).in("id", [...idsPrevios]);
    if (error) fallos.push(`reactivar la temporada anterior (${error.message})`);
  }
  if (fallos.length === 0) return null;
  const detalle = fallos.join("; ");
  await registrarError({
    origen: "servidor",
    mensaje: `${quien}: no se pudo deshacer el cambio a medias: ${detalle}`,
    ruta: "/club/admin/orden-fuerza",
  });
  return `No se pudo dejar todo como estaba: ${detalle}. Revisa las temporadas en Supabase.`;
}

export type ResultadoAbrirTemporada = {
  creados: number;
  actualizados: number;
  avisos?: string[];
  /**
   * La temporada está abierta pero SIN orden de fuerza: la FACV aún enseñaba el de la
   * temporada pasada y no se ha importado (ver `AVISO_TEMPORADA_SIN_ORDEN`).
   */
  ordenPendiente?: boolean;
  error?: string;
};

/** Lo que se dice al segundo toque de un doble toque (ver `peticionRepetida`). */
function mensajeDobleToque(nombre: string): string {
  return (
    `"${nombre}" se acaba de abrir con otra petición (¿doble toque?). No se ha hecho nada ` +
    "más: recarga la página para ver cómo ha quedado."
  );
}

/**
 * Abre la temporada nueva del Interclubs: desactiva las activas, crea la nueva ya activa
 * (con el id del calendario FACV y la fecha de inicio, migración 0055) y trae su orden de
 * fuerza de la FACV con `sincronizarOrdenFuerzaFACVCore` — el cruce tolerante de nombres
 * y el ELO del orden de fuerza van incluidos. Devuelve el resumen de esa sincronización.
 *
 * TODO O NADA: si no se puede crear la temporada o la sincronización falla (la FACV no
 * contesta, cambió su página...), se borra la temporada a medio crear y se
 * vuelven a activar las que lo estaban antes (puede que ninguna: el Interclubs va de enero
 * a marzo). Lo que no se deshace: las fichas que la sincronización llegara a crear antes
 * de fallar. Son personas del orden de fuerza de la FACV, así que no sobran; la siguiente
 * sincronización las reconoce y no las duplica. Si la propia vuelta atrás falla, se dice
 * (y va a Admin → Errores): no se puede prometer "todo sigue como estaba" sin haberlo
 * comprobado.
 *
 * SI LA FACV AÚN ENSEÑA EL ORDEN DE LA TEMPORADA PASADA (revisión final del Interclubs
 * 2027): la FACV publica el calendario el 4 de enero y los órdenes el 5, así que abrir la
 * temporada el 4 es lo normal. La sincronización lo detecta (`ordenDeOtraTemporada`) y no
 * importa nada; aquí, por si acaso, se vacía el orden de la temporada nueva, y la
 * temporada SE QUEDA ABIERTA Y ACTIVA con el orden vacío: el calendario ya se puede usar,
 * y el orden entra solo con la sincronización semanal (o con el botón) cuando la FACV lo
 * publique. Antes se dejaba el orden viejo con un aviso, y como la sincronización nunca
 * borra filas, se quedaba para siempre.
 *
 * DOBLE TOQUE: si otra petición acaba de crear una temporada con este mismo nombre (menos
 * de un minuto, `peticionRepetida`), esta se para sin desactivar nada.
 *
 * La confirmación escribiendo el nombre la pide la pantalla; aquí se exige ser admin y se
 * valida todo lo que llega, que a una acción se la puede llamar sin pasar por la pantalla.
 */
export async function abrirTemporada(
  nombre: string,
  calendarioIdFacv: number | null,
  inicio: string
): Promise<ResultadoAbrirTemporada> {
  const vacio = { creados: 0, actualizados: 0 };
  if (!(await esAdmin())) return { ...vacio, error: "Solo el admin puede hacer esto" };

  const validacion = validarTemporadaNueva(nombre, calendarioIdFacv, inicio);
  if ("error" in validacion) return { ...vacio, error: validacion.error };
  const datos = validacion.datos;

  const admin = createAdminClient();

  // Dos temporadas con el mismo nombre se confunden en el selector de las pantallas de
  // consulta: se para antes de tocar nada. Se compara aquí y no con `ilike`, que tomaría
  // un "%" o un "_" del nombre como comodín (y las temporadas son una al año).
  const { data: temporadas, error: nombresErr } = await admin
    .from("seasons").select("id, nombre, created_at");
  if (nombresErr) return { ...vacio, error: nombresErr.message };
  const lista = (temporadas ?? []) as TemporadaReciente[];
  if (peticionRepetida(lista, datos.nombre, new Date())) {
    return { ...vacio, error: mensajeDobleToque(datos.nombre) };
  }
  const repetida = lista.some(
    (t) => String(t.nombre).trim().toLowerCase() === datos.nombre.toLowerCase()
  );
  if (repetida) {
    return { ...vacio, error: `Ya hay una temporada que se llama "${datos.nombre}".` };
  }

  const { data: previamenteActivas, error: lecturaErr } = await admin
    .from("seasons").select("id").eq("activa", true);
  if (lecturaErr) return { ...vacio, error: lecturaErr.message };
  const idsPrevios = (previamenteActivas ?? []).map((s) => s.id as string);

  const dejarComoEstaba = (idNueva: string | null) =>
    deshacerAltaTemporada(admin, idNueva, idsPrevios, "Abrir temporada");

  /** El error que se enseña, con la vuelta atrás ya intentada y contada con verdad. */
  async function fallarYDeshacer(
    idNueva: string | null,
    motivo: string
  ): Promise<ResultadoAbrirTemporada> {
    const fallo = await dejarComoEstaba(idNueva);
    return {
      ...vacio,
      error: fallo
        ? `No se ha abierto la temporada: ${motivo}. ${fallo}`
        : `No se ha abierto la temporada: ${motivo}. Todo sigue como estaba.`,
    };
  }

  // Se desactivan SOLO las que estaban activas al leer, no "todas las activas": si otra
  // petición acaba de crear la suya entre medias, no se le quita.
  if (idsPrevios.length > 0) {
    const { error: desactivarErr } = await admin
      .from("seasons").update({ activa: false }).in("id", idsPrevios);
    if (desactivarErr) return fallarYDeshacer(null, desactivarErr.message);
  }

  const { data: nueva, error: crearErr } = await admin
    .from("seasons")
    .insert({
      nombre: datos.nombre,
      activa: true,
      calendario_id_facv: datos.calendarioIdFacv,
      inicio: datos.inicio,
    })
    .select("id")
    .single();
  if (crearErr || !nueva) {
    // ¿La ha creado otra petición a la vez (doble toque)? Entonces esa manda: no se
    // reactivan las de antes, que le quitarían el sitio de "la activa".
    if (crearErr?.code === "23505") {
      const { data: ahora } = await admin.from("seasons").select("id, nombre, created_at");
      if (peticionRepetida((ahora ?? []) as TemporadaReciente[], datos.nombre, new Date())) {
        return { ...vacio, error: mensajeDobleToque(datos.nombre) };
      }
    }
    return fallarYDeshacer(
      null,
      crearErr ? mensajeAltaTemporada(crearErr) : "la base no devolvió la temporada creada"
    );
  }

  const resultado = await sincronizarOrdenFuerzaFACVCore();
  if (resultado.error) return fallarYDeshacer(nueva.id as string, resultado.error);

  revalidatePath("/club/admin/orden-fuerza");
  revalidatePath("/club/admin/equipos");
  revalidatePath("/club/orden-fuerza");
  revalidatePath("/club/vincular");

  if (resultado.ordenDeOtraTemporada) {
    // La sincronización no ha metido nada; se vacía igualmente por si acaso: la regla es
    // que una temporada nueva nunca se queda con el orden de la anterior.
    const avisos = [AVISO_TEMPORADA_SIN_ORDEN];
    const { error: vaciarErr } = await admin
      .from("force_order").delete().eq("season_id", nueva.id);
    if (vaciarErr) {
      avisos.push(
        `No se pudo comprobar que el orden de la temporada nueva está vacío (${vaciarErr.message}). ` +
          "Míralo en ELO de los socios antes de convocar."
      );
    }
    return { ...vacio, avisos, ordenPendiente: true };
  }

  return {
    creados: resultado.creados,
    actualizados: resultado.actualizados,
    ...(resultado.avisos?.length ? { avisos: resultado.avisos } : {}),
  };
}

export async function importarOrdenFuerza(
  seasonNombre: string,
  texto: string
): Promise<{ ok?: string; error?: string }> {
  if (!(await esAdmin())) return { error: "Solo el admin puede importar" };

  // a. Parsear y validar todo antes de tocar la base de datos.
  const { filas, errores } = parseOrdenFuerza(texto);
  if (errores.length > 0)
    return { error: errores.map((e) => `L${e.linea}: ${e.motivo}`).join(" · ") };
  if (filas.length === 0) return { error: "No hay filas que importar" };

  const admin = createAdminClient();

  // b. Resolver/crear todos los jugadores ANTES de tocar seasons/force_order.
  // Si algo falla aquí, no se ha modificado ninguna temporada.
  //
  // El nombre se cruza con `buscarFicha` (conjunto de palabras + pasada tolerante), igual
  // que la sincronización con la FACV: en `players` conviven "Apellidos, Nombre" y
  // "Nombre Apellidos", y con nombre exacto una ficha hecha a mano se quedaba sin
  // reconocer y el respaldo creaba una SEGUNDA ficha de la misma persona.
  // Sin invitados de los torneos del club (0061), como en la sincronización con la FACV.
  const { data: todasLasFichas } = await admin
    .from("players").select("id, nombre, alias, fide_id, activo").eq("invitado", false);
  const indice = indicePorNombre(
    (todasLasFichas ?? []).map((p) => ({
      id: p.id as string,
      nombre: p.nombre as string,
      alias: (p.alias as string | null) ?? null,
    }))
  );
  const fidePorFicha = new Map(
    (todasLasFichas ?? []).map((p) => [p.id as string, (p.fide_id as string | null) ?? null])
  );
  const nombrePorFicha = new Map(
    (todasLasFichas ?? []).map((p) => [p.id as string, p.nombre as string])
  );
  // Cada cruce por nombre aproximado se avisa, para que el admin lo compruebe.
  const avisosCruce: string[] = [];
  const resueltos: {
    playerId: string;
    numero: number;
    bisIndex: number;
    eloOficial: number | null;
  }[] = [];
  for (const fila of filas) {
    let playerId: string | null = null;
    if (fila.fideId || fila.fedaId) {
      // El parser garantiza que fideId/fedaId son numéricos (/^\d+$/) antes de
      // llegar aquí, por lo que la interpolación en el filtro .or() es segura
      // frente a inyección de sintaxis PostgREST.
      const or = [
        fila.fideId ? `fide_id.eq.${fila.fideId}` : null,
        fila.fedaId ? `feda_id.eq.${fila.fedaId}` : null,
      ].filter(Boolean).join(",");
      const { data: existing } = await admin
        .from("players").select("id").or(or).maybeSingle();
      playerId = existing?.id ?? null;
    }
    // Sin id, o con un id que ninguna ficha tiene todavía (la hecha a mano antes de
    // federarse): por nombre. El índice descarta las claves ambiguas, así que esto
    // nunca elige entre dos fichas. Con FIDE en la línea: clave exacta, o aproximada si
    // UNA sola ficha sin FIDE casa (y se avisa), nunca una ficha con OTRO FIDE
    // (`buscarFichaDelOrden`) — justo debajo se le estampa.
    if (!playerId) {
      const cruce = buscarFichaDelOrden(fila.nombre, fila.fideId, indice, fidePorFicha);
      playerId = cruce?.id ?? null;
      if (cruce?.aproximada) {
        avisosCruce.push(
          avisoCruceAproximado(fila.nombre, nombrePorFicha.get(cruce.id) ?? cruce.id)
        );
      }
      // Reconocida por nombre y con un ID FIDE que la ficha no tenía: se le guarda, como
      // hace la sincronización, para que la próxima vez se cruce por id.
      if (playerId && fila.fideId) {
        await admin
          .from("players")
          .update({ fide_id: fila.fideId })
          .eq("id", playerId)
          .is("fide_id", null);
      }
    }
    if (!playerId) {
      const { data: created, error: createErr } = await admin
        .from("players")
        .insert({ nombre: fila.nombre, fide_id: fila.fideId, feda_id: fila.fedaId })
        .select("id").single();
      if (createErr) return { error: `${fila.nombre}: ${createErr.message}` };
      playerId = created.id;
    }
    resueltos.push({
      playerId: playerId as string,
      numero: fila.numero,
      bisIndex: fila.bisIndex,
      eloOficial: fila.eloOficial,
    });
  }

  // c. Desactivar la temporada activa, crear la nueva e insertar todo el
  // orden de fuerza en una sola llamada. Si el insert masivo falla, se
  // revierte manualmente el alta de la temporada y se restauran las
  // temporadas que estaban activas antes de empezar.
  const { data: previamenteActivas, error: previasErr } = await admin
    .from("seasons").select("id").eq("activa", true);
  if (previasErr) return { error: previasErr.message };
  const idsPrevios = (previamenteActivas ?? []).map((s) => s.id as string);

  const { error: deactivateErr } = await admin
    .from("seasons").update({ activa: false }).eq("activa", true);
  if (deactivateErr) return { error: deactivateErr.message };

  const { data: season, error: seasonErr } = await admin
    .from("seasons")
    .insert({ nombre: seasonNombre, activa: true })
    .select("id").single();
  if (seasonErr) {
    // Con los índices de la 0055 esto choca, por ejemplo, con un nombre repetido: hay
    // que volver a activar las de antes, o el club se queda sin temporada en curso.
    const fallo = await deshacerAltaTemporada(admin, null, idsPrevios, "Importación manual");
    return { error: [mensajeAltaTemporada(seasonErr), fallo].filter(Boolean).join(". ") };
  }

  const { error: orderErr } = await admin.from("force_order").insert(
    resueltos.map((r) => ({
      season_id: season.id,
      player_id: r.playerId,
      numero: r.numero,
      bis_index: r.bisIndex,
      elo_oficial: r.eloOficial,
    }))
  );
  if (orderErr) {
    const fallo = await deshacerAltaTemporada(
      admin,
      season.id as string,
      idsPrevios,
      "Importación manual"
    );
    return { error: [orderErr.message, fallo].filter(Boolean).join(". ") };
  }

  // Socios de baja que vuelven en este orden: no se reactivan solos, se dice. La
  // temporada es nueva, así que no hay "ya estaban" (ver `avisosBajasEnOrden`).
  const avisosBajas = avisosBajasEnOrden(
    resueltos.map((r) => r.playerId),
    new Map(
      (todasLasFichas ?? []).map((p) => [
        p.id as string,
        { nombre: p.nombre as string, activo: p.activo !== false },
      ])
    )
  );

  revalidatePath("/club/admin/orden-fuerza");
  return {
    ok:
      `Importados ${filas.length} jugadores en "${seasonNombre}"` +
      (avisosCruce.length > 0 ? `. Revisa: ${avisosCruce.join(" ")}` : "") +
      (avisosBajas.length > 0 ? `. ${avisosBajas.join(" ")}` : ""),
  };
}

/** Número opcional de un formulario: null si viene vacío, NaN si no es un número. */
function enteroOpcional(valor: FormDataEntryValue | null): number | null | undefined {
  const bruto = String(valor ?? "").trim();
  if (!bruto) return null;
  const n = Number(bruto);
  return Number.isInteger(n) && n >= 0 && n <= 3500 ? n : undefined;
}

/**
 * Crea UNA ficha a mano y la coloca en el orden de fuerza de la temporada activa.
 *
 * PARA QUÉ, y por qué es un respaldo y no el camino normal: quien entra al club se
 * autofedera, y en unas semanas la FACV lo publica en el orden de fuerza y la
 * sincronización semanal lo trae solo. Esto es para el hueco de esas semanas: sin ficha
 * no puede vincular su cuenta —la lista de `/vincular` sale del orden de fuerza— así que
 * no tendría acceso a la app hasta que saliera federado.
 *
 * LO IMPORTANTE ES QUE LUEGO SE FUNDA, no que se cree. Cuando la FACV lo publique,
 * `sincronizarOrdenFuerzaFACVCore` tiene que reconocer ESTA ficha y no crear una
 * segunda. Si se conoce el ID FIDE, ponlo: entonces el cruce es por id y no depende del
 * nombre. Si no, la FACV lo publica con su FIDE y el cruce es por nombre
 * (`buscarFichaDelOrden`): con las mismas palabras —da igual "Nombre Apellidos" o
 * "Apellidos, Nombre"— se funde sola; con un nombre aproximado (un nombre de pila de
 * más, una palabra que solo está en el `alias`) se funde solo si es la ÚNICA ficha que
 * casa, y la sincronización lo avisa para comprobarlo. Si dos fichas casarían, se crea
 * una nueva y habrá que fundirlas a mano.
 */
export async function crearFichaManual(formData: FormData): Promise<{
  ok?: string;
  error?: string;
}> {
  // JUNTA Y ADMIN desde el 2026-08-26: dar de alta a quien acaba de entrar al club es
  // trabajo de la junta, y dejarlo solo en manos del admin significaba que un socio
  // nuevo no podía vincular su cuenta hasta que él tuviera un rato. La pantalla de
  // /club/admin no la ve la junta, así que el formulario vive además en
  // /club/solicitudes, que es su sitio.
  if (!(await esJunta())) return { error: "No autorizado" };

  const nombre = String(formData.get("nombre") ?? "").trim().replace(/\s+/g, " ");
  if (nombre.length < 3) return { error: "Escribe el nombre completo del socio" };

  const eloFide = enteroOpcional(formData.get("elo_fide"));
  const eloFeda = enteroOpcional(formData.get("elo_feda"));
  const eloOtro = enteroOpcional(formData.get("elo_otro"));
  if (eloFide === undefined || eloFeda === undefined || eloOtro === undefined) {
    return { error: "Los ELO tienen que ser números enteros entre 0 y 3500" };
  }
  const fideId = String(formData.get("fide_id") ?? "").trim() || null;
  const fedaId = String(formData.get("feda_id") ?? "").trim() || null;
  // AL ORDEN DE FUERZA, SOLO SI TOCA (decisión del propietario, 2026-08-26). El orden de
  // fuerza es el documento que publica la FACV al empezar la temporada: quien entra al
  // club con el plazo abierto SÍ va dentro, con su número "bis", porque puede jugar el
  // Interclubs. Quien llega después NO — meterlo ahí sería reescribir un papel que ya
  // decidió los tableros de las convocatorias hechas. Su ficha existe igual y sale en
  // /club/socios, que es la lista de la gente.
  const alOrden = formData.get("al_orden") === "on";

  const admin = createAdminClient();

  // LA TEMPORADA SOLO HACE FALTA PARA METERLA EN EL ORDEN (Interclubs 2027, punto 13):
  // entre temporadas no hay ninguna activa, y la junta tiene que poder dar de alta a
  // quien entra en el club igualmente. Se mira ANTES de crear nada, para no dejar una
  // ficha creada y un error de "no hay temporada" a la vez.
  let season: { id: string; nombre: string } | null = null;
  if (alOrden) {
    const { data, error: seasonErr } = await admin
      .from("seasons").select("id, nombre").eq("activa", true).maybeSingle();
    if (seasonErr) return { error: `No se pudo leer la temporada activa: ${seasonErr.message}` };
    if (!data) {
      return {
        error:
          "No hay temporada de Interclubs abierta, así que no se puede meter en el orden de fuerza. " +
          'Desmarca "Meterlo también en el orden de fuerza" para crear solo la ficha.',
      };
    }
    season = { id: data.id as string, nombre: data.nombre as string };

    // NI EN UN ORDEN QUE LA FACV AÚN NO HA PUBLICADO (2026-12-11): con el de 2027 vacío,
    // un alta con esta casilla se quedó sola como "1bis" de relleno y rompió la lista de
    // /vincular para todos. Sin orden publicado no hay sitio que darle; la
    // sincronización lo colocará cuando salga. Se mira antes de crear nada.
    const { data: filasOrden, error: ordenErr } = await admin
      .from("force_order")
      .select("numero, bis_index, elo_oficial, players(de_prueba)")
      .eq("season_id", season.id);
    if (ordenErr) return { error: `No se pudo leer el orden de fuerza: ${ordenErr.message}` };
    const publicado = ordenPublicado(
      (filasOrden ?? []).map((f) => ({
        numero: f.numero as number,
        bisIndex: f.bis_index as number,
        eloOficial: (f.elo_oficial as number | null) ?? null,
        dePrueba: (f.players as unknown as { de_prueba?: boolean } | null)?.de_prueba === true,
      }))
    );
    if (!publicado) {
      return {
        error:
          `El orden de fuerza de ${season.nombre} aún no está publicado por la FACV, así que no hay sitio donde meterlo. ` +
          'Desmarca "Meterlo también en el orden de fuerza" y crea solo la ficha: la sincronización lo colocará cuando la FACV lo publique.',
      };
    }
  }

  // Si ya existe una ficha para esa persona no se crea otra: es justo el duplicado que
  // este módulo intenta evitar. Se compara por conjunto de palabras, no por cadena,
  // porque en la base conviven los dos formatos de nombre.
  const { data: todas } = await admin.from("players").select("id, nombre, activo, invitado");
  // Los socios, con la pasada tolerante de siempre. Los INVITADOS (0061), solo con el
  // nombre EXACTO (mismas palabras) y si es uno solo: con la tolerante, dar de alta a
  // "José García" se quedaría la ficha del invitado "José García López", que puede ser
  // otra persona, y le juntaría su historial.
  const socios = (todas ?? []).filter((p) => p.invitado !== true);
  const invitadosIguales = (todas ?? []).filter(
    (p) => p.invitado === true && claveNombre(p.nombre as string) === claveNombre(nombre)
  );
  const existente =
    buscarFicha(nombre, indicePorNombre(socios.map((p) => ({ id: p.id as string, nombre: p.nombre as string })))) ??
    (invitadosIguales.length === 1 ? (invitadosIguales[0].id as string) : null);
  if (existente) {
    // SI VUELVE ALGUIEN QUE SE DIO DE BAJA, SE RESCATA SU FICHA en vez de crear otra
    // (lo pidió el propietario el 2026-08-26: "que se pueda rescatar y actualizar sus
    // datos"). Es lo que hace que dar de baja no sea una vía muerta: quien vuelve
    // recupera sus partidas, su historial y su ELO en lugar de empezar de cero con una
    // ficha nueva que además dejaría dos personas donde hay una.
    const fila = (todas ?? []).find((p) => p.id === existente);
    // UN INVITADO QUE SE HACE SOCIO (0061): se aprovecha su ficha de invitado, que deja de
    // serlo, y sigue el alta normal (orden de fuerza incluido). Así conserva lo que jugó
    // en los torneos del club en vez de quedar partido en dos fichas.
    if (fila && fila.invitado === true) {
      const { error: errorSocio } = await admin
        .from("players")
        .update({
          invitado: false,
          activo: true,
          ...(eloFide !== null ? { elo_fide: eloFide } : {}),
          ...(eloFeda !== null ? { elo_feda: eloFeda } : {}),
          ...(eloOtro !== null ? { elo_otro: eloOtro } : {}),
          ...(fideId ? { fide_id: fideId } : {}),
          ...(fedaId ? { feda_id: fedaId } : {}),
        })
        .eq("id", existente);
      if (errorSocio) return { error: "No se pudo pasar la ficha de invitado a socio." };
      return colocarAltaManual(admin, existente, nombre, { eloFide, eloFeda, eloOtro }, alOrden, season, true);
    }
    if (fila && fila.activo === false) {
      const { error: errorAlta } = await admin
        .from("players")
        .update({
          activo: true,
          // Se aprovecha para actualizar lo que se haya escrito, pero SOLO lo que venga
          // relleno: un campo vacío en el formulario no es "bórralo".
          ...(eloFide !== null ? { elo_fide: eloFide } : {}),
          ...(eloFeda !== null ? { elo_feda: eloFeda } : {}),
          ...(eloOtro !== null ? { elo_otro: eloOtro } : {}),
          ...(fideId ? { fide_id: fideId } : {}),
          ...(fedaId ? { feda_id: fedaId } : {}),
        })
        .eq("id", existente);
      if (errorAlta) return { error: "No se pudo reactivar la ficha." };
      revalidatePath("/club/socios");
      revalidatePath(`/club/socios/${existente}`);
      revalidatePath("/club/orden-fuerza");
      revalidatePath("/club/vincular");
      return {
        ok: `${nombre} ya tenía ficha y estaba de baja: se ha reactivado con sus partidas y su historial.`,
      };
    }
    return { error: `Ya hay una ficha para ese nombre. Revísala en la lista antes de crear otra.` };
  }

  const { data: creada, error: errorFicha } = await admin
    .from("players")
    .insert({
      nombre,
      elo_fide: eloFide,
      elo_feda: eloFeda,
      elo_otro: eloOtro,
      fide_id: fideId,
      feda_id: fedaId,
    })
    .select("id")
    .single();
  if (errorFicha) return { error: errorFicha.message };

  return colocarAltaManual(admin, creada.id as string, nombre, { eloFide, eloFeda, eloOtro }, alOrden, season, false);
}

/**
 * La segunda mitad del alta a mano: con la ficha ya hecha (nueva, o la de un invitado que
 * se hace socio, `deInvitado`), la mete en el orden de fuerza si se ha pedido.
 */
async function colocarAltaManual(
  admin: ReturnType<typeof createAdminClient>,
  fichaId: string,
  nombre: string,
  elos: { eloFide: number | null; eloFeda: number | null; eloOtro: number | null },
  alOrden: boolean,
  season: { id: string; nombre: string } | null,
  deInvitado: boolean
) {
  const hecho = deInvitado
    ? `${nombre} era invitado de un torneo del club: su ficha pasa a ser de socio, con lo que ya había jugado.`
    : `Ficha creada: ${nombre}.`;
  if (!alOrden || !season) {
    revalidatePath("/club/socios");
    revalidatePath("/club/vincular");
    return {
      ok:
        `${hecho} Ya sale en los socios del club. Para darle acceso, en Vinculaciones → Cuentas sin ficha elige esta ficha para su cuenta. ` +
        `NO se ha metido en el orden de fuerza del Interclubs; cuando la FACV lo publique, la sincronización lo colocará.`,
    };
  }

  // Colocación en el orden: por ELO, y en la franja de bis reservada a las manuales
  // para no chocar nunca con una posición que la FACV vaya a ocupar.
  // Con `de_prueba`: las fichas del ensayo (901-910) no cuentan para elegir el número.
  const { data: orden } = await admin
    .from("force_order")
    .select("numero, bis_index, elo_oficial, players(de_prueba)")
    .eq("season_id", season.id);
  const { numero, bisIndex } = colocarFichaManual(
    (orden ?? []).map((f) => ({
      numero: f.numero as number,
      bisIndex: f.bis_index as number,
      eloOficial: f.elo_oficial as number | null,
      dePrueba: fichaEsDePrueba(f.players),
    })),
    elos
  );

  const { error: errorOrden } = await admin.from("force_order").insert({
    season_id: season.id,
    player_id: fichaId,
    numero,
    bis_index: bisIndex,
    elo_oficial: eloOficialDe(elos),
  });
  if (errorOrden) {
    // La ficha se queda creada aunque falle el orden: borrarla escondería el problema y
    // el admin puede volver a intentarlo. Se dice cuál de las dos cosas ha fallado.
    return {
      error: `Ficha creada, pero no se pudo colocar en el orden de fuerza: ${errorOrden.message}`,
    };
  }

  revalidatePath("/club/admin/orden-fuerza");
  revalidatePath("/club/orden-fuerza");
  revalidatePath("/club/socios");
  // La lista de `/club/vincular` sale del orden de fuerza: sin esto el socio nuevo no
  // se vería a sí mismo para vincularse, que es justo para lo que se crea la ficha.
  revalidatePath("/club/vincular");
  // Siempre es un "bis" de la franja manual; con el orden vacío, del número 1, y se dice
  // que es provisional: la sincronización la colocará cuando la FACV publique el orden.
  const vacio = !(orden ?? []).some((f) => !fichaEsDePrueba(f.players));
  const posicion = vacio
    ? "1bis (provisional: el orden de fuerza de esta temporada aún no está publicado)"
    : `${numero}bis`;
  return {
    ok:
      `${hecho} Colocada como nº ${posicion} por ELO ${eloOficialDe(elos)}. ` +
      `Ya puede vincular su cuenta. Cuando la FACV lo publique, la sincronización la funde con la oficial.`,
  };
}

/**
 * Actualiza el ELO REAL de los socios: el FIDE de clásicas al día, descargado
 * del ranking de la FACV filtrado por el club (facv-elo-actual.ts).
 *
 * SUSTITUYE al antiguo "Actualizar FIDE" que rascaba ratings.fide.com perfil a
 * perfil y solo funcionaba en local: esta fuente es facv.org y funciona también
 * en Vercel — la sync del fin de semana lo hace sola, este botón es para no esperar.
 */
export async function actualizarEloActual(): Promise<{
  actualizados: number;
  sinCruzar: string[];
  error?: string;
}> {
  if (!(await esAdmin())) {
    return { actualizados: 0, sinCruzar: [], error: "Solo el admin puede hacer esto" };
  }
  return actualizarEloActualCore();
}

/**
 * Pone o quita el mote del club de un socio (migración 0041).
 *
 * DE AQUÍ SALE EL NOMBRE QUE VE TODO EL CLUB: `nombreVisible()` enseña el mote en
 * lugar del nombre en todas las pantallas de socios. Lo que NO se toca nunca es
 * `players.nombre`, que es el nombre oficial de la FACV y la clave con la que se
 * cruzan las 248 filas de acta — escribir el mote ahí dejaría a ese socio sin cruzar
 * en la siguiente sincronización y sin decir nada.
 *
 * Junta y admin, que es quien conoce a los 46 y puede rellenarlos de una sentada. Con
 * 43 socios sin cuenta todavía, dejarlo en manos de cada uno significaría no verlos
 * durante meses.
 */
/**
 * El ELO ESTIMADO de un socio (`players.elo_otro`), a mano.
 *
 * DE LOS TRES ELOS ES EL ÚNICO QUE SE PUEDE TOCAR A MANO, y conviene tener claro por
 * qué (regla de los tres ELOs en CLAUDE.md):
 *
 * - `elo_fide` lo trae la sync del fin de semana desde el ranking de la FACV, así
 *   que escribirlo aquí duraría hasta el viernes y se perdería SIN AVISAR. Si está mal,
 *   está mal en la FACV.
 * - `force_order.elo_oficial` es el documento estático del orden de fuerza, que también
 *   se sincroniza, y encima solo vale para el Interclubs.
 * - `elo_otro` no lo escribe nadie más, y es el respaldo del artículo 52.1 del RGC: lo
 *   usa `fuerza()` cuando un socio no tiene FIDE ni FEDA, que es justo el caso del que
 *   acaba de entrar al club y todavía no sale federado.
 *
 * O SEA QUE ESTO ES PARA QUIEN NO TIENE ELO OFICIAL. Con ELO de la FACV, el número que
 * manda sigue siendo aquel, y este se guarda pero no se enseña.
 *
 * Junta y admin, como el mote: es la gente que conoce a los 46.
 */
export async function ponerEloEstimado(
  playerId: string,
  valor: string
): Promise<{ error?: string }> {
  if (!(await esJunta())) return { error: "No autorizado" };

  // Vacío = quitarlo. Mismo criterio y mismos topes que al crear una ficha a mano
  // (`enteroOpcional`), para que el número válido sea el mismo por las dos puertas.
  const elo = enteroOpcional(valor);
  if (elo === undefined) return { error: "Un ELO entre 0 y 3500." };

  const { error } = await createAdminClient()
    .from("players")
    .update({ elo_otro: elo })
    .eq("id", playerId);
  if (error) return { error: "No se pudo guardar el ELO." };

  // Las dos pantallas donde se ve, y las convocatorias, que lo usan para la fuerza.
  revalidatePath("/club/admin/orden-fuerza");
  revalidatePath(`/club/socios/${playerId}`);
  revalidatePath("/club/orden-fuerza");
  return {};
}

/**
 * Da de baja a un socio, o lo reactiva.
 *
 * NO SE BORRA LA FICHA, Y ESTO ES LA DECISIÓN DEL ASUNTO. `games.player_id` está con
 * `on delete cascade` (migración 0014), así que borrar a alguien se llevaría por delante
 * TODAS sus partidas del repositorio, y con ellas los ELOs del club que se recalculan de
 * esas partidas; también sus filas de actas y clasificaciones. Alguien que se va del
 * club es historia del club, no una equivocación que haya que hacer desaparecer.
 *
 * QUÉ HACE UNA BAJA, que es lo que hay que saber para explicarlo: la ficha deja de
 * ofrecerse donde se juega o se organiza —lista de retos, inscripción a torneos internos,
 * selector de rival de una partida, plantillas de equipo, panel de uso y registro de
 * cuentas nuevas— y sus partidas y resultados se quedan donde están.
 *
 * DÓNDE SIGUE APARECIENDO, y a propósito: en `/club/orden-fuerza`. Esa lista es el
 * documento que publica la FACV, y no se puede reescribir hasta que ellos publiquen otro;
 * lo que se hace es marcarlo como "baja" para que nadie lo confunda con un socio activo.
 *
 * Junta y admin, como el resto de la gestión de socios.
 */
export async function cambiarActivoSocio(
  playerId: string,
  activo: boolean
): Promise<{ error?: string }> {
  // `sesionVerificada` y no `esJunta()` porque hace falta el `userId`: se guarda QUIÉN
  // da de baja (0065). La comprobación de junta es la misma que la de `esJunta()`.
  const sesion = await sesionVerificada();
  if (!sesion?.esJunta) return { error: "No autorizado" };

  // Baja: se anota cuándo y quién. Reactivar lo borra: la ficha vuelve a estar como
  // si nunca se hubiera ido.
  // Al dar de baja se exige `activo = true`: repetir la baja sobre alguien que ya lo está
  // no debe pisar el autor y la fecha originales. Si no cambia ninguna fila es que ya
  // estaba de baja (o no existe), y no es un error.
  let consulta = createAdminClient()
    .from("players")
    .update(
      activo
        ? { activo: true, baja_en: null, baja_por: null }
        : { activo: false, baja_en: new Date().toISOString(), baja_por: sesion.userId }
    )
    .eq("id", playerId);
  if (!activo) consulta = consulta.eq("activo", true);
  const { data: cambiadas, error } = await consulta.select("id");
  if (error) return { error: "No se pudo cambiar el estado del socio." };
  if (!activo && (cambiadas ?? []).length === 0) return {};

  // La baja se nota en media app, así que se rehacen las pantallas que ofrecen fichas.
  revalidatePath(`/club/socios/${playerId}`);
  revalidatePath("/club/orden-fuerza");
  revalidatePath("/club/admin/orden-fuerza");
  revalidatePath("/club/jugar");
  revalidatePath("/club/equipos");
  revalidatePath("/club");
  return {};
}

export async function ponerApodo(
  playerId: string,
  apodo: string
): Promise<{ error?: string }> {
  if (!(await esJunta())) return { error: "No autorizado" };

  // EL FORMATO LO DECIDE UN SOLO SITIO, `validarMote`, porque desde el 2026-08-13 hay
  // dos puertas: esta y la solicitud del socio desde su perfil. Validar por separado
  // acabaría con el socio pidiendo un mote que al aprobarse da error.
  const revisado = validarMote(apodo);
  if (!revisado.ok) return { error: revisado.error };
  // Vacío = quitar el mote. Es null y no "", que la base rechaza la cadena vacía a
  // propósito (si no, la app enseñaría un hueco donde va un nombre).
  const valor = revisado.valor || null;

  const admin = createAdminClient();

  // DOS SOCIOS NO PUEDEN TENER EL MISMO MOTE (pedido del propietario el 2026-08-13,
  // poniéndolos): un mote existe para reconocer a alguien de un vistazo, y dos "Ximo"
  // en la lista de retos son peores que el nombre oficial, que al menos era distinto.
  //
  // Se comprueba aquí ADEMÁS del índice único de la 0042 para poder decir DE QUIÉN es
  // el mote. El índice contestaría con un error de Postgres ilegible, y su trabajo es
  // otro: que la regla siga siendo verdad si algún día se escribe desde otro sitio.
  if (valor) {
    const ocupado = await quienTieneElMote(admin, valor, playerId);
    if (ocupado) return { error: textoOcupado(ocupado) };
  }

  const { error } = await admin.from("players").update({ apodo: valor }).eq("id", playerId);
  if (error) {
    // Red de seguridad del índice: si dos personas guardan el mismo mote a la vez, la
    // comprobación de arriba puede pasar en las dos y la base rechaza la segunda.
    if (error.code === "23505") return { error: "Ese mote ya lo tiene otro socio." };
    return { error: error.message };
  }

  // El mote sale en media app, así que se rehacen las pantallas que lo enseñan de
  // listas enteras. Las demás lo cogerán en su siguiente pintado.
  revalidatePath("/club/admin/orden-fuerza");
  revalidatePath("/club/orden-fuerza");
  revalidatePath(`/club/socios/${playerId}`);
  revalidatePath("/club/jugar");
  revalidatePath("/club/partidas");
  revalidatePath("/club");
  return {};
}

type ClienteAdmin = ReturnType<typeof createAdminClient>;

/**
 * ¿Tiene ya alguien este mote, puesto o pedido?
 *
 * Se traen las 46 filas y se decide con `moteOcupado()` (puro, con tests) en vez de
 * montar el filtro en la consulta: la regla cruza DOS columnas —`apodo` y
 * `apodo_solicitado`— y expresarla en PostgREST daría un `or()` ilegible para ahorrar
 * una lectura de 46 filas de tres columnas, que a escala de club no se nota.
 */
async function quienTieneElMote(
  admin: ClienteAdmin,
  mote: string,
  exceptoFicha: string
): Promise<{ nombre: string; pedido: boolean } | null> {
  const { data } = await admin
    .from("players")
    .select("id, nombre, apodo, apodo_solicitado")
    .neq("id", exceptoFicha);
  return moteOcupado(
    mote,
    (
      (data ?? []) as {
        nombre: string;
        apodo: string | null;
        apodo_solicitado: string | null;
      }[]
    ).map((p) => ({
      nombre: p.nombre,
      apodo: p.apodo,
      apodoSolicitado: p.apodo_solicitado,
    }))
  );
}

/**
 * Aprueba o rechaza el mote que ha pedido un socio (migración 0043).
 *
 * SE VUELVE A COMPROBAR QUE ESTÉ LIBRE al aprobar, aunque ya se comprobara al pedirlo:
 * entre una cosa y otra pueden pasar días, y en ese hueco la junta puede haberle puesto
 * ese mismo mote a otro a mano. Aprobar a ciegas dejaría el error para el índice de la
 * 0042, que contesta en jerga de Postgres.
 *
 * SE AVISA AL SOCIO EN LOS DOS CASOS. Un rechazo sin explicación es peor que no poder
 * pedirlo: la solicitud desaparecería de su perfil sin que nadie le diga nada.
 */
export async function resolverMote(
  playerId: string,
  aprobar: boolean
): Promise<{ error?: string }> {
  if (!(await esJunta())) return { error: "No autorizado" };

  const admin = createAdminClient();
  const { data: ficha } = await admin
    .from("players")
    .select("id, nombre, apodo, apodo_solicitado")
    .eq("id", playerId)
    .maybeSingle();
  if (!ficha) return { error: "Esa ficha no existe." };

  const pedido = (ficha.apodo_solicitado as string | null)?.trim();
  if (!pedido) return { error: "Ese socio no tiene ningún mote pendiente." };

  if (aprobar) {
    const ocupado = await quienTieneElMote(admin, pedido, playerId);
    if (ocupado) {
      return {
        error: `${textoOcupado(ocupado)} Rechaza este y que pida otro.`,
      };
    }
  }

  const { error } = await admin
    .from("players")
    .update({
      apodo: aprobar ? pedido : (ficha.apodo as string | null),
      apodo_solicitado: null,
    })
    .eq("id", playerId);
  if (error) {
    if (error.code === "23505") return { error: "Ese mote ya lo tiene otro socio." };
    return { error: error.message };
  }

  // Al socio, por su cuenta. Si no se ha registrado todavía no hay a quién avisar, y no
  // es un fallo: alguien le habrá puesto el mote por él.
  const { data: cuenta } = await admin
    .from("profiles")
    .select("id")
    .eq("player_id", playerId)
    .maybeSingle();
  if (cuenta) {
    await avisar([cuenta.id as string], {
      tipo: "mote_resuelto",
      titulo: aprobar ? `Ya eres ${pedido}` : "Tu mote no se ha aprobado",
      cuerpo: aprobar
        ? `La junta ha aprobado tu mote. En el club te verán como ${pedido}.`
        : `El mote "${pedido}" no se ha aprobado. Puedes pedir otro desde tu perfil.`,
      url: "/club/perfil",
    });
  }

  revalidatePath("/club/admin/orden-fuerza");
  revalidatePath("/club/orden-fuerza");
  revalidatePath(`/club/socios/${playerId}`);
  revalidatePath("/club/perfil");
  revalidatePath("/club/jugar");
  revalidatePath("/club");
  return {};
}

/**
 * El ID FIDE de un socio, a mano (2026-12-06). Hasta ahora solo se ponía al crear la
 * ficha: un socio que se federa después, o un ID mal escrito, no tenía arreglo desde la
 * app. Con él puesto, la actualización semanal del ELO FIDE le trae su ELO.
 *
 * El ELO FIDE que ya tenga NO se toca aquí: lo pone al día la próxima actualización. Si
 * la FACV lo publica con otro ID, manda el de la FACV (la sincronización lo reescribe).
 *
 * `fide_id` es único en `players`: se dice de quién es antes de que la base lo rechace.
 * Junta y admin, como el mote y el ELO estimado.
 */
export async function ponerFideId(
  playerId: string,
  valor: string
): Promise<{ error?: string }> {
  if (!(await esJunta())) return { error: "No autorizado" };

  const fideId = normalizarFideId(valor);
  if (fideId === undefined) return { error: "El ID FIDE son solo números (de 4 a 10 cifras)." };

  const admin = createAdminClient();
  if (fideId) {
    const { data: deOtro } = await admin
      .from("players")
      .select("id, nombre")
      .eq("fide_id", fideId)
      .neq("id", playerId)
      .limit(1);
    if (deOtro && deOtro.length > 0) {
      return { error: `Ese ID FIDE ya es de otra ficha: ${deOtro[0].nombre}.` };
    }
  }

  const { error } = await admin.from("players").update({ fide_id: fideId }).eq("id", playerId);
  if (error) return { error: "No se pudo guardar el ID FIDE." };

  revalidatePath(`/club/socios/${playerId}`);
  revalidatePath("/club/perfil");
  return {};
}
