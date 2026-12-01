import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { avisar } from "@/lib/avisos/enviar";
import { destinatariosJunta } from "@/lib/avisos/junta";
import { queHacerConExistente, type EstadoNoticia } from "./estados";
import { redactar, type PeticionRedaccion } from "./redactar";
import { registrarError } from "@/lib/errores/registrar";

/**
 * Guarda el borrador automático de una noticia (crónica de una jornada o
 * resultado de un torneo del club). Escribe con clave de servicio: `noticias`
 * no deja insertar a los socios.
 *
 * Orden: primero se decide con lo que ya hay y, si no toca hacer nada, se
 * vuelve SIN llamar a la IA (cada pasada del cron pasaría por aquí otra vez).
 * `clave_origen` es única: si dos pasadas crean a la vez, la segunda choca
 * (23505) y se queda en "nada".
 */
export async function crearBorradorAutomatico(
  p: PeticionRedaccion & { clave: string }
): Promise<"creada" | "rehecha" | "nada"> {
  const admin = createAdminClient();

  const { data: existente } = await admin
    .from("noticias")
    .select("id, estado, publicada_en")
    .eq("clave_origen", p.clave)
    .maybeSingle();

  // Una noticia que ya se publicó alguna vez y se retiró a borrador la está
  // editando la junta: no se pisa con una redacción nueva.
  if (existente?.publicada_en) return "nada";

  const accion = queHacerConExistente(
    existente ? { estado: existente.estado as EstadoNoticia } : null,
    p.tipo
  );
  if (accion === "nada") return "nada";

  const { redaccion, redactadoPor, motivo } = await redactar(p);
  // A Admin → Errores, con el aviso de siempre la primera vez: la plantilla es un plan B
  // que funciona, pero si la IA falla siempre conviene enterarse (cuota, modelo retirado,
  // clave). Agrupa por mensaje, así que el mismo motivo no se repite.
  if (motivo) {
    await registrarError({
      origen: "servidor",
      mensaje: `Noticias: la IA no redactó (${motivo}); se usó la plantilla`,
      ruta: "/club/noticias",
    });
  }

  if (accion === "rehacer" && existente) {
    // La redacción tarda (hasta ~40 s): mientras tanto la junta pudo publicar
    // o retirar la noticia. El update solo vale si SIGUE siendo un borrador
    // sin publicar; si no toca ninguna fila, no se pisa nada.
    const { data: tocadas, error } = await admin
      .from("noticias")
      .update({
        titulo: redaccion.titulo,
        entradilla: redaccion.entradilla,
        cuerpo: redaccion.cuerpo,
        redactado_por: redactadoPor,
        updated_at: new Date().toISOString(),
      })
      .eq("id", existente.id)
      .eq("estado", "borrador")
      .is("publicada_en", null)
      .select("id");
    if (error) throw new Error(`No se pudo rehacer la noticia: ${error.message}`);
    if (!tocadas || tocadas.length === 0) return "nada";
    const { error: errorOrigen } = await admin
      .from("noticias_origen")
      .upsert({ noticia_id: existente.id, datos: p.datos });
    if (errorOrigen) throw new Error(`No se pudieron guardar los datos de origen: ${errorOrigen.message}`);
    return "rehecha";
  }

  const { data: creada, error } = await admin
    .from("noticias")
    .insert({
      estado: "borrador",
      origen: p.tipo,
      clave_origen: p.clave,
      titulo: redaccion.titulo,
      entradilla: redaccion.entradilla,
      cuerpo: redaccion.cuerpo,
      redactado_por: redactadoPor,
    })
    .select("id")
    .single();
  if (error) {
    // Otra pasada se nos adelantó con la misma clave: ya está hecha.
    if (error.code === "23505") return "nada";
    throw new Error(`No se pudo guardar la noticia: ${error.message}`);
  }

  const { error: errorOrigen } = await admin
    .from("noticias_origen")
    .upsert({ noticia_id: creada.id, datos: p.datos });
  if (errorOrigen) {
    // Sin sus datos el borrador queda huérfano y, en interclubs, la siguiente
    // pasada diría "nada": se borra para que el cron lo cree limpio.
    await admin.from("noticias").delete().eq("id", creada.id);
    throw new Error(`No se pudieron guardar los datos de origen: ${errorOrigen.message}`);
  }
  await avisarNoticiaPendiente(creada.id, redaccion.titulo);
  return "creada";
}

/** Avisa a la junta de que hay una noticia esperando revisión. Nunca lanza. */
export async function avisarNoticiaPendiente(
  _noticiaId: string,
  titulo: string,
  excluir?: string
): Promise<void> {
  try {
    const ids = await destinatariosJunta(excluir);
    if (ids.length === 0) return;
    await avisar(ids, {
      tipo: "noticia_pendiente",
      titulo: "Noticia nueva para revisar",
      cuerpo: titulo,
      url: "/club/noticias",
    });
  } catch (e) {
    // Es un aviso, no parte del flujo: la noticia ya está guardada.
    console.error("[noticias] aviso pendiente", e);
  }
}
