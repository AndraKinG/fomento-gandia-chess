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
import { Pestanas, Pestana } from "@/components/ui/Pestanas";
import { FormularioPropuesta } from "@/components/club/noticias/FormularioPropuesta";
import { EditorNoticia } from "@/components/club/noticias/EditorNoticia";
import { ListaNoticias, type ItemLista } from "@/components/club/noticias/ListaNoticias";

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

const REDACCION = { ia: "IA", plantilla: "Plantilla", persona: "socio" } as const;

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
  redactado_por: "ia" | "plantilla" | "persona" | null;
};

const COLUMNAS =
  "id, slug, estado, origen, titulo, entradilla, cuerpo, imagen_ruta, propuesta_por, created_at, publicada_en, redactado_por";

const FORMATO_FECHA: Intl.DateTimeFormatOptions = { day: "numeric", month: "long", year: "numeric" };

const POR_PAGINA = 10;

type Vista = "pendientes" | "publicadas" | "proponer";

// Estado vacío pequeño: en esta pantalla `EstadoVacio` se comía media pantalla por sección.
function Vacio({ children }: { children: React.ReactNode }) {
  return <p className="py-2 text-sm text-tinta-suave">{children}</p>;
}

export default async function NoticiasPage({
  searchParams,
}: {
  searchParams: Promise<{ vista?: string; pagina?: string }>;
}) {
  const sesion = await sesionActual();
  if (!sesion) redirect("/login");

  const sp = await searchParams;
  // Quien no es junta solo tiene "proponer": se ignora lo que venga en la URL.
  const vista: Vista = !sesion.esJunta
    ? "proponer"
    : sp.vista === "publicadas" || sp.vista === "proponer"
      ? sp.vista
      : "pendientes";
  const pagina = Math.max(1, Math.min(50, Number.parseInt(sp.pagina ?? "1", 10) || 1));

  let misPropuestas: FilaNoticia[] = [];
  if (vista === "proponer") {
    // Lo propio se lee con la sesión del socio (la RLS ya deja ver solo lo suyo).
    const supabase = await createServerSupabase();
    const { data: propias } = await supabase
      .from("noticias")
      .select(COLUMNAS)
      .eq("propuesta_por", sesion.userId)
      .order("created_at", { ascending: false })
      .limit(20);
    misPropuestas = (propias ?? []) as FilaNoticia[];
  }

  let borradores: FilaNoticia[] = [];
  let publicadas: FilaNoticia[] = [];
  let hayMas = false;
  let totalPendientes = 0;
  const datosOrigen = new Map<string, unknown>();
  const quienPropuso = new Map<string, string>();

  if (sesion.esJunta) {
    // Lo de la junta, con el cliente de servicio tras comprobar el rango.
    const admin = createAdminClient();
    if (vista === "pendientes") {
      const { data: b } = await admin
        .from("noticias")
        .select(COLUMNAS)
        .eq("estado", "borrador")
        .order("created_at", { ascending: false });
      borradores = (b ?? []) as FilaNoticia[];
      totalPendientes = borradores.length;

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
    } else {
      // Fuera de esa pestaña solo hace falta el número de la etiqueta.
      const { count } = await admin
        .from("noticias")
        .select("id", { count: "exact", head: true })
        .eq("estado", "borrador");
      totalPendientes = count ?? 0;
    }
    if (vista === "publicadas") {
      // `range` es inclusivo: se pide UNA de más para saber si hay "Ver más" sin contar aparte.
      const { data: p } = await admin
        .from("noticias")
        .select(COLUMNAS)
        .eq("estado", "publicada")
        .order("publicada_en", { ascending: false })
        .range(0, pagina * POR_PAGINA);
      const todas = (p ?? []) as FilaNoticia[];
      hayMas = todas.length > pagina * POR_PAGINA;
      publicadas = todas.slice(0, pagina * POR_PAGINA);
    }
  }

  const itemsBorradores: ItemLista[] = borradores.map((n) => {
    const propone = n.propuesta_por ? quienPropuso.get(n.propuesta_por) : undefined;
    const partes = [
      ETIQUETA_ORIGEN[n.origen],
      formatearFechaMadrid(n.created_at, FORMATO_FECHA),
      // "socio" sobra cuando ya pone quién la propuso: sería decir lo mismo dos veces.
      n.redactado_por && !(n.redactado_por === "persona" && propone)
        ? REDACCION[n.redactado_por]
        : null,
      propone ? `propone ${propone}` : null,
    ].filter(Boolean);
    return {
      id: n.id,
      titulo: n.titulo,
      detalle: partes.join(" · "),
      editor: (
        <EditorNoticia
          id={n.id}
          origen={n.origen}
          redactadoPor={n.redactado_por}
          imagenRuta={n.imagen_ruta}
          inicial={{ titulo: n.titulo, entradilla: n.entradilla, cuerpo: n.cuerpo }}
          datosOrigen={datosOrigen.get(n.id) ?? null}
        />
      ),
    };
  });

  const itemsPublicadas: ItemLista[] = publicadas.map((n) => ({
    id: n.id,
    titulo: n.titulo,
    detalle: `${ETIQUETA_ORIGEN[n.origen]} · ${formatearFechaMadrid(n.publicada_en, FORMATO_FECHA)}`,
    slug: n.slug,
    editor: (
      <EditorNoticia
        id={n.id}
        origen={n.origen}
        imagenRuta={n.imagen_ruta}
        inicial={{ titulo: n.titulo, entradilla: n.entradilla, cuerpo: n.cuerpo }}
        datosOrigen={null}
        publicada
      />
    ),
  }));

  return (
    <main className="min-h-dvh bg-fondo pb-10">
      <Cabecera titulo="Noticias del club" volverAtras />
      <Contenedor medida="lectura" className="space-y-5">
        {sesion.esJunta && (
          <Pestanas>
            <Pestana href="/club/noticias" activa={vista === "pendientes"}>
              Pendientes ({totalPendientes})
            </Pestana>
            <Pestana href="/club/noticias?vista=publicadas" activa={vista === "publicadas"}>
              Publicadas
            </Pestana>
            <Pestana href="/club/noticias?vista=proponer" activa={vista === "proponer"}>
              Proponer
            </Pestana>
          </Pestanas>
        )}

        {vista === "pendientes" && (
          <section aria-label="Pendientes de revisar">
            {itemsBorradores.length === 0 ? (
              <Vacio>Nada pendiente. Los borradores nuevos aparecerán aquí.</Vacio>
            ) : (
              <ListaNoticias items={itemsBorradores} verbo="Revisar" />
            )}
          </section>
        )}

        {vista === "publicadas" && (
          <section aria-label="Publicadas" className="space-y-3">
            {itemsPublicadas.length === 0 ? (
              <Vacio>Aún no hay noticias publicadas.</Vacio>
            ) : (
              <ListaNoticias items={itemsPublicadas} verbo="Editar" />
            )}
            {hayMas && (
              <Link
                href={`/club/noticias?vista=publicadas&pagina=${pagina + 1}`}
                scroll={false}
                className="block rounded-xl border border-borde bg-tarjeta px-3 py-2 text-center text-sm font-semibold text-tinta-suave hover:bg-tarjeta-suave"
              >
                Ver más
              </Link>
            )}
          </section>
        )}

        {vista === "proponer" && (
          <>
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
                <Vacio>Necesitas ficha del club: sin ficha no se pueden proponer noticias.</Vacio>
              )}
            </section>

            <section aria-labelledby="tuyas" className="space-y-3">
              <h2 id="tuyas" className="text-lg font-semibold text-tinta">
                Tus propuestas
              </h2>
              {misPropuestas.length === 0 ? (
                <Vacio>Aún no has propuesto nada.</Vacio>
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
          </>
        )}
      </Contenedor>
    </main>
  );
}
