import { createServerSupabase } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { Cabecera } from "@/components/ui/Cabecera";
import { Dato } from "./Dato";
import { EnLineaAhora } from "./EnLineaAhora";
import { Tarjeta } from "@/components/ui/Tarjeta";
import { Contenedor } from "@/components/ui/Contenedor";
import { Pestana, Pestanas } from "@/components/ui/Pestanas";
import { EstadoVacio } from "@/components/ui/EstadoVacio";
import {
  agruparUso,
  conUnDecimal,
  mediaConectados,
  porcentajeDelClub,
  tiempoDeUso,
  tiempoPorSocio,
  type Periodo,
  type UsoDia,
} from "@/lib/uso/agrupar";

/**
 * El panel de datos de uso, solo para el admin (la puerta la pone el layout de
 * /club/admin).
 *
 * TRES BLOQUES, y el orden es el de las preguntas que se hacen de verdad
 * (reordenado el 2026-08-12 a petición del propietario, que pidió "datos más
 * útiles y todo mejor estructurado"):
 *
 * 1. **¿Cuánto club hay dentro?** Adopción: cuentas, notificaciones, quién ha
 *    entrado alguna vez. No depende del periodo — es una foto de hoy.
 * 2. **¿Se está usando?** Las cifras del periodo en curso, en grande.
 * 3. **¿Va a mejor o a peor?** La tabla, para comparar periodos.
 *
 * QUÉ ENSEÑA Y QUÉ NO: contadores agregados del latido (ver la decisión de
 * privacidad en la migración 0032) más la actividad que YA estaba en la base con
 * su fecha, agregada al consultarla por `recuento_uso`. De cada socio solo se
 * sabe "entró tal día", nunca a qué hora ni qué miró.
 *
 * CUÁNTO SE MIRA HACIA ATRÁS según el periodo: 14 días, 12 semanas o 12 meses.
 */

/**
 * Cuánto se mira hacia atrás y cuántas filas se enseñan.
 *
 * SON DOS NÚMEROS Y NO UNO, y esa es la corrección: se pedían 84 días para enseñar 12
 * semanas, pero 84 días caen sobre TRECE semanas del calendario —la primera, cortada
 * por la mitad—. La tabla decía "Últimas 12 semanas" y traía 13 filas, y la de arriba
 * del todo era media semana enseñada como si fuera entera, o sea el peor dato de la
 * tabla siendo mentira. Igual en meses (366 días tocan 13 meses) y en días (la ventana
 * incluye hoy, así que eran 15). Ahora se pide de más a propósito y se corta a lo que
 * dice el título.
 */
const VENTANAS: Record<Periodo, { dias: number; filas: number; titulo: string }> = {
  dia: { dias: 14, filas: 14, titulo: "Últimos 14 días" },
  semana: { dias: 7 * 13, filas: 12, titulo: "Últimas 12 semanas" },
  mes: { dias: 400, filas: 12, titulo: "Últimos 12 meses" },
};

function esPeriodo(v: string | undefined): v is Periodo {
  return v === "dia" || v === "semana" || v === "mes";
}

function etiqueta(clave: string, periodo: Periodo): string {
  const f = new Date(`${clave}T00:00:00`);
  if (periodo === "mes") {
    return f.toLocaleDateString("es-ES", { month: "long", year: "numeric" });
  }
  const dia = f.toLocaleDateString("es-ES", { day: "numeric", month: "short" });
  return periodo === "semana" ? `Sem. del ${dia}` : dia;
}

export default async function UsoPage({
  searchParams,
}: {
  searchParams: Promise<{ periodo?: string }>;
}) {
  const { periodo: pedido } = await searchParams;
  const periodo: Periodo = esPeriodo(pedido) ? pedido : "dia";
  const ventana = VENTANAS[periodo];

  const desde = new Date();
  desde.setDate(desde.getDate() - ventana.dias);
  const desdeIso = desde.toISOString().slice(0, 10);

  // El recuento va con la clave de servicio: las funciones de la 0032 tienen el
  // EXECUTE revocado a los clientes. La puerta de admin ya la pasó el layout.
  const admin = createAdminClient();
  const supabase = await createServerSupabase();

  const [
    { data: recuento },
    { data: diario },
    { data: actividad },
    { count: cuentasTotales },
    { count: cuentasDePrueba },
    { count: vinculadas },
    { count: fichas },
    { count: dispositivos },
    { data: todosLosDias },
    { data: deHoy },
  ] = await Promise.all([
    admin.rpc("recuento_uso", { desde: desdeIso }),
    admin.from("uso_diario").select("dia, visitas, latidos, mensajes_ia").gte("dia", desdeIso),
    admin.from("uso_socios_dia").select("dia, profile_id, mensajes_ia").gte("dia", desdeIso),
    supabase.from("profiles").select("id", { count: "exact", head: true }),
    // LAS CUENTAS DE PRUEBA NO SON EL CLUB (migración 0040): su latido ya no se
    // apunta, pero los denominadores de aquí se cuentan en esta pantalla, así que
    // hay que descontarlas también aquí o el "% del club" saldría bajo por una
    // cuenta que no es de nadie. `!inner` porque el filtro va sobre la ficha.
    supabase
      .from("profiles")
      .select("id, players!inner(de_prueba)", { count: "exact", head: true })
      .eq("players.de_prueba", true),
    supabase
      .from("profiles")
      .select("id, players!inner(de_prueba)", { count: "exact", head: true })
      .eq("players.de_prueba", false),
    supabase
      .from("players")
      .select("id", { count: "exact", head: true })
      .eq("activo", true)
      .eq("de_prueba", false)
      .eq("invitado", false), // sin invitados (0061): no son del club
    // Dispositivos con notificaciones activas: es la mejor medida de adopción real
    // que tenemos, porque activarlas exige tener la app a mano (en iOS, instalada).
    admin.from("push_subscriptions").select("id", { count: "exact", head: true }),
    // TODA la historia de quién ha entrado, para "han entrado alguna vez". Son ≤46
    // socios por día: una consulta ligera que cabe de sobra en el tope de mil filas
    // mientras el club sea el que es.
    admin.from("uso_socios_dia").select("profile_id"),
    // QUIÉN HA ENTRADO HOY, por nombre (lo pidió el propietario el 2026-08-13). El dato
    // ya existía —`uso_socios_dia` tiene una fila por socio y día desde la 0032— y solo
    // faltaba enseñarlo. Sigue sin haber horas ni pantallas: es "hoy ha entrado", no un
    // registro de lo que hace cada uno.
    //
    // `dia` lo escribe Postgres con `current_date`, que en Supabase va en UTC, así que
    // aquí se pide la fecha en UTC y no la de Madrid: buscar la de Madrid dejaría fuera
    // a quien entre entre medianoche y las 2:00.
    admin
      .from("uso_socios_dia")
      .select("profile_id, visitas, latidos")
      .eq("dia", new Date().toISOString().slice(0, 10)),
  ]);

  // "Cuentas creadas" tampoco cuenta las de prueba. Se resta en vez de filtrarse en
  // la consulta porque el total incluye las cuentas SIN ficha (recién registradas,
  // todavía sin vincular) y un `!inner` las dejaría fuera a todas.
  const cuentas = Math.max(0, (cuentasTotales ?? 0) - (cuentasDePrueba ?? 0));

  // Se casan las dos fuentes por día: el recuento trae TODOS los días de la
  // ventana (generate_series), así que es la espina; el diario del latido puede
  // tener huecos (días sin nadie) y se rellena con ceros.
  const latidosPorDia = new Map(
    (diario ?? []).map((f) => [
      f.dia as string,
      { visitas: f.visitas, latidos: f.latidos, mensajesIa: f.mensajes_ia ?? 0 },
    ])
  );
  const dias: UsoDia[] = ((recuento ?? []) as Record<string, unknown>[]).map((f) => ({
    dia: String(f.dia),
    visitas: latidosPorDia.get(String(f.dia))?.visitas ?? 0,
    latidos: latidosPorDia.get(String(f.dia))?.latidos ?? 0,
    nuevos: Number(f.nuevos),
    partidasVivo: Number(f.partidas_vivo),
    retos: Number(f.retos),
    partidasSubidas: Number(f.partidas_subidas),
    mensajesChat: Number(f.mensajes_chat),
    avisos: Number(f.avisos),
    pushEntregados: Number(f.push_entregados),
    mensajesIa: latidosPorDia.get(String(f.dia))?.mensajesIa ?? 0,
  }));

  const pares = (actividad ?? []).map((a) => ({
    dia: a.dia as string,
    profileId: a.profile_id as string,
    mensajesIa: Number(a.mensajes_ia ?? 0),
  }));

  const todos = agruparUso(dias, pares, periodo);
  const grupos = todos.slice(0, ventana.filas);
  const actual = grupos[0];
  const hanEntradoAlguna = new Set((todosLosDias ?? []).map((f) => f.profile_id as string)).size;

  // Los nombres de quien ha entrado hoy. Se resuelven en una segunda consulta y no con
  // un embed sobre `uso_socios_dia`: esa tabla no tiene relación declarada con
  // `profiles` (la 0032 la dejó suelta a propósito, es un contador), así que PostgREST
  // no puede incrustarla.
  const idsDeHoy = (deHoy ?? []).map((f) => f.profile_id as string);
  const { data: quienes } =
    idsDeHoy.length > 0
      ? await admin.from("profiles").select("id, email, players(nombre)").in("id", idsDeHoy)
      : { data: [] as { id: string; email: string; players: unknown }[] };

  const visitasPorCuenta = new Map(
    (deHoy ?? []).map((f) => [f.profile_id as string, Number(f.visitas)])
  );
  const hoyHanEntrado = (quienes ?? [])
    .map((p) => ({
      // El correo como respaldo: una cuenta recién creada aún no tiene ficha, y
      // "Socio" repetido tres veces no distingue a nadie.
      nombre:
        (p.players as unknown as { nombre: string } | null)?.nombre ??
        (p.email as string) ??
        "Cuenta sin ficha",
      visitas: visitasPorCuenta.get(p.id as string) ?? 0,
    }))
    .sort((a, b) => b.visitas - a.visitas || a.nombre.localeCompare(b.nombre));

  return (
    <main className="min-h-dvh bg-fondo pb-10">
      <Cabecera
        titulo="Datos de uso"
        subtitulo="Cuánto club hay dentro de la app"
        volverA="/club/admin"
        medida="panel"
      />
      <Contenedor medida="panel" className="space-y-6">
        {/* ---- 1. ADOPCIÓN: la foto de hoy, sin depender del periodo ---- */}
        <section className="space-y-2">
          <h2 className="px-1 text-sm font-semibold uppercase tracking-wide text-tinta-suave">
            El club en la app
          </h2>
          {/* LAS COLUMNAS LAS DECIDE LA REJILLA, con un mínimo de 11rem por tarjeta:
              en un móvil estrecho salen a una columna y a todo lo ancho, y en un monitor
              caben cinco o seis, sin escribir un solo breakpoint ni tener que volver a
              acertar el número cada vez que se añade una tarjeta. */}
          <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-3">
            {/* EL ÚNICO DATO EN VIVO del panel, y va primero: es lo que se mira al
                entrar. Sale de la presencia que ya alimenta el círculo verde. */}
            <EnLineaAhora />
            <Dato
              titulo="Cuentas creadas"
              valor={String(cuentas)}
              nota={`de ${fichas ?? 0} socios`}
            />
            <Dato
              titulo="Con ficha vinculada"
              valor={String(vinculadas ?? 0)}
              nota="pueden usarlo todo"
            />
            <Dato
              titulo="Han entrado alguna vez"
              valor={String(hanEntradoAlguna)}
              nota={porcentajeDelClub(hanEntradoAlguna, vinculadas ?? 0) + " de las cuentas"}
            />
            <Dato
              titulo="Avisos activados"
              valor={String(dispositivos ?? 0)}
              nota="dispositivos"
            />
          </div>

          {/* QUIÉN HA ENTRADO HOY, con nombre. Va en este bloque y no en el del periodo
              porque es siempre de hoy, como el resto de la foto de arriba: con el
              selector en "mes" seguiría diciendo lo de hoy y ahí confundiría. */}
          <Tarjeta compacta>
            <p className="text-xs font-semibold uppercase tracking-wide text-tinta-suave">
              Hoy han entrado ({hoyHanEntrado.length})
            </p>
            {hoyHanEntrado.length === 0 ? (
              <p className="mt-1 text-sm text-tinta-suave">Todavía nadie.</p>
            ) : (
              <p className="mt-1 break-words text-sm text-tinta">
                {hoyHanEntrado
                  .map((p) => (p.visitas > 1 ? `${p.nombre} (${p.visitas})` : p.nombre))
                  .join(" · ")}
              </p>
            )}
            <p className="mt-1.5 text-xs text-tinta-suave">
              Entre paréntesis, las veces que ha entrado (una visita cada 5 h como
              máximo). No se guarda a qué hora ni qué pantallas ha visto.
            </p>
          </Tarjeta>
        </section>

        {/* ---- 2. EL PERIODO EN CURSO, en grande ---- */}
        <section className="space-y-2">
          {/* EN MÓVIL, EL TÍTULO ARRIBA Y LAS PESTAÑAS EN SU PROPIA FILA, mismo patrón
              que la cabecera de /club/partidas. Con `justify-between` en una sola fila,
              los tres botones se repartían los 196 px que sobraban al lado del título:
              59 px cada uno, de los que 24 se los come el relleno, así que "Semana"
              pedía 66 y solo tenía 59 — y como las pastillas llevan `whitespace-nowrap`
              a propósito (para no partir el texto en dos líneas), lo que sobraba se
              pintaba FUERA de la pastilla. Medido en un Redmi 9 Pro: 393 px de ancho.
              Con la fila entera para ellas, cada pastilla pasa de 59 a ~120 px. */}
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <h2 className="px-1 text-sm font-semibold uppercase tracking-wide text-tinta-suave">
              {periodo === "dia" ? "Hoy" : periodo === "semana" ? "Esta semana" : "Este mes"}
            </h2>
            <Pestanas>
              {/* "Por día" apunta a la URL LIMPIA, que ya significa día por
                  defecto: así el mismo estado tiene siempre la misma dirección. */}
              <Pestana href="/club/admin/uso" activa={periodo === "dia"}>
                Día
              </Pestana>
              <Pestana href="/club/admin/uso?periodo=semana" activa={periodo === "semana"}>
                Semana
              </Pestana>
              <Pestana href="/club/admin/uso?periodo=mes" activa={periodo === "mes"}>
                Mes
              </Pestana>
            </Pestanas>
          </div>

          {actual && (
            <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-3">
              <Dato
                titulo="Socios activos"
                valor={String(actual.activos)}
                nota={porcentajeDelClub(actual.activos, vinculadas ?? 0) + " de las cuentas"}
              />
              <Dato
                titulo="Nuevos"
                valor={actual.nuevos > 0 ? `+${actual.nuevos}` : "0"}
                nota="entran por primera vez"
              />
              {/* ENTRAN AL DÍA y "socios activos" son dos preguntas distintas: en
                  una semana pueden entrar 10 socios distintos siendo 2 al día. La
                  primera mide alcance; esta, el pulso diario. */}
              <Dato
                titulo="Entran al día"
                valor={conUnDecimal(actual.activosPorDia)}
                nota="de media"
              />
              <Dato
                titulo="Tiempo por socio"
                valor={tiempoPorSocio(actual.latidos, actual.activos)}
                nota={`${tiempoDeUso(actual.latidos)} en total`}
              />
              {/* Se divide entre los días QUE LLEVA el periodo, no entre 7 o 30 fijos:
                  la semana en curso puede llevar dos días, y con el divisor fijo la
                  media salía hasta tres veces más baja de lo que era — justo en la
                  columna con la que se compara contra las semanas ya cerradas. */}
              <Dato
                titulo="Conectados a la vez"
                valor={mediaConectados(actual.latidos, actual.dias)}
                nota="de media"
              />
              {/* EL ASISTENTE (migración 0044). Los mensajes solos engañan —cuarenta
                  pueden ser el club entero o una persona—, así que el dato que decide
                  va debajo: cuántos socios distintos lo han usado. */}
              <Dato
                titulo="Preguntas a la IA"
                valor={String(actual.mensajesIa)}
                nota={
                  actual.sociosIa === 1 ? "1 socio" : `${actual.sociosIa} socios`
                }
              />
            </div>
          )}
        </section>

        {/* ---- 3. LA TABLA, para comparar periodos ---- */}
        {grupos.length === 0 ? (
          <Tarjeta>
            <EstadoVacio
              icono="📊"
              titulo="Todavía no hay datos"
              detalle="Los contadores se llenan con el uso; los días anteriores a estrenarlos van a cero."
            />
          </Tarjeta>
        ) : (
          <section className="space-y-2">
            <h2 className="px-1 text-sm font-semibold uppercase tracking-wide text-tinta-suave">
              {ventana.titulo}
            </h2>
            <div className="overflow-hidden rounded-2xl border border-borde bg-tarjeta">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    {/* DOS FILAS DE CABECERA: "Gente" y "Actividad" son dos cosas
                        distintas, y nueve columnas seguidas sin agrupar no se leen. */}
                    <tr className="border-b border-borde text-[11px] uppercase tracking-wide text-tinta-suave">
                      <th className="px-3 pt-2" />
                      <th className="px-3 pt-2 text-center font-semibold" colSpan={4}>
                        Gente
                      </th>
                      <th
                        className="border-l border-borde px-3 pt-2 text-center font-semibold"
                        colSpan={6}
                      >
                        Actividad
                      </th>
                    </tr>
                    <tr className="border-b border-borde text-xs text-tinta-suave">
                      <th className="px-3 pb-2 text-left font-medium">Periodo</th>
                      <th className="px-3 pb-2 text-right font-medium">Activos</th>
                      <th className="px-3 pb-2 text-right font-medium">Nuevos</th>
                      <th className="px-3 pb-2 text-right font-medium">Visitas</th>
                      <th className="px-3 pb-2 text-right font-medium">Tiempo</th>
                      <th className="border-l border-borde px-3 pb-2 text-right font-medium" title="Partidas en vivo">
                        En vivo
                      </th>
                      <th className="px-3 pb-2 text-right font-medium">Retos</th>
                      <th className="px-3 pb-2 text-right font-medium" title="Partidas subidas al repositorio">
                        Subidas
                      </th>
                      <th className="px-3 pb-2 text-right font-medium">Chat</th>
                      <th className="px-3 pb-2 text-right font-medium" title="Preguntas al asistente de IA">
                        IA
                      </th>
                      <th className="px-3 pb-2 text-right font-medium" title="Avisos generados / push entregados">
                        Avisos
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-borde">
                    {grupos.map((g) => (
                      <tr key={g.clave} className="text-tinta">
                        <td className="whitespace-nowrap px-3 py-1.5 text-tinta-suave">
                          {etiqueta(g.clave, periodo)}
                        </td>
                        <Num v={g.activos} />
                        <Num v={g.nuevos} />
                        <Num v={g.visitas} />
                        <td className="whitespace-nowrap px-3 py-1.5 text-right tabular-nums">
                          {g.latidos === 0 ? (
                            <span className="text-tinta-suave">—</span>
                          ) : (
                            tiempoDeUso(g.latidos)
                          )}
                        </td>
                        <td className="border-l border-borde px-3 py-1.5 text-right tabular-nums">
                          {g.partidasVivo === 0 ? (
                            <span className="text-tinta-suave">—</span>
                          ) : (
                            g.partidasVivo
                          )}
                        </td>
                        <Num v={g.retos} />
                        <Num v={g.partidasSubidas} />
                        <Num v={g.mensajesChat} />
                        <Num v={g.mensajesIa} />
                        <td className="whitespace-nowrap px-3 py-1.5 text-right tabular-nums">
                          {g.avisos === 0 ? (
                            <span className="text-tinta-suave">—</span>
                          ) : (
                            `${g.avisos} / ${g.pushEntregados}`
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}

        <p className="px-1 text-xs text-tinta-suave">
          Una <b className="font-semibold">visita</b> es entrar en la app, y de cada
          socio se cuenta como mucho una cada cinco horas: recargar la pantalla no
          infla el número. El <b className="font-semibold">tiempo</b> sale del latido
          de la app (cada 5 min con la pestaña delante), así que los días anteriores a
          estrenarlo van a cero. <b className="font-semibold">En línea ahora</b> no se
          guarda en ningún sitio —dura lo que dura una pestaña abierta—, y por eso no
          está en la tabla: de ayer no se puede saber.{" "}
          <b className="font-semibold">Entran al día</b> es la media de socios distintos
          por día, contando también los días en que no entró nadie. De cada socio solo
          se guarda «entró tal día»: sin horas ni pantallas.
        </p>
      </Contenedor>
    </main>
  );
}

function Num({ v }: { v: number }) {
  return (
    <td className="px-3 py-1.5 text-right tabular-nums">
      {v === 0 ? <span className="text-tinta-suave">—</span> : v}
    </td>
  );
}
