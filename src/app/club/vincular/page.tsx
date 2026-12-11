import { redirect } from "next/navigation";
import { createServerSupabase } from "@/lib/supabase/server";
import { usuarioDeSesion } from "@/lib/auth/usuario";
import { createAdminClient } from "@/lib/supabase/admin";
import { Cabecera } from "@/components/ui/Cabecera";
import { Tarjeta } from "@/components/ui/Tarjeta";
import { Banner } from "@/components/ui/Banner";
import { EstadoVacio } from "@/components/ui/EstadoVacio";
import { ListaFichas } from "./ListaFichas";
import { BotonAccion } from "@/components/ui/BotonAccion";
import { avisarQueNoEstoy } from "./actions";
import { Contenedor } from "@/components/ui/Contenedor";

export default async function VincularPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; avisado?: string }>;
}) {
  const { error, avisado } = await searchParams;

  const supabase = await createServerSupabase();
  const user = await usuarioDeSesion(supabase);
  if (!user) redirect("/login");

  // Toda la lectura de esta pantalla va con el cliente de servicio, y es una
  // excepción deliberada: desde la migración 0009 una cuenta sin ficha aprobada
  // NO puede leer `players` ni `force_order` por RLS, que es justo el caso de
  // quien llega aquí. Del censo del club salen solo `nombre` y `elo_oficial`,
  // que es lo mínimo para reconocerse en la lista.
  const admin = createAdminClient();

  const { data: perfil } = await admin
    .from("profiles")
    .select("player_id")
    .eq("id", user.id)
    .single();
  if (perfil?.player_id) redirect("/club");

  // Si ya tiene solicitud pendiente, no se le vuelve a ofrecer la lista: espera.
  const { data: solicitud } = await admin
    .from("link_requests")
    .select("player_id, created_at")
    .eq("user_id", user.id)
    .eq("status", "pendiente")
    .maybeSingle();

  // SI SE LA RECHAZARON, SE LE DICE AQUÍ. Es el único sitio donde puede leerlo: su
  // bandeja de avisos vive detrás de tener ficha, así que a quien no la tiene no hay
  // forma de avisarle dentro de la app. Pasó el 2026-10-07 — un socio pidió la ficha de
  // otro por error, se la rechazaron, y volvió a ver la lista sin entender qué había
  // pasado con su solicitud.
  const { data: rechazada } = solicitud
    ? { data: null }
    : await admin
        .from("link_requests")
        .select("player_id")
        .eq("user_id", user.id)
        .eq("status", "rechazada")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

  if (solicitud) {
    const { data: ficha } = await admin
      .from("players")
      .select("nombre")
      .eq("id", solicitud.player_id)
      .single();
    return (
      <main className="min-h-dvh bg-fondo pb-10">
        <Cabecera titulo="Solicitud enviada" />
        <Contenedor medida="lectura" className="space-y-4">
          <Banner tipo="ok">
            Has dicho que eres <b className="font-semibold">{ficha?.nombre}</b>.
          </Banner>
          <EstadoVacio
            titulo="Pendiente de confirmación"
            detalle="El administrador del club tiene que confirmar que eres tú. En cuanto lo haga tendrás acceso a la app."
          />
        </Contenedor>
      </main>
    );
  }

  // El censo del club es el ORDEN DE FUERZA, no la tabla `players` entera: `players`
  // incluye fichas que no son socios (restos de probar los importadores de ELO) y
  // ofrecerlas aquí permitiría reclamarlas.
  //
  // LA ACTIVA, O LA ÚLTIMA SI NO HAY NINGUNA, y esto costó caro el 2026-09-23: al
  // cerrar la temporada 2026 —terminó en marzo— esta consulta dejó de encontrar nada y
  // la pantalla empezó a decir "No queda ninguna ficha libre" a TODO EL MUNDO. El
  // primer socio que se registró tras abrir la app al club se quedó fuera por esto, y
  // no dejó rastro en ninguna parte: sin ficha no hay solicitud, así que no salía como
  // pendiente ni generaba aviso. Parecía que se había ido a medias por su cuenta.
  //
  // El Interclubs va de enero a marzo: nueve meses al año NO hay temporada activa, así
  // que atar a ella la única puerta de entrada de un socio nuevo era dejar la app sin
  // altas tres cuartos del año.
  const { data: temporadas } = await admin
    .from("seasons")
    .select("id, activa")
    .order("created_at", { ascending: false });
  const activa = (temporadas ?? []).find((t) => t.activa) ?? null;
  const candidatas = [
    ...(activa ? [activa] : []),
    ...(temporadas ?? []).filter((t) => t !== activa),
  ].slice(0, 2);

  // Y SI LA ACTIVA AÚN NO TIENE ORDEN, LA ANTERIOR (revisión final del Interclubs 2027):
  // la temporada se abre el 4 de enero con el orden vacío y la FACV lo publica el 5.
  // Esos días la lista saldría vacía, que es justo el fallo del 2026-09-23 otra vez.
  const leerCenso = (idTemporada: string) =>
    admin
      .from("force_order")
      .select("numero, bis_index, elo_oficial, players(id, nombre, activo, de_prueba)")
      .eq("season_id", idTemporada)
      .order("numero")
      .order("bis_index");
  //
  // LAS DOS JUNTAS, NO "LA PRIMERA QUE TENGA ALGO" (arreglado el 2026-12-11, en la
  // primera tarde de altas en el club): con "si la activa tiene filas, solo la activa",
  // bastó que la junta creara UNA ficha a mano marcando "meter en el orden" para que el
  // orden de 2027 dejara de estar vacío y la lista pasara a enseñar solo esa ficha. Los
  // 46 socios del orden anterior desaparecieron de golpe y quien se registró después no
  // se encontraba. Juntas, la activa primero; una misma ficha sale una sola vez. Quien
  // estaba en el orden anterior sigue siendo del club aunque este año no juegue el
  // Interclubs, así que tiene sentido que pueda vincularse igual.
  const lecturas = await Promise.all(candidatas.map((c) => leerCenso(c.id as string)));
  const vistos = new Set<string>();
  const censo = lecturas
    .flatMap((l) => l.data ?? [])
    .filter((fila) => {
      const id = (fila.players as unknown as { id?: string } | null)?.id;
      if (!id || vistos.has(id)) return false;
      vistos.add(id);
      return true;
    });

  const [{ data: vinculados }, { data: pendientes }] = await Promise.all([
    admin.from("profiles").select("player_id").not("player_id", "is", null),
    admin.from("link_requests").select("player_id").eq("status", "pendiente"),
  ]);
  const ocupados = new Set([
    ...(vinculados ?? []).map((v) => v.player_id),
    ...(pendientes ?? []).map((r) => r.player_id),
  ]);

  const libres = (censo ?? [])
    .map((fila) => ({
      ...(fila.players as unknown as {
        id: string;
        nombre: string;
        activo: boolean | null;
        de_prueba: boolean | null;
      }),
      elo: fila.elo_oficial as number | null,
    }))
    // NI LAS BAJAS: su fila sigue en el documento de la FACV —ese papel no se
    // reescribe—, pero ofrecerla aquí es ofrecer la identidad de alguien que ya no
    // es del club. Si vuelve, la junta lo reactiva y entonces aparece.
    //
    // NI LAS FICHAS DE PRUEBA (0040 y las del ensayo, en el orden con números 901-910):
    // no son de nadie, y quien llega aquí no tiene ficha, así que nunca es una de prueba.
    // Fuera para todo el mundo, también para un admin: su cuenta ya tiene ficha.
    .filter((p) => p?.id && p.activo !== false && p.de_prueba !== true && !ocupados.has(p.id));

  return (
    <main className="min-h-dvh bg-fondo pb-10">
      <Cabecera
        titulo="¿Quién eres?"
        subtitulo="Búscate en la lista del club"
        medida="panel"
      />
      <Contenedor medida="panel" className="space-y-4">
        {error && <Banner tipo="error">{error}</Banner>}
        {rechazada && (
          <Banner tipo="aviso">
            Tu solicitud anterior no se aprobó: esa ficha no era la tuya. Búscate otra
            vez en la lista y elige la que lleve tu nombre.
          </Banner>
        )}
        <p className="text-sm text-tinta-suave">
          Elige tu ficha y el admin del club confirmará que eres tú antes de darte
          acceso.
        </p>

        {/* ARRIBA Y NO AL FINAL. La lista sale del orden de fuerza, que se cierra a
            principio de temporada, así que un socio que entró después no está en
            ella. Abajo del todo, detrás de 46 nombres, este aviso solo lo lee quien
            ya ha bajado buscándose — y para entonces o se ha encontrado o ha elegido
            una ficha que no es la suya, que es justo lo que quería evitar. */}
        {/* SE ENSEÑA TAMBIÉN CON LA LISTA VACÍA, que es justo donde antes se ocultaba:
            el único momento en que el socio no puede hacer nada por su cuenta se
            quedaba sin la explicación Y sin el botón. */}
        {avisado ? (
          <Banner tipo="ok">
            Avisado. La junta te dará acceso con tu ficha y te llegará un aviso; no hace falta que hagas nada más.
          </Banner>
        ) : (
          <Tarjeta compacta className="space-y-2">
            <p className="text-sm text-tinta">
              <b className="font-semibold">¿No encuentras tu nombre?</b> La lista es
              el orden de fuerza de esta temporada. Si acabas de entrar en el club
              puede que todavía no estés en él:{" "}
              <b className="font-semibold">no elijas otra ficha</b>, avísanos y te la
              creamos.
            </p>
            {/* UN BOTÓN Y NO "escríbele al admin": quien no se encuentra no puede hacer
                NADA en la app, y pedirle que se acuerde de mandar un WhatsApp es perder
                por el camino a quien no se acuerde — sin que quede rastro de que estuvo
                aquí. Pasó con el primer socio que entró el día del lanzamiento. */}
            <form action={avisarQueNoEstoy}>
              <BotonAccion
                variante="secundario"
                trabajando="Avisando…"
                className="px-3 py-1.5 text-sm font-medium"
              >
                No estoy en la lista, avisad
              </BotonAccion>
            </form>
          </Tarjeta>
        )}

        {libres.length === 0 ? (
          <EstadoVacio
            titulo="No hay ninguna ficha libre"
            detalle="O ya están todas vinculadas, o tu ficha todavía no está en el orden de fuerza. Usa el botón de arriba y te la creamos."
          />
        ) : (
          <ListaFichas fichas={libres.map((p) => ({ id: p.id, nombre: p.nombre, elo: p.elo }))} />
        )}

      </Contenedor>
    </main>
  );
}
