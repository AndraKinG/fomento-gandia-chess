import { redirect } from "next/navigation";
import { sesionActual } from "@/lib/auth/sesion";
import { enviarPushPrueba } from "./actions";
import { Cabecera } from "@/components/ui/Cabecera";
import { Tarjeta } from "@/components/ui/Tarjeta";
import { Contenedor } from "@/components/ui/Contenedor";
import { BotonAccion } from "@/components/ui/BotonAccion";

export default async function PushAdminPage() {
  // Comprobación propia y no solo la del layout: en Next 16 un layout no impide que
  // la página se ejecute ni que salga en el payload RSC (docs/decisiones.md).
  const sesion = await sesionActual();
  if (!sesion?.esAdmin) redirect("/club");

  return (
    <main className="min-h-dvh bg-fondo pb-10">
      <Cabecera titulo="Notificaciones" volverA="/club/admin" />
      <Contenedor medida="lectura">
        <Tarjeta>
          <form action={enviarPushPrueba}>
            <BotonAccion trabajando="Enviando…" className="w-full text-sm">
              Enviarme una notificación de prueba
            </BotonAccion>
          </form>
        </Tarjeta>
      </Contenedor>
    </main>
  );
}
