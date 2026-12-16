import { redirect } from "next/navigation";
import { sesionActual } from "@/lib/auth/sesion";
import Link from "next/link";
import { Cabecera } from "@/components/ui/Cabecera";
import { Tarjeta } from "@/components/ui/Tarjeta";
import { Contenedor, Rejilla } from "@/components/ui/Contenedor";
import { createServerSupabase } from "@/lib/supabase/server";

const ENLACES = [
  {
    href: "/club/admin/orden-fuerza",
    icono: "📋",
    titulo: "ELO de los socios",
    detalle: "El ELO al día y el orden de fuerza: sincronizar, crear fichas e importar",
  },
  {
    href: "/club/admin/acceso",
    icono: "🔑",
    titulo: "Acceso al club",
    detalle: "Código de registro para los socios: ver, regenerar o cerrar",
  },
  {
    href: "/club/vinculaciones",
    icono: "🔗",
    titulo: "Vinculaciones",
    detalle: "Aprobar o rechazar solicitudes de vinculación pendientes",
  },
  {
    href: "/club/admin/roles",
    icono: "🎖️",
    titulo: "Rangos",
    detalle: "Nombrar junta y admin; ver quién es jugador y capitán",
  },
  {
    href: "/club/admin/equipos",
    icono: "🛡️",
    titulo: "Equipos y capitanes",
    detalle: "Dar de alta equipos de la temporada y nombrar capitanes",
  },
  {
    href: "/club/admin/torneos",
    icono: "🏆",
    titulo: "Torneos",
    detalle: "Sincronizar el calendario FACV, elegir a cuáles vamos y ver el transporte",
  },
  {
    href: "/club/admin/uso",
    icono: "📊",
    titulo: "Datos de uso",
    detalle: "Socios activos, visitas, tiempo de uso, actividad y preguntas a la IA",
  },
  {
    href: "/club/admin/errores",
    icono: "🩺",
    titulo: "Errores",
    detalle: "Lo que ha fallado en la app, agrupado, para arreglarlo",
  },
  {
    href: "/club/admin/push",
    icono: "🔔",
    titulo: "Notificaciones",
    detalle: "Enviar notificaciones push de prueba",
  },
  {
    href: "/club/admin/diseno",
    icono: "🎨",
    titulo: "Diseño",
    detalle: "Biblioteca de componentes y estilos de la app",
  },
] as const;

export default async function AdminPage() {
  // Comprobación propia y no solo la del layout: en Next 16 un layout no impide que
  // la página se ejecute ni que salga en el payload RSC (docs/decisiones.md).
  const sesion = await sesionActual();
  if (!sesion?.esAdmin) redirect("/club");

  // Las solicitudes pendientes se cuentan aquí para poder avisar en la propia
  // rejilla. Sin el aviso, una solicitud puede pasar semanas esperando: nada en
  // Administración distingue "Vinculaciones" con trabajo pendiente de sin él, y
  // el push solo llega al aparato donde alguien aceptó las notificaciones.
  const supabase = await createServerSupabase();
  // Y los errores abiertos, por lo mismo: el aviso de error nuevo solo sale la primera
  // vez, así que esta cifra es lo que queda si ese aviso se pierde.
  const [{ count: pendientes }, { count: errores }] = await Promise.all([
    supabase
      .from("link_requests")
      .select("id", { count: "exact", head: true })
      .eq("status", "pendiente"),
    supabase
      .from("errores")
      .select("id", { count: "exact", head: true })
      .eq("resuelto", false),
  ]);

  return (
    <main className="min-h-dvh bg-fondo pb-10">
      <Cabecera titulo="Administración" medida="panel" />
      <Contenedor medida="panel">
        <nav aria-label="Secciones de administración">
          {/* Diez opciones en una sola columna obligan a recorrer la pantalla de
              arriba abajo; en tres columnas se ven todas de un vistazo. */}
          <Rejilla columnas={3}>
            {ENLACES.map((enlace) => {
              const aviso =
                enlace.href === "/club/vinculaciones"
                  ? (pendientes ?? 0)
                  : enlace.href === "/club/admin/errores"
                    ? (errores ?? 0)
                    : 0;
              return (
                <Link key={enlace.href} href={enlace.href}>
                  <Tarjeta className="flex h-full items-center gap-3 transition hover:border-borde-acento">
                    <span aria-hidden className="text-2xl">
                      {enlace.icono}
                    </span>
                    <div className="min-w-0">
                      <p className="flex items-center gap-2 font-semibold text-tinta">
                        {enlace.titulo}
                        {aviso > 0 && (
                          <span className="rounded-full bg-acento-fuerte px-2 py-0.5 text-xs font-bold text-sobre-acento">
                            {aviso}
                          </span>
                        )}
                      </p>
                      <p className="text-sm text-tinta-suave">{enlace.detalle}</p>
                    </div>
                  </Tarjeta>
                </Link>
              );
            })}
          </Rejilla>
        </nav>
      </Contenedor>
    </main>
  );
}
