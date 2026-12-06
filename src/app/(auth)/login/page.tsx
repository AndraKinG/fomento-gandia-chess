import Link from "next/link";
import { redirect } from "next/navigation";
import { createServerSupabase } from "@/lib/supabase/server";
import { usuarioDeSesion } from "@/lib/auth/usuario";
import { login } from "../actions";
import { Banner } from "@/components/ui/Banner";
import { Boton } from "@/components/ui/Boton";
import { Escudo } from "@/components/ui/Escudo";
import { RECUPERACION_POR_EMAIL } from "@/lib/acceso/recuperacion";
import { rutaDeVuelta } from "@/lib/auth/volver";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ registrado?: string; error?: string; borrada?: string; volver?: string }>;
}) {
  const { registrado, error, borrada, volver: volverPedido } = await searchParams;
  // A dónde ir al entrar: la pantalla que se pedía (un torneo compartido) o el inicio.
  const volver = rutaDeVuelta(volverPedido);

  // SI YA HAY SESIÓN, PARA DENTRO. El "Entrar (socios)" de la portada apunta
  // aquí, y a quien ya está logueado volver a verle el formulario le dice que
  // la app le ha olvidado — no le había olvidado, solo no miraba.
  const supabase = await createServerSupabase();
  const user = await usuarioDeSesion(supabase);
  if (user) redirect(volver ?? "/club");
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-fondo p-6">
      <div className="flex w-full max-w-sm flex-col gap-6">
        <div className="flex flex-col items-center gap-2 text-center">
          <Escudo version="completo" lado={140} priority />
          <h1 className="text-2xl font-bold text-tinta">Fomento de Gandia</h1>
          <p className="text-sm text-tinta-suave">Club de ajedrez · Gandia</p>
        </div>
        {registrado && (
          <Banner tipo="ok">
            Cuenta creada. Revisa tu email para confirmarla y luego inicia sesión.
          </Banner>
        )}
        {/* Llega aquí desde "Borrar mi cuenta" del perfil (`borrarMiCuenta`). Dice lo
            que se queda porque quien se va suele creer que desaparece todo. */}
        {borrada && (
          <Banner tipo="ok">
            Tu cuenta se ha borrado. Tu ficha de socio sigue en el club; si vuelves,
            regístrate con el código del club.
          </Banner>
        )}
        {error && <Banner tipo="error">{error}</Banner>}
        <form
          action={async (formData) => {
            "use server";
            const r = await login(formData);
            if (r?.error)
              redirect(
                "/login?error=" +
                  encodeURIComponent(r.error) +
                  (volver ? "&volver=" + encodeURIComponent(volver) : "")
              );
          }}
          className="flex flex-col gap-3"
        >
          {volver && <input type="hidden" name="volver" value={volver} />}
          <div className="flex flex-col gap-1">
            <label htmlFor="email" className="text-sm text-tinta">
              Email
            </label>
            <input
              id="email"
              name="email"
              type="email"
              required
              placeholder="tucorreo@ejemplo.com"
              className="rounded-xl border border-borde bg-tarjeta p-3 text-tinta placeholder:text-tinta-suave"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="password" className="text-sm text-tinta">
              Contraseña
            </label>
            <input
              id="password"
              name="password"
              type="password"
              required
              placeholder="Contraseña"
              className="rounded-xl border border-borde bg-tarjeta p-3 text-tinta placeholder:text-tinta-suave"
            />
          </div>
          <Boton variante="degradado">Entrar</Boton>
        </form>
        {/* EL ENLACE DE RECUPERAR VA PEGADO AL FORMULARIO y antes que el de
            registrarse: quien no recuerda la contraseña ya tiene cuenta, y buscarlo
            debajo de "¿Sin cuenta?" es justo donde no mira.

            APAGADO HASTA QUE HAYA SMTP PROPIO (ver `recuperacion.ts`): sigue llevando a
            una pantalla, pero a una que dice la verdad en vez de prometer un correo que
            llega roto. */}
        <p className="text-center text-sm text-tinta">
          <Link className="text-acento-texto underline" href="/recuperar">
            {RECUPERACION_POR_EMAIL
              ? "He olvidado la contraseña"
              : "No puedo entrar"}
          </Link>
        </p>
        <p className="text-center text-sm text-tinta">
          ¿Sin cuenta?{" "}
          <Link className="text-acento-texto underline" href="/registro">
            Regístrate
          </Link>
        </p>
      </div>
    </main>
  );
}
