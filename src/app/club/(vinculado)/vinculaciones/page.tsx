import { redirect } from "next/navigation";
import { createServerSupabase } from "@/lib/supabase/server";
import { sesionActual } from "@/lib/auth/sesion";
import { aprobarVinculo, rechazarVinculo } from "./actions";
import { Cabecera } from "@/components/ui/Cabecera";
import { Tarjeta } from "@/components/ui/Tarjeta";
import { EstadoVacio } from "@/components/ui/EstadoVacio";
import { Contenedor } from "@/components/ui/Contenedor";
import { BotonAccion } from "@/components/ui/BotonAccion";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatearFechaMadrid } from "@/lib/fecha-madrid";
import { FormularioFichaManual } from "@/components/club/FormularioFichaManual";
import { VincularCuenta } from "./VincularCuenta";
import { motivoParaNoAprobarSolicitud } from "@/lib/club/vinculo-directo";

/**
 * Las solicitudes de vinculación pendientes: quién dice ser quién.
 *
 * SE GUARDA ELLA MISMA. Vivía bajo `/club/admin`, y allí el layout echaba a quien no
 * fuera admin; al abrirla a la junta hubo que sacarla de ahí, así que la comprobación
 * que hacía el layout tiene que estar aquí o la pantalla quedaría abierta a cualquiera.
 *
 * LA LISTA SE LEE CON LA SESIÓN DEL SOCIO, no con la clave de servicio, así que además
 * depende de la RLS: la migración 0051 abrió el `select` de `link_requests` a
 * `es_junta()`. Sin ella, a un miembro de la junta la lista le saldría vacía —sin error
 * y sin aviso—, que es peor que un "no autorizado".
 */
export default async function VinculacionesPage() {
  const sesion = await sesionActual();
  if (!sesion?.esJunta) redirect("/club");

  const supabase = await createServerSupabase();
  const { data: pendientes } = await supabase
    .from("link_requests")
    .select("id, user_id, player_id, created_at, profiles(email), players(nombre)")
    .eq("status", "pendiente")
    .order("created_at");

  // CUENTAS SIN FICHA (2026-12-06): registradas, sin ficha y sin solicitud pendiente.
  // Suele ser quien no está en el orden de fuerza y pulsó "No estoy en la lista". Se leen
  // con la clave de servicio: la RLS de `profiles` no deja a la junta ver cuentas ajenas.
  // La página ya ha comprobado arriba que quien mira es de la junta.
  const admin = createAdminClient();
  const [{ data: perfiles }, { data: solicitudes }, { data: fichas }] = await Promise.all([
    admin.from("profiles").select("id, email, player_id, created_at").order("created_at", { ascending: false }),
    admin.from("link_requests").select("user_id, player_id").eq("status", "pendiente"),
    admin.from("players").select("id, nombre, activo, de_prueba, invitado").order("nombre"),
  ]);
  const conSolicitud = new Set((solicitudes ?? []).map((r) => r.user_id));
  const cuentasSinFicha = (perfiles ?? []).filter((p) => !p.player_id && !conSolicitud.has(p.id));
  const ocupadas = new Set([
    ...(perfiles ?? []).map((p) => p.player_id).filter(Boolean),
    ...(solicitudes ?? []).map((r) => r.player_id),
  ]);
  const fichasLibres = (fichas ?? [])
    .filter((f) => f.activo !== false && f.de_prueba !== true && f.invitado !== true && !ocupadas.has(f.id))
    .map((f) => ({ id: f.id as string, nombre: f.nombre as string }));

  // Por qué NO se puede aprobar una solicitud (auditoría del 2026-12-07): la cuenta ya
  // tiene ficha, la ficha es de un invitado, de pruebas, de baja o de otra cuenta. Se
  // dice en la tarjeta en vez de enseñar un "Aprobar" que no haría nada.
  const perfilPorId = new Map((perfiles ?? []).map((p) => [p.id as string, p]));
  const fichaPorId = new Map((fichas ?? []).map((f) => [f.id as string, f]));
  const motivoDe = (r: { user_id: string; player_id: string }) =>
    motivoParaNoAprobarSolicitud({
      cuenta: perfilPorId.get(r.user_id) ?? null,
      ficha: fichaPorId.get(r.player_id) ?? null,
      otraCuenta: (perfiles ?? []).some((p) => p.player_id === r.player_id && p.id !== r.user_id),
    });

  return (
    <main className="min-h-dvh bg-fondo pb-10">
      {/* VOLVER, A DONDE SE VINO (2026-12-11, aviso del propietario: "al volver atrás
          lleva a Inicio y no a las opciones de admin"). Se llega desde Administración
          —solo los admins, el resto de la junta rebota en su layout— y desde Perfil,
          que es donde la junta tiene el acceso. */}
      <Cabecera
        titulo="Vinculaciones pendientes"
        volverA={sesion.esAdmin ? "/club/admin" : "/club/perfil"}
        medida="panel"
      />
      <Contenedor medida="panel" className="space-y-3">
        {(pendientes ?? []).map((r) => {
          const email = (r.profiles as unknown as { email: string }).email;
          const nombre = (r.players as unknown as { nombre: string }).nombre;
          const motivo = motivoDe(r as { user_id: string; player_id: string });
          return (
            <Tarjeta key={r.id}>
              <p className="text-sm text-tinta">
                <b className="font-semibold">{email}</b> dice ser{" "}
                <b className="font-semibold">{nombre}</b>
              </p>
              {motivo && (
                <p className="mt-2 text-sm text-tinta-suave">
                  No se puede aprobar: {motivo}
                </p>
              )}
              <div className="mt-3 flex gap-2">
                {/* Un formulario por botón, así que cada `BotonAccion` ve solo su
                    propio envío: al aprobar no se deshabilita el de rechazar. */}
                {!motivo && (
                  <form action={aprobarVinculo.bind(null, r.id)}>
                    <BotonAccion
                      variante="solido"
                      trabajando="Aprobando…"
                      className="px-3 py-1.5 text-sm font-medium"
                    >
                      Aprobar
                    </BotonAccion>
                  </form>
                )}
                <form action={rechazarVinculo.bind(null, r.id)}>
                  <BotonAccion
                    variante="secundario"
                    trabajando="Rechazando…"
                    className="px-3 py-1.5 text-sm font-medium"
                  >
                    Rechazar
                  </BotonAccion>
                </form>
              </div>
            </Tarjeta>
          );
        })}
        {(pendientes ?? []).length === 0 && (
          <EstadoVacio titulo="No hay solicitudes pendientes" />
        )}

        {/* CUENTAS SIN FICHA: la junta les da acceso directamente, sin que tengan que
            encontrarse en la lista (que sale del orden de fuerza). */}
        <section className="space-y-2 pt-2">
          <h2 className="px-1 text-sm font-semibold uppercase tracking-wide text-tinta-suave">
            Cuentas sin ficha ({cuentasSinFicha.length})
          </h2>
          <p className="px-1 text-sm text-tinta-suave">
            Se han registrado pero no se encuentran en la lista, normalmente porque aún no
            están en el orden de fuerza. Elige su ficha y entrarán al momento. Si su ficha no
            existe, créala abajo y luego elígela aquí.
          </p>
          {cuentasSinFicha.length === 0 ? (
            <Tarjeta compacta>
              <p className="text-sm text-tinta-suave">Ninguna: todo el mundo tiene ficha.</p>
            </Tarjeta>
          ) : (
            cuentasSinFicha.map((c) => (
              <Tarjeta key={c.id}>
                <VincularCuenta
                  profileId={c.id}
                  email={c.email}
                  fecha={formatearFechaMadrid(c.created_at, { day: "numeric", month: "short" })}
                  fichas={fichasLibres}
                />
              </Tarjeta>
            ))
          )}
          <Tarjeta>
            <details className="group">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-medium text-tinta">
                Crear la ficha de un socio nuevo
                <span
                  aria-hidden
                  className="shrink-0 text-tinta-suave transition-transform group-open:rotate-180"
                >
                  ▾
                </span>
              </summary>
              <p className="mt-2 text-sm text-tinta-suave">
                Para quien acaba de entrar al club y aún no tiene ficha. Cuando la FACV lo
                publique, la sincronización funde esta ficha con la oficial.
              </p>
              <div className="mt-3">
                <FormularioFichaManual volverA="/club/vinculaciones" />
              </div>
            </details>
          </Tarjeta>
        </section>
      </Contenedor>
    </main>
  );
}
