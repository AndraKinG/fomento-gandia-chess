"use server";

import { revalidatePath } from "next/cache";
import { sesionVerificada } from "@/lib/auth/sesion";
import { createAdminClient } from "@/lib/supabase/admin";
import { avisar } from "@/lib/avisos/enviar";
import { avisarNoticiaPendiente } from "@/lib/noticias/guardar";
import {
  siguienteEstado,
  puedeProponer,
  type AccionNoticia,
  type EstadoNoticia,
} from "@/lib/noticias/estados";
import {
  generarSlug,
  inicioDelDiaMadrid,
  validarRedaccion,
  type Redaccion,
} from "@/lib/noticias/texto";
import { esImagenReal } from "@/lib/noticias/imagen";

type Resultado = { error?: string };

/** Mismo tope que el bucket `noticias` (migración 0053) y que `subirFoto`. */
const FOTO_MAX_BYTES = 1_048_576;
const TIPOS_FOTO = new Set(["image/jpeg", "image/png", "image/webp"]);

/** Una publicada también se edita (el slug no cambia): borrador y publicada. */
const EDITABLES = ["borrador", "publicada"];

const TOPE_DIARIO = "Ya has propuesto una noticia hoy. Prueba mañana.";

const ERROR_TEXTO =
  "Revisa el texto: título, entradilla y cuerpo son obligatorios y tienen un máximo de 90, 220 y 4000 caracteres.";

/** Lo que cambia en pantalla al tocar una noticia: la nuestra, la portada y la web pública. */
function revalidarNoticias(slug?: string | null) {
  revalidatePath("/club/noticias");
  revalidatePath("/");
  revalidatePath("/noticias");
  // El sitemap se regenera solo cada hora: sin esto, una noticia retirada seguía en él y
  // Google se encontraba un 404 (auditoría del 2026-12-01).
  revalidatePath("/sitemap.xml");
  if (slug) revalidatePath(`/noticias/${slug}`);
}

/**
 * Tipo, tamaño y CONTENIDO de la foto: el encogido del navegador se lo salta cualquiera,
 * y el `type` también lo escribe quien llama — por eso se miran los primeros bytes.
 */
async function revisarFoto(foto: FormDataEntryValue | null): Promise<File | { error: string }> {
  if (!(foto instanceof File) || foto.size === 0) return { error: "No ha llegado ninguna foto." };
  if (!TIPOS_FOTO.has(foto.type)) return { error: "Tiene que ser una imagen (JPG, PNG o WebP)." };
  if (foto.size > FOTO_MAX_BYTES) {
    return { error: "La foto pesa demasiado incluso encogida. Prueba con otra." };
  }
  const cabecera = new Uint8Array(await foto.slice(0, 12).arrayBuffer());
  if (!esImagenReal(cabecera)) return { error: "Tiene que ser una imagen (JPG, PNG o WebP)." };
  return foto;
}

/** Sube la foto al bucket con nombre nuevo y devuelve la ruta (o null si falla). */
async function subirAlBucket(foto: File): Promise<string | null> {
  const ruta = `${crypto.randomUUID()}.jpg`;
  const { error } = await createAdminClient()
    .storage.from("noticias")
    // Caché corta (5 min): si luego se borra la foto, no se queda días en las cachés.
    .upload(ruta, foto, { contentType: foto.type, cacheControl: "300" });
  return error ? null : ruta;
}

async function borrarDelBucket(ruta: string | null | undefined) {
  if (!ruta) return;
  await createAdminClient().storage.from("noticias").remove([ruta]);
}

/** Un socio con ficha propone una noticia; la junta la revisa. Tope: una al día. */
export async function proponerNoticia(datos: FormData): Promise<Resultado> {
  const sesion = await sesionVerificada();
  if (!sesion?.playerId) return { error: "Necesitas tener ficha del club." };

  const admin = createAdminClient();
  const [{ data: ficha, error: errorFicha }, { count, error: errorCuenta }] = await Promise.all([
    admin.from("players").select("activo").eq("id", sesion.playerId).maybeSingle(),
    admin
      .from("noticias")
      .select("id", { count: "exact", head: true })
      .eq("propuesta_por", sesion.userId)
      .gte("created_at", inicioDelDiaMadrid(new Date()).toISOString()),
  ]);
  if (errorFicha) return { error: "No se pudo comprobar tu ficha." };
  // Un socio dado de baja conserva su cuenta y su ficha, pero ya no propone.
  if (ficha?.activo !== true) return { error: "Solo los socios en activo pueden proponer noticias." };
  if (errorCuenta) return { error: "No se pudo comprobar tus propuestas de hoy." };
  // Esta cuenta da el mensaje pronto en el caso normal; el tope DE VERDAD es el índice
  // `noticias_una_propuesta_al_dia` (migración 0054), que para dos envíos a la vez.
  if (!puedeProponer(count ?? 0)) return { error: TOPE_DIARIO };

  const texto = validarRedaccion({
    titulo: datos.get("titulo"),
    entradilla: datos.get("entradilla"),
    cuerpo: datos.get("cuerpo"),
  });
  if (!texto) return { error: ERROR_TEXTO };

  // La foto se revisa ANTES de guardar nada: si no vale, no se crea media propuesta.
  const entrada = datos.get("foto");
  let foto: File | null = null;
  if (entrada instanceof File && entrada.size > 0) {
    const revisada = await revisarFoto(entrada);
    if ("error" in revisada) return { error: revisada.error };
    foto = revisada;
  }

  const { data: creada, error } = await admin
    .from("noticias")
    .insert({
      estado: "borrador",
      origen: "propuesta",
      redactado_por: "persona",
      propuesta_por: sesion.userId,
      ...texto,
    })
    .select("id")
    .single();
  // 23505 = choque con el índice único: otro envío del mismo socio entró antes. El insert
  // va ANTES de subir la foto y de avisar, así que aquí no queda nada colgado.
  if (error?.code === "23505") return { error: TOPE_DIARIO };
  if (error || !creada) return { error: "No se pudo guardar la propuesta." };

  let fotoFallida = false;
  if (foto) {
    const ruta = await subirAlBucket(foto);
    if (!ruta) {
      fotoFallida = true;
    } else {
      const { error: errorFoto } = await admin
        .from("noticias")
        .update({ imagen_ruta: ruta, updated_at: new Date().toISOString() })
        .eq("id", creada.id);
      if (errorFoto) {
        await borrarDelBucket(ruta);
        fotoFallida = true;
      }
    }
  }

  // Una ficha de pruebas no avisa a la junta real: la fila se crea igual y se ve en su pantalla.
  if (!sesion.fichaDePrueba) {
    await avisarNoticiaPendiente(creada.id, texto.titulo, sesion.userId);
  }
  revalidatePath("/club/noticias");
  if (fotoFallida) {
    return { error: "Tu propuesta se ha enviado, pero la foto no se pudo subir." };
  }
  return {};
}

/** Lee la noticia y comprueba junta; devuelve el cliente admin para seguir. */
async function paraJunta(id: string) {
  const sesion = await sesionVerificada();
  if (!sesion?.esJunta) return { error: "Solo la junta puede hacer esto." } as const;
  const admin = createAdminClient();
  const { data: noticia } = await admin
    .from("noticias")
    .select("id, slug, estado, titulo, imagen_ruta, publicada_en, propuesta_por")
    .eq("id", id)
    .maybeSingle();
  if (!noticia) return { error: "No se encuentra esa noticia." } as const;
  return { sesion, admin, noticia } as const;
}

export async function guardarNoticia(id: string, campos: Redaccion): Promise<Resultado> {
  const ctx = await paraJunta(id);
  if ("error" in ctx) return { error: ctx.error };
  if (!EDITABLES.includes(ctx.noticia.estado)) {
    return { error: "Esta noticia ya no se puede editar." };
  }
  const texto = validarRedaccion(campos);
  if (!texto) return { error: ERROR_TEXTO };

  const { data: filas, error } = await ctx.admin
    .from("noticias")
    .update({ ...texto, updated_at: new Date().toISOString() })
    .eq("id", id)
    .in("estado", EDITABLES)
    .select("id");
  if (error) return { error: "No se pudo guardar." };
  if (!filas || filas.length === 0) return { error: "Esta noticia ya no se puede editar." };
  revalidarNoticias(ctx.noticia.slug);
  return {};
}

export async function subirImagenNoticia(id: string, datos: FormData): Promise<Resultado> {
  const ctx = await paraJunta(id);
  if ("error" in ctx) return { error: ctx.error };
  if (!EDITABLES.includes(ctx.noticia.estado)) {
    return { error: "Esta noticia ya no se puede editar." };
  }
  const foto = await revisarFoto(datos.get("foto"));
  if ("error" in foto) return { error: foto.error };

  const ruta = await subirAlBucket(foto);
  if (!ruta) return { error: "No se pudo subir la foto." };
  const { data: filas, error } = await ctx.admin
    .from("noticias")
    .update({ imagen_ruta: ruta, updated_at: new Date().toISOString() })
    .eq("id", id)
    .in("estado", EDITABLES)
    .select("id");
  if (error || !filas || filas.length === 0) {
    await borrarDelBucket(ruta);
    return { error: "No se pudo apuntar la foto en la noticia." };
  }
  await borrarDelBucket(ctx.noticia.imagen_ruta);
  revalidarNoticias(ctx.noticia.slug);
  return {};
}

export async function quitarImagenNoticia(id: string): Promise<Resultado> {
  const ctx = await paraJunta(id);
  if ("error" in ctx) return { error: ctx.error };
  if (!EDITABLES.includes(ctx.noticia.estado)) {
    return { error: "Esta noticia ya no se puede editar." };
  }
  const { data: filas, error } = await ctx.admin
    .from("noticias")
    .update({ imagen_ruta: null, updated_at: new Date().toISOString() })
    .eq("id", id)
    .in("estado", EDITABLES)
    .select("id");
  if (error || !filas || filas.length === 0) return { error: "No se pudo quitar la foto." };
  await borrarDelBucket(ctx.noticia.imagen_ruta);
  revalidarNoticias(ctx.noticia.slug);
  return {};
}

/**
 * Publicar, descartar y retirar: misma tubería. `.eq("estado", actual)` en el
 * update hace de cerrojo: si dos de la junta pulsan a la vez, solo uno cambia
 * la fila y el otro recibe "ya no está pendiente" en vez de avisar dos veces.
 */
async function cambiarEstado(id: string, accion: AccionNoticia): Promise<Resultado> {
  const ctx = await paraJunta(id);
  if ("error" in ctx) return { error: ctx.error };
  const { sesion, admin, noticia } = ctx;

  const nuevo = siguienteEstado(noticia.estado as EstadoNoticia, accion);
  if (!nuevo) {
    return {
      error:
        accion === "retirar"
          ? "Esta noticia ya no está publicada."
          : "Esta noticia ya no está pendiente.",
    };
  }

  const ahora = new Date().toISOString();
  const cambios: Record<string, string | null> = { estado: nuevo, updated_at: ahora };
  // Al descartar, la foto se borra: la de un menor no se queda alojada.
  if (accion === "descartar") cambios.imagen_ruta = null;
  let slug: string | null = noticia.slug;
  if (accion !== "retirar") cambios.revisada_por = sesion.userId;
  if (accion === "publicar") {
    // El slug se fija UNA vez: cambiarlo rompería los enlaces ya compartidos.
    if (!slug) {
      slug = generarSlug(noticia.titulo, noticia.id);
      cambios.slug = slug;
    }
    // La fecha de la primera publicación se conserva si se retira y se vuelve a publicar.
    if (!noticia.publicada_en) cambios.publicada_en = ahora;
  }

  const { data: filas, error } = await admin
    .from("noticias")
    .update(cambios)
    .eq("id", id)
    .eq("estado", noticia.estado)
    .select("id");
  if (error) return { error: "No se pudo guardar el cambio." };
  if (!filas || filas.length === 0) {
    return {
      error:
        accion === "retirar"
          ? "Esta noticia ya no está publicada."
          : "Esta noticia ya no está pendiente.",
    };
  }

  if (accion === "descartar") await borrarDelBucket(noticia.imagen_ruta);

  // Sin aviso a quien lo hace él mismo, ni al republicar algo que ya se avisó,
  // ni "no se ha publicado" de algo que se publicó antes.
  const yaAvisada = Boolean(noticia.publicada_en);
  if (
    noticia.propuesta_por &&
    noticia.propuesta_por !== sesion.userId &&
    accion !== "retirar" &&
    !yaAvisada
  ) {
    await avisar(
      [noticia.propuesta_por],
      accion === "publicar"
        ? {
            tipo: "noticia_resuelta",
            titulo: "Tu noticia se ha publicado",
            cuerpo: noticia.titulo,
            url: `/noticias/${slug}`,
          }
        : {
            tipo: "noticia_resuelta",
            titulo: "Tu propuesta no se ha publicado",
            cuerpo: noticia.titulo,
            url: "/club/noticias",
          }
    );
  }

  revalidarNoticias(slug);
  return {};
}

export async function publicarNoticia(id: string): Promise<Resultado> {
  return cambiarEstado(id, "publicar");
}

export async function descartarNoticia(id: string): Promise<Resultado> {
  return cambiarEstado(id, "descartar");
}

/**
 * Retira la noticia; con `quitarFoto` además borra la foto (caso de un menor
 * cuya familia no dio permiso: retirar sola dejaba el fichero en el bucket
 * público). `imagen_ruta` solo se anula si sigue siendo la ruta leída, para no
 * borrar una foto nueva puesta entre medias.
 */
export async function retirarNoticia(id: string, quitarFoto = false): Promise<Resultado> {
  const r = await cambiarEstado(id, "retirar");
  // `=== true` y no solo "verdadero": a la acción se la puede llamar a mano con cualquier cosa.
  if (r.error || quitarFoto !== true) return r;

  const admin = createAdminClient();
  const { data: fila, error: errorLectura } = await admin
    .from("noticias")
    .select("slug, imagen_ruta")
    .eq("id", id)
    .maybeSingle();
  // Si no se puede leer, decirlo: la junta pidió quitar la foto (quizá de un menor) y
  // contestar "hecho" con la foto aún publicada sería lo peor que puede pasar aquí.
  if (errorLectura) return { error: "Se retiró la noticia, pero no se pudo quitar la foto." };
  const ruta = fila?.imagen_ruta;
  if (!ruta) return r;

  const { data: filas, error } = await admin
    .from("noticias")
    .update({ imagen_ruta: null, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("imagen_ruta", ruta)
    .select("id");
  if (error) return { error: "Se retiró la noticia, pero no se pudo quitar la foto." };
  if (filas && filas.length > 0) await borrarDelBucket(ruta);

  revalidarNoticias(fila?.slug ?? null);
  return r;
}
