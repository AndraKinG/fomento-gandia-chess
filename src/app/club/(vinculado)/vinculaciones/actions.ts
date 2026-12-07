"use server";

/**
 * Aprobar o rechazar que un socio sea quien dice ser.
 *
 * LA JUNTA TAMBIÉN, desde el 2026-09-23. Antes solo el admin, y eso lo convertía en un
 * cuello de botella: quien elige su ficha se queda en una pantalla de espera y no puede
 * entrar hasta que alguien le apruebe. Con 46 socios registrándose a la vez, una sola
 * persona aprobando deja a la mitad esperando sin entender por qué.
 *
 * `esJunta()` INCLUYE AL ADMIN (igual que `es_junta()` en Postgres), así que esto no le
 * quita nada a nadie. Lo que NO se abre es repartir rangos: eso sigue siendo del admin,
 * porque quien puede nombrarse a sí mismo deja de tener un rango.
 */

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { esJunta } from "@/lib/auth/es-admin";
import { sesionVerificada } from "@/lib/auth/sesion";
import { avisar } from "@/lib/avisos/enviar";
import { motivoParaNoAprobarSolicitud, motivoParaNoVincular } from "@/lib/club/vinculo-directo";

export async function aprobarVinculo(requestId: string) {
  if (!(await esJunta())) return;
  const admin = createAdminClient();
  const { data: req } = await admin
    .from("link_requests").select("user_id, player_id")
    .eq("id", requestId).eq("status", "pendiente").maybeSingle();
  if (!req) return;

  // LAS MISMAS REGLAS QUE AL PEDIRLA (auditoría del 2026-12-07): la solicitud se puede
  // crear llamando a la base sin pasar por `/club/vincular`, así que aquí se repiten. La
  // pantalla ya esconde "Aprobar" en esos casos y dice por qué; esto es la puerta.
  const [{ data: cuenta }, { data: ficha }, { data: deOtra }] = await Promise.all([
    admin.from("profiles").select("id, player_id").eq("id", req.user_id).maybeSingle(),
    admin.from("players").select("id, activo, de_prueba, invitado").eq("id", req.player_id).maybeSingle(),
    admin.from("profiles").select("id").eq("player_id", req.player_id).neq("id", req.user_id).limit(1),
  ]);
  if (motivoParaNoAprobarSolicitud({ cuenta, ficha, otraCuenta: (deOtra ?? []).length > 0 })) {
    revalidatePath("/club/vinculaciones");
    return;
  }

  // `player_id is null`: nunca se cambia la ficha de una cuenta que ya tiene una (ni por
  // un doble toque, ni si dos de la junta aprueban a la vez).
  const { error: updateErr, data: updated } = await admin
    .from("profiles")
    .update({ player_id: req.player_id }).eq("id", req.user_id)
    .is("player_id", null)
    .select("id");
  if (updateErr || !updated || updated.length === 0) {
    // No se pudo actualizar el perfil: dejar la solicitud en pendiente.
    revalidatePath("/club/vinculaciones");
    return;
  }
  await admin.from("link_requests")
    .update({ status: "aprobada" }).eq("id", requestId);
  // Si otra cuenta había pedido ESA ficha, ya no puede ser suya: se le rechaza (con aviso,
  // para que no se quede esperando sin saberlo).
  const { data: otras } = await admin
    .from("link_requests")
    .update({ status: "rechazada" })
    .eq("player_id", req.player_id)
    .eq("status", "pendiente")
    .neq("user_id", req.user_id)
    .select("user_id");
  const rechazados = (otras ?? []).map((o) => o.user_id as string);
  if (rechazados.length > 0) {
    await avisar(rechazados, {
      tipo: "vinculacion",
      titulo: "Esa ficha no era la tuya",
      cuerpo:
        "La junta ha dado esa ficha a otra cuenta. Entra y búscate otra vez en la lista; si no sales, pulsa «No estoy en la lista».",
      url: "/club/vincular",
    });
  }
  revalidatePath("/club/vinculaciones");
}

/**
 * Rechazar una solicitud. AVISA AL SOCIO (2026-12-06): sin aviso, solo se enteraba si
 * volvía a abrir la app por su cuenta, y si no volvía se quedaba sin ficha y sin saberlo
 * (le pasó a un socio que eligió por error la ficha de otro). Desde ahí la junta también
 * lo ve en "Cuentas sin ficha".
 */
export async function rechazarVinculo(requestId: string) {
  if (!(await esJunta())) return;
  const admin = createAdminClient();
  // Con la condición de seguir pendiente: dos toques, o dos de la junta a la vez, no
  // mandan dos avisos.
  const { data: rechazada } = await admin
    .from("link_requests")
    .update({ status: "rechazada" })
    .eq("id", requestId)
    .eq("status", "pendiente")
    .select("user_id");
  const usuario = rechazada?.[0]?.user_id as string | undefined;
  if (usuario) {
    await avisar([usuario], {
      tipo: "vinculacion",
      titulo: "Esa ficha no era la tuya",
      cuerpo:
        "La junta no ha aprobado la ficha que elegiste. Entra y búscate otra vez en la lista; si no sales, pulsa «No estoy en la lista».",
      url: "/club/vincular",
    });
  }
  revalidatePath("/club/vinculaciones");
}

/**
 * Vincular una cuenta SIN FICHA directamente, sin que el socio tenga que buscarse
 * (2026-12-06). Para quien no está en el orden de fuerza: la junta elige su ficha (o la
 * crea antes con "Crear la ficha de un socio nuevo") y la cuenta entra al momento.
 * Reglas en `src/lib/club/vinculo-directo.ts`.
 *
 * El UPDATE lleva `player_id is null`: si otra persona de la junta lo hizo a la vez, el
 * segundo no pisa al primero.
 */
export async function vincularCuentaDirecto(
  profileId: string,
  playerId: string
): Promise<{ error?: string }> {
  const sesion = await sesionVerificada();
  if (!sesion?.esJunta) return { error: "No autorizado" };
  if (!profileId || !playerId) return { error: "Elige la ficha de esa cuenta." };

  const admin = createAdminClient();
  const [{ data: cuenta }, { data: ficha }, { data: deOtra }, { data: pedidaPorOtro }] =
    await Promise.all([
      admin.from("profiles").select("id, player_id").eq("id", profileId).maybeSingle(),
      admin
        .from("players")
        .select("id, nombre, activo, de_prueba, invitado")
        .eq("id", playerId)
        .maybeSingle(),
      admin.from("profiles").select("id").eq("player_id", playerId).neq("id", profileId).limit(1),
      admin
        .from("link_requests")
        .select("id")
        .eq("player_id", playerId)
        .eq("status", "pendiente")
        .neq("user_id", profileId)
        .limit(1),
    ]);

  const motivo = motivoParaNoVincular({
    cuenta,
    ficha,
    otraCuenta: (deOtra ?? []).length > 0,
    otraSolicitud: (pedidaPorOtro ?? []).length > 0,
  });
  if (motivo) return { error: motivo };

  const { data: hecho, error } = await admin
    .from("profiles")
    .update({ player_id: playerId })
    .eq("id", profileId)
    .is("player_id", null)
    .select("id");
  if (error) return { error: "No se pudo vincular la cuenta. Inténtalo otra vez." };
  if (!hecho || hecho.length === 0) return { error: "Esa cuenta ya tiene ficha: ya puede entrar." };

  // Si mientras tanto la cuenta había pedido una ficha, esa solicitud queda resuelta.
  await Promise.all([
    admin
      .from("link_requests")
      .update({ status: "aprobada" })
      .eq("user_id", profileId)
      .eq("player_id", playerId)
      .eq("status", "pendiente"),
    admin
      .from("link_requests")
      .update({ status: "rechazada" })
      .eq("user_id", profileId)
      .neq("player_id", playerId)
      .eq("status", "pendiente"),
  ]);

  await avisar([profileId], {
    tipo: "vinculacion",
    titulo: "Ya puedes entrar en la app",
    cuerpo: `La junta te ha dado acceso como ${ficha!.nombre}.`,
    url: "/club",
  });

  revalidatePath("/club/vinculaciones");
  revalidatePath("/club/vincular");
  return {};
}
