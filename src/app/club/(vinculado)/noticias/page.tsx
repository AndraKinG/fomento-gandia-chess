import { redirect } from "next/navigation";
import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sesionActual } from "@/lib/auth/sesion";
import { formatearFechaMadrid } from "@/lib/fecha-madrid";
import { nombreDeFila } from "@/lib/club/nombre-socio";
import type { EstadoNoticia, Origen } from "@/lib/noticias/estados";
import { Cabecera } from "@/components/ui/Cabecera";
import { Contenedor } from "@/components/ui/Contenedor";
import { Tarjeta } from "@/components/ui/Tarjeta";
import { EstadoVacio } from "@/components/ui/EstadoVacio";
import { BotonAccion } from "@/components/ui/BotonAccion";
import { FormularioPropuesta } from "@/components/club/noticias/FormularioPropuesta";
import { EditorNoticia } from "@/components/club/noticias/EditorNoticia";
import { retirarNoticia } from "./actions";

const ETIQUETA_ESTADO: Record<EstadoNoticia, string> = {
  borrador: "Pendiente de revisar",
  publicada: "Publicada",
  descartada: "No publicada",
};

const ETIQUETA_ORIGEN: Record<Origen, string> = {
  interclubs: "Crónica de Interclubs",
  torneo_club: "Torneo del club",
  propuesta: "Propuesta de un socio",
};

type FilaNoticia = {
  id: string;
  slug: string | null;
  estado: EstadoNoticia;
  origen: Origen;
  titulo: string;
  entradilla: string;
  cuerpo: string;
  imagen_ruta: string | null;
  propuesta_por: string | null;
  created_at: string;
  publicada_en: string | null;
};

const COLUMNAS =
  "id, slug, estado, origen, titulo, entradilla, cuerpo, imagen_ruta, propuesta_por, created_at, publicada_en";

const FORMATO_FECHA: Intl.DateTimeFormatOptions = { day: "numeric", month: "long", year: "numeric" };

export default async function NoticiasPage() {
  const sesion = await sesionActual();
  if (!sesion) redirect("/login");

  // Lo propio se lee con la sesión del socio (la RLS ya deja ver solo lo suyo);
  // lo de la junta, con el cliente de servicio tras comprobar el rango.
  const supabase = await createServerSupabase();
  const { data: propias } = await supabase
    .from("noticias")
    .select(COLUMNAS)
    .eq("propuesta_por", sesion.userId)
    .order("created_at", { ascending: false })
    .limit(20);
  const misPropuestas = (propias ?? []) as FilaNoticia[];

  let borradores: FilaNoticia[] = [];
  let publicadas: FilaNoticia[] = [];
  const datosOrigen = new Map<string, unknown>();
  const quienPropuso = new Map<string, string>();

  if (sesion.esJunta) {
    const admin = createAdminClient();
    const [{ data: b }, { data: p }] = await Promise.all([
      admin
        .from("noticias")
        .select(COLUMNAS)
        .eq("estado", "borrador")
        .order("created_at", { ascending: false }),
      admin
        .from("noticias")
        .select(COLUMNAS)
        .eq("estado", "publicada")
        .order("publicada_en", { ascending: false })
        .limit(30),
    ]);
    borradores = (b ?? []) as FilaNoticia[];
    publicadas = (p ?? []) as FilaNoticia[];

    const ids = borradores.map((n) => n.id);
    const autores = [...new Set(borradores.map((n) => n.propuesta_por).filter((x): x is string => !!x))];
    const [{ data: origenes }, { data: perfiles }] = await Promise.all([
      ids.length
        ? admin.from("noticias_origen").select("noticia_id, datos").in("noticia_id", ids)
        : Promise.resolve({ data: [] as { noticia_id: string; datos: unknown }[] }),
      autores.length
        ? admin.from("profiles").select("id, players(nombre, apodo)").in("id", autores)
        : Promise.resolve({ data: [] as { id: string; players: unknown }[] }),
    ]);
    for (const o of origenes ?? []) datosOrigen.set(o.noticia_id, o.datos);
    for (const pf of perfiles ?? []) quienPropuso.set(pf.id, nombreDeFila(pf.players));
  }

  return (
    <main className="min-h-dvh bg-fondo pb-10">
      <Cabecera titulo="Noticias del club" volverAtras />
      <Contenedor medida="lectura" className="space-y-8">
        <section aria-labelledby="proponer" className="space-y-3">
          <h2 id="proponer" className="text-lg font-semibold text-tinta">
            Proponer una noticia
          </h2>
          <p className="text-sm text-tinta-suave">
            La junta la revisa antes de publicarla en la web del club, firmada por el club. Puedes
            proponer una al día.
          </p>
          {sesion.playerId ? (
            <Tarjeta>
              <FormularioPropuesta />
            </Tarjeta>
          ) : (
            <EstadoVacio titulo="Necesitas ficha del club" detalle="Sin ficha no se pueden proponer noticias." />
          )}
        </section>

        <section aria-labelledby="tuyas" className="space-y-3">
          <h2 id="tuyas" className="text-lg font-semibold text-tinta">
            Tus propuestas
          </h2>
          {misPropuestas.length === 0 ? (
            <EstadoVacio titulo="Aún no has propuesto nada" />
          ) : (
            <ul className="space-y-2">
              {misPropuestas.map((n) => (
                <li key={n.id}>
                  <Tarjeta compacta>
                    <p className="font-semibold text-tinta">{n.titulo}</p>
                    <p className="text-sm text-tinta-suave">
                      {ETIQUETA_ESTADO[n.estado]} · {formatearFechaMadrid(n.created_at, FORMATO_FECHA)}
                    </p>
                    {n.estado === "publicada" && n.slug && (
                      <Link href={`/noticias/${n.slug}`} className="text-sm text-acento-texto underline">
                        Ver en la web
                      </Link>
                    )}
                  </Tarjeta>
                </li>
              ))}
            </ul>
          )}
        </section>

        {sesion.esJunta && (
          <>
            <section aria-labelledby="pendientes" className="space-y-3">
              <h2 id="pendientes" className="text-lg font-semibold text-tinta">
                Pendientes de revisar ({borradores.length})
              </h2>
              {borradores.length === 0 ? (
                <EstadoVacio titulo="Nada pendiente" detalle="Los borradores nuevos aparecerán aquí." />
              ) : (
                <ul className="space-y-4">
                  {borradores.map((n) => (
                    <li key={n.id}>
                      <Tarjeta destacada className="space-y-3">
                        <p className="text-sm text-tinta-suave">
                          {ETIQUETA_ORIGEN[n.origen]} · creada el{" "}
                          {formatearFechaMadrid(n.created_at, FORMATO_FECHA)}
                          {n.propuesta_por && quienPropuso.get(n.propuesta_por)
                            ? ` · propone ${quienPropuso.get(n.propuesta_por)}`
                            : ""}
                        </p>
                        <EditorNoticia
                          id={n.id}
                          origen={n.origen}
                          imagenRuta={n.imagen_ruta}
                          inicial={{ titulo: n.titulo, entradilla: n.entradilla, cuerpo: n.cuerpo }}
                          datosOrigen={datosOrigen.get(n.id) ?? null}
                        />
                      </Tarjeta>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section aria-labelledby="publicadas" className="space-y-3">
              <h2 id="publicadas" className="text-lg font-semibold text-tinta">
                Publicadas
              </h2>
              {publicadas.length === 0 ? (
                <EstadoVacio titulo="Aún no hay noticias publicadas" />
              ) : (
                <ul className="space-y-2">
                  {publicadas.map((n) => {
                    async function retirar() {
                      "use server";
                      await retirarNoticia(n.id);
                    }
                    return (
                      <li key={n.id}>
                        <Tarjeta compacta className="flex flex-wrap items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-semibold text-tinta">{n.titulo}</p>
                            <p className="text-sm text-tinta-suave">
                              {formatearFechaMadrid(n.publicada_en, FORMATO_FECHA)}
                              {n.slug && (
                                <>
                                  {" · "}
                                  <Link href={`/noticias/${n.slug}`} className="text-acento-texto underline">
                                    Ver en la web
                                  </Link>
                                </>
                              )}
                            </p>
                          </div>
                          <form action={retirar}>
                            <BotonAccion variante="secundario" trabajando="Retirando…">
                              Retirar
                            </BotonAccion>
                          </form>
                        </Tarjeta>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </>
        )}
      </Contenedor>
    </main>
  );
}
