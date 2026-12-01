import Link from "next/link";
import { redirect } from "next/navigation";
import { createServerSupabase } from "@/lib/supabase/server";
import { usuarioDeSesion } from "@/lib/auth/usuario";
import { registro } from "../actions";
import { Banner } from "@/components/ui/Banner";
import { Boton } from "@/components/ui/Boton";
import { Escudo } from "@/components/ui/Escudo";
import { RECUPERACION_POR_EMAIL } from "@/lib/acceso/recuperacion";

export default async function RegistroPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;

  // SI YA HAY SESIÓN, PARA DENTRO. El "Entrar (socios)" de la portada apunta
  // aquí, y a quien ya está logueado volver a verle el formulario le dice que
  // la app le ha olvidado — no le había olvidado, solo no miraba.
  const supabase = await createServerSupabase();
  const user = await usuarioDeSesion(supabase);
  if (user) redirect("/club");
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-fondo p-6">
      <div className="flex w-full max-w-sm flex-col gap-6">
        <div className="flex flex-col items-center gap-2 text-center">
          <Escudo version="completo" lado={140} priority />
          <h1 className="text-2xl font-bold text-tinta">Crear cuenta</h1>
          <p className="text-sm text-tinta-suave">Club de ajedrez · Gandia</p>
        </div>
        {error && <Banner tipo="error">{error}</Banner>}
        <form
          action={async (formData) => {
            "use server";
            const r = await registro(formData);
            if (r?.error) redirect("/registro?error=" + encodeURIComponent(r.error));
          }}
          className="flex flex-col gap-3"
        >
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
              Contraseña (mín. 8)
            </label>
            <input
              id="password"
              name="password"
              type="password"
              required
              minLength={8}
              placeholder="••••••••"
              className="rounded-xl border border-borde bg-tarjeta p-3 text-tinta placeholder:text-tinta-suave"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="codigo" className="text-sm text-tinta">
              Código del club
            </label>
            <input
              id="codigo"
              name="codigo"
              type="text"
              required
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              placeholder="XXXX-XXXX-XXXX"
              className="rounded-xl border border-borde bg-tarjeta p-3 font-mono uppercase tracking-wider text-tinta placeholder:font-sans placeholder:normal-case placeholder:tracking-normal placeholder:text-tinta-suave"
            />
            <p className="text-xs text-tinta-suave">
              Te lo pasa el club. Solo los socios pueden crear cuenta.
            </p>
          </div>
          {/* ESTE AVISO PROMETÍA LO QUE LA APP NO HACE. Decía "usa un email al que
              tengas acceso: lo necesitarás si olvidas la contraseña" cuando la
              recuperación por correo está apagada (ver `recuperacion.ts`). Es
              exactamente la frase que hizo que nadie notara durante meses que no
              existía: sonaba a que el sistema estaba montado. */}
          <p className="rounded-xl border border-borde bg-tarjeta-suave p-3 text-xs text-tinta-suave">
            {RECUPERACION_POR_EMAIL
              ? "Usa un email al que tengas acceso: lo necesitarás si olvidas la contraseña."
              : "Apunta la contraseña donde no se pierda: de momento no se puede recuperar sola. Si la olvidas, te la cambia la junta."}
          </p>
          <div className="flex items-start gap-3">
            <input
              id="edad"
              name="edad"
              type="checkbox"
              required
              className="mt-1 h-5 w-5 shrink-0 accent-[var(--acento-texto)]"
            />
            <label htmlFor="edad" className="text-sm text-tinta">
              Tengo 14 años o más, o mi padre, madre o tutor me da permiso para crear esta
              cuenta.
            </label>
          </div>
          <Boton variante="degradado">Registrarme</Boton>
        </form>
        <p className="text-center text-sm text-tinta">
          ¿Ya tienes cuenta?{" "}
          <Link className="text-acento-texto underline" href="/login">
            Entra
          </Link>
        </p>
      </div>
    </main>
  );
}
