import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sesionVerificada } from "@/lib/auth/sesion";
import { entraEnElClub } from "@/lib/auth/vinculado";
import { veEquiposDePrueba } from "@/lib/club/equipos-de-prueba";
import { nombreDePila } from "@/lib/auth/nombre";
import { instrucciones } from "@/lib/asistente/instrucciones";
import { declaracionesPara, ejecutar } from "@/lib/asistente/herramientas";
import { rangoDe } from "@/lib/asistente/rangos";
import { responder, SinClave } from "@/lib/asistente/gemini";
import { acabaEnPregunta, leerHistorial } from "@/lib/asistente/peticion";
import { freno } from "@/lib/asistente/limite";

/**
 * El asistente del club.
 *
 * ESTÁ EN EL SERVIDOR POR LA CLAVE. `GEMINI_API_KEY` no puede pisar el navegador:
 * con ella cualquiera gastaría la cuota del club, así que la conversación entera
 * pasa por aquí y el cliente solo manda texto.
 *
 * EXIGE SESIÓN, y las consultas a la base van con el cliente de ESA sesión, así que
 * el asistente ve exactamente lo mismo que vería el socio entrando él. Sin eso, un
 * asistente con clave de servicio sería una puerta trasera a toda la base.
 */

/**
 * Diagnóstico, solo para el admin.
 *
 * EXISTE PORQUE ADIVINAR SALE CARO: cuando el asistente dice que no está
 * configurado, la causa está siempre en el nombre de la variable o en el entorno
 * donde se guardó, y desde fuera no hay forma de saber cuál de las dos. Esto lo
 * dice en una petición en vez de en tres despliegues.
 *
 * NUNCA DEVUELVE EL VALOR de ninguna clave: solo los NOMBRES de las variables que
 * se le parecen, y de la nuestra si está y cuánto mide. Con eso se caza una errata
 * sin enseñar el secreto.
 */
export async function GET() {
  const sesion = await sesionVerificada();
  if (!sesion?.esAdmin) {
    return NextResponse.json({ error: "No autorizado." }, { status: 403 });
  }
  const clave = process.env.GEMINI_API_KEY;
  return NextResponse.json({
    configurado: Boolean(clave),
    largoDeLaClave: clave?.length ?? 0,
    modelo: process.env.LLM_MODEL ?? "(el de por defecto)",
    entorno: process.env.VERCEL_ENV ?? "local",
    // Los nombres que se le parecen, para cazar una errata o un espacio de más.
    variablesParecidas: Object.keys(process.env)
      .filter((n) => /GEMINI|LLM|API_KEY/i.test(n))
      .sort(),
  });
}

export async function POST(request: Request) {
  const sesion = await sesionVerificada();
  if (!sesion) {
    return NextResponse.json({ error: "Hace falta iniciar sesión." }, { status: 401 });
  }
  // CON FICHA (o admin), como el botón, que el layout solo pinta a quien tiene ficha
  // (repaso del 2026-12-16). Los datos ya los protegía la RLS, pero una cuenta recién
  // registrada y sin ficha podía gastar la cuota de la IA del club llamando a mano.
  if (!entraEnElClub(sesion)) {
    return NextResponse.json({ error: "El asistente es para los socios con ficha." }, { status: 403 });
  }

  // El freno va ANTES de leer el cuerpo: si alguien se ha desbocado, no hace falta
  // ni mirar lo que manda.
  if (freno.pasado(sesion.userId, Date.now())) {
    return NextResponse.json(
      { error: "Vas muy rápido. Dame un par de minutos y seguimos." },
      { status: 429 }
    );
  }

  let cuerpo: { historial?: unknown };
  try {
    cuerpo = await request.json();
  } catch {
    return NextResponse.json({ error: "Petición mal formada." }, { status: 400 });
  }

  const historial = leerHistorial(cuerpo.historial);
  if (!historial) {
    return NextResponse.json({ error: "Petición mal formada." }, { status: 400 });
  }
  if (!acabaEnPregunta(historial)) {
    return NextResponse.json({ error: "No hay ninguna pregunta." }, { status: 400 });
  }

  const supabase = await createServerSupabase();
  // EL RANGO SALE DE LA SESIÓN, nunca de lo que mande el navegador ni de lo que
  // diga el socio en el chat.
  const rango = rangoDe(sesion);

  try {
    const texto = await responder({
      instrucciones: instrucciones(
        {
          nombre: sesion.nombre ? nombreDePila(sesion.nombre) : null,
          esAdmin: sesion.esAdmin,
          esJunta: sesion.esJunta,
          tieneFicha: sesion.playerId != null,
        },
        new Date()
      ),
      historial,
      herramientas: declaracionesPara(rango),
      ejecutor: (nombre, args) =>
        ejecutar(nombre, args, supabase, sesion.playerId, rango, veEquiposDePrueba(sesion)),
    });

    if (!texto) {
      return NextResponse.json(
        { error: "No he sabido qué contestar. Prueba a preguntármelo de otra forma." },
        { status: 502 }
      );
    }

    // EL ÚNICO RASTRO QUE DEJA UNA CONVERSACIÓN: un contador para el panel de admin
    // (migración 0044, lo pidió el propietario). Ni la pregunta ni la respuesta se
    // guardan en ningún sitio — se cuenta que hubo una, y nada más.
    //
    // VA AQUÍ Y NO ANTES a propósito: cuenta el intercambio que de verdad ha ocurrido,
    // no el que se quedó en un error de la IA o en una clave sin configurar, que no
    // dicen nada de si el club usa esto.
    //
    // Y NO PUEDE TUMBAR LA RESPUESTA: si el contador falla, el socio tiene que recibir
    // igual lo que preguntó. Un panel de uso no vale una conversación rota.
    try {
      await createAdminClient().rpc("registrar_asistente", { p_profile: sesion.userId });
    } catch (e) {
      console.error("[asistente] no se pudo contar la pregunta", e);
    }

    return NextResponse.json({ texto });
  } catch (e) {
    if (e instanceof SinClave) {
      return NextResponse.json(
        { error: "El asistente todavía no está configurado. Falta la clave de la IA." },
        { status: 503 }
      );
    }
    // El detalle del error se queda en el registro del servidor: puede traer trozos
    // de la petición, y eso no se le enseña a nadie.
    console.error("[asistente]", e);
    return NextResponse.json(
      { error: "El asistente no está disponible ahora mismo." },
      { status: 502 }
    );
  }
}
