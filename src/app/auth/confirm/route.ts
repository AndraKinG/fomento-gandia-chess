import { type EmailOtpType } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { type NextRequest } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { destinoTrasConfirmar } from "@/lib/auth/destino-confirmar";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const token_hash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  if (token_hash && type) {
    const supabase = await createServerSupabase();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash });
    // A dónde, con lista cerrada: ver `destinoTrasConfirmar` (era un redirect abierto).
    if (!error) redirect(destinoTrasConfirmar(searchParams.get("next"), type));
  }
  // Un token caducado en una recuperación NO va al login: allí no hay nada que hacer
  // sin contraseña. La pantalla de la nueva ya sabe decir que el enlace ha caducado y
  // ofrecer otro.
  redirect(
    type === "recovery" || searchParams.get("next") === "/nueva-contrasena"
      ? "/nueva-contrasena"
      : "/login"
  );
}
