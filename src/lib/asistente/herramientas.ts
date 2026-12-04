import type { SupabaseClient } from "@supabase/supabase-js";
import { filtroBusqueda, marcadorDesdeBlancas } from "@/lib/partidas/buscar";
import { alcanza, type Rango } from "./rangos";
import { nombreDeFila } from "@/lib/club/nombre-socio";
import { calcularMarcador, marcadorPreferido, type MarcadorPreferidoResultado } from "@/lib/marcador";
import { formatearFechaMadrid } from "@/lib/fecha-madrid";
import { normalizaNombre } from "@/lib/import/facv-calendario";
import { equipoVisiblePorId } from "@/lib/club/equipos-de-prueba";
import { equiposDePruebaPara } from "@/lib/club/equipos-de-prueba-bd";

/**
 * Lo que el asistente puede consultar de la base.
 *
 * REGLA DE ORO: TODO va con el cliente de la SESIÓN del socio, nunca con la clave
 * de servicio. Así las mismas políticas de RLS que protegen las pantallas protegen
 * al asistente, y no hay forma de que le cuente a un socio algo que no vería
 * entrando él. Un asistente con clave de servicio sería una puerta trasera a toda
 * la base con una frase bien puesta.
 *
 * Todo es de LECTURA. El asistente no escribe nada: para inscribirse, publicar una
 * convocatoria o cambiar un dato están las pantallas, que ya validan permisos.
 */

type Cliente = SupabaseClient;

/**
 * Declaración tal como la espera Gemini, y NADA MÁS.
 *
 * El tipo está separado del de abajo porque la API **rechaza la petición entera con
 * un 400** si le llega un campo que no conoce: mandarle nuestro `rango` dentro de la
 * declaración dejaba al asistente sin contestar. Se filtra por rango aquí dentro y
 * se manda solo lo que la API entiende.
 */
export type Declaracion = {
  name: string;
  description: string;
  parameters: {
    type: "object";
    properties: Record<string, { type: string; description: string }>;
    required?: string[];
  };
};

/** Lo que se guarda aquí: la declaración más el rango mínimo para usarla. */
export type Herramienta = Declaracion & { rango: Rango };

/** Techo duro de filas por consulta. Meter 46 filas en la conversación por cada
 *  pregunta gasta la cuota gratuita a lo tonto. */
const TOPE = 15;

/**
 * Filas cuando no se pide un número.
 *
 * SEIS Y NO EL TECHO, y esto salió de verlo en producción: a "¿qué torneos hay
 * pronto?" contestó con quince, uno por línea, y eso en un chat es un muro que
 * nadie lee. Si el socio quiere la lista entera, el modelo pide más.
 */
const POR_DEFECTO = 6;

function limite(args: Record<string, unknown>): number {
  const n = Number(args.limite);
  return Number.isFinite(n) && n > 0 ? Math.min(n, TOPE) : POR_DEFECTO;
}

export const HERRAMIENTAS: Herramienta[] = [
  {
    name: "orden_de_fuerza",
    rango: "jugador",
    description:
      "Orden de fuerza oficial de la FACV para la temporada en curso: número de orden, nombre y ELO oficial de cada socio. Es el que manda en las convocatorias del Interclubs. Úsalo para saber quién es más fuerte, en qué tablero juega alguien o cuál es el ELO de un socio.",
    parameters: {
      type: "object",
      properties: {
        nombre: {
          type: "string",
          description: "Parte del nombre de un socio, para buscarlo. Si se omite, devuelve los primeros del orden.",
        },
        limite: { type: "number", description: "Cuántas filas como máximo. Por defecto 6, que es lo que cabe en un chat; sube hasta 15 solo si te piden la lista entera." },
      },
    },
  },
  {
    name: "mi_ficha",
    rango: "jugador",
    description:
      "Los datos del propio socio con el que estás hablando: su número de orden, su ELO oficial y su equipo. Úsalo cuando pregunte por 'mi' algo.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "calendario_interclubs",
    rango: "jugador",
    description:
      "Jornadas del Interclubs de los equipos del club en la temporada en curso, en dos listas: 'proximas' (de la más cercana a la más lejana) y 'jugadas' (de la más reciente a la más antigua). Cada una con equipo, ronda, rival, si se juega en casa, fecha y hora (ya en hora de Madrid), estado y marcador. El marcador va SIEMPRE con el resultado del club primero ('4½ – 3½' = el club hizo 4½); si 'marcadorIncompleto' es true, faltan tableros por anotar y hay que decirlo. Úsalo para la próxima jornada, el calendario o cómo fue un encuentro.",
    parameters: {
      type: "object",
      properties: {
        solo_proximas: {
          type: "boolean",
          description: "true para devolver solo las que aún no se han jugado.",
        },
        equipo: {
          type: "string",
          description: "Solo las de un equipo: su letra ('A', 'B', 'C') o su nombre. Sin esto, las de todos.",
        },
        limite: { type: "number", description: "Cuántas jornadas como máximo en cada lista. Por defecto 6; sube hasta 15 solo si te piden el calendario entero." },
      },
    },
  },
  {
    name: "proximos_torneos",
    rango: "jugador",
    description:
      "Torneos de fuera del club (calendario de la FACV y los que añade el club) que todavía no se han jugado: nombre, fechas, lugar y ritmo. Úsalo para saber a qué se puede ir a jugar.",
    parameters: {
      type: "object",
      properties: {
        limite: { type: "number", description: "Cuántos torneos como máximo. Por defecto 6, que es lo que cabe en un chat; sube hasta 15 solo si te piden la lista entera." },
      },
    },
  },
  {
    name: "buscar_partidas",
    rango: "jugador",
    description:
      "Repositorio de partidas del club: las que los socios han subido, con fecha, colores, resultado, torneo y apertura. Busca por el nombre de un socio o de un rival. Úsalo siempre que pregunten por las partidas de alguien; NO digas que no tienes partidas sin haberlo consultado antes.",
    parameters: {
      type: "object",
      properties: {
        nombre: {
          type: "string",
          description:
            "Parte del nombre de un socio o de un rival. Si se omite, devuelve las últimas partidas subidas al club.",
        },
        limite: { type: "number", description: "Cuántas partidas como máximo. Por defecto 6; sube hasta 15 solo si te piden la lista entera." },
      },
    },
  },
  // AQUÍ ESTABA `ranking_del_club` (ELO interno). Fuera desde el 2026-08-13: el ELO
  // del club se apagó para no confundirlo con el de la FACV, y la herramienta era la
  // vía por la que el asistente lo habría seguido contando —la más peligrosa de todas,
  // porque el socio no la busca: se la encuentra en una respuesta—. Lo que el modelo
  // no ve, no lo puede llamar ni mencionar (ver `declaracionesPara`). El motivo entero
  // y cómo volver a encenderlo, en `jugar/torneos/ranking/page.tsx`.
  {
    name: "solicitudes_de_alta",
    rango: "junta",
    description:
      "Solicitudes de vinculación pendientes: socios que se han creado cuenta y esperan que se les apruebe la ficha. Solo para junta y administración.",
    parameters: {
      type: "object",
      properties: {
        limite: { type: "number", description: "Cuántas como máximo. Por defecto 6." },
      },
    },
  },
];

/** Las que se le enseñan al modelo según quién pregunta, ya sin el `rango`, que la
 *  API no admite. */
export function declaracionesPara(rango: Rango): Declaracion[] {
  return HERRAMIENTAS.filter((h) => alcanza(rango, h.rango)).map((h) => ({
    name: h.name,
    description: h.description,
    parameters: h.parameters,
  }));
}

/**
 * Las jornadas en dos listas, en el orden en que se cuentan (Interclubs 2027, punto 15):
 * las próximas de la más cercana a la más lejana y las ya empezadas de la MÁS RECIENTE
 * a la más antigua. Antes salían todas por fecha con un límite de 6, y a "¿cómo quedó
 * el B el sábado?" el asistente solo tenía las seis primeras de la temporada.
 *
 * Una jornada sin fecha no se puede colocar: va con las próximas, al final.
 */
export function repartirJornadas<T extends { fechaHora: string | null }>(
  jornadas: T[],
  ahora: Date
): { proximas: T[]; pasadas: T[] } {
  const instante = (j: T) => (j.fechaHora ? new Date(j.fechaHora).getTime() : Number.POSITIVE_INFINITY);
  const ya = ahora.getTime();
  const proximas = jornadas.filter((j) => instante(j) >= ya).sort((a, b) => instante(a) - instante(b));
  const pasadas = jornadas.filter((j) => instante(j) < ya).sort((a, b) => instante(b) - instante(a));
  return { proximas, pasadas };
}

/** "A", "B" o "C" del nombre de un equipo; el que no lleva letra es el A. */
function letraDeEquipo(nombre: string): "a" | "b" | "c" {
  const n = normalizaNombre(nombre);
  if (n.endsWith(" b")) return "b";
  if (n.endsWith(" c")) return "c";
  return "a";
}

/**
 * Los equipos que encajan con lo que pide el socio: por la letra ("B", "equipo b",
 * "Fomento de Gandia C") o, si no acaba en letra suelta, por el nombre. El A no lleva
 * letra en su nombre (es el del club a secas), por eso la letra se mira aparte.
 */
export function equiposQueCoinciden<T extends { nombre: string }>(equipos: T[], texto: string): T[] {
  const t = normalizaNombre(texto);
  if (!t) return equipos;
  const letra = /(?:^|\s)([abc])$/.exec(t)?.[1];
  if (letra) return equipos.filter((e) => letraDeEquipo(e.nombre) === letra);
  return equipos.filter((e) => normalizaNombre(e.nombre).includes(t));
}

/** Fecha y hora por separado, en hora de Madrid: "sábado, 9 de enero de 2027" y "17:00". */
export function textoFechaMadrid(fechaHora: string | null): { fecha: string | null; hora: string | null } {
  if (!fechaHora || Number.isNaN(new Date(fechaHora).getTime())) return { fecha: null, hora: null };
  return {
    fecha: formatearFechaMadrid(fechaHora, { weekday: "long", day: "numeric", month: "long", year: "numeric" }),
    hora: formatearFechaMadrid(fechaHora, { hour: "2-digit", minute: "2-digit" }),
  };
}

type JornadaLeida = {
  id: string;
  marcador_propio: number | null;
  marcador_rival: number | null;
};

/**
 * El marcador de cada jornada con la MISMA precedencia que las pantallas
 * (`marcadorPreferido`): tableros del capitán completos, acta completa, y si no lo que
 * haya marcado como parcial. Mismas consultas que `/club/equipos/[id]`, con el cliente
 * de la sesión. Si una de ellas falla, esa fuente se da por vacía y responde la
 * siguiente: el asistente solo lee.
 */
async function marcadoresDeJornadas(
  supabase: Cliente,
  jornadas: JornadaLeida[]
): Promise<Map<string, MarcadorPreferidoResultado | null>> {
  const ids = jornadas.map((j) => j.id);
  const resultado = new Map<string, MarcadorPreferidoResultado | null>();
  if (ids.length === 0) return resultado;

  const [{ data: convocatorias }, { data: filasActa }] = await Promise.all([
    supabase.from("lineups").select("match_id, lineup_boards(id)").eq("estado", "publicada").in("match_id", ids),
    supabase.from("match_boards").select("match_id, resultado").in("match_id", ids),
  ]);
  const tablerosPorJornada = new Map<string, string[]>(
    (convocatorias ?? []).map((l) => [
      l.match_id as string,
      ((l.lineup_boards ?? []) as unknown as { id: string }[]).map((b) => b.id),
    ])
  );
  const idsTablero = [...tablerosPorJornada.values()].flat();
  const { data: resultadosTablero } = idsTablero.length > 0
    ? await supabase.from("board_results").select("lineup_board_id, resultado").in("lineup_board_id", idsTablero)
    : { data: [] };
  const resultadoPorTablero = new Map(
    (resultadosTablero ?? []).map((r) => [r.lineup_board_id as string, Number(r.resultado)])
  );

  for (const j of jornadas) {
    const tableros = tablerosPorJornada.get(j.id) ?? [];
    const acta = (filasActa ?? []).filter((f) => f.match_id === j.id);
    resultado.set(
      j.id,
      marcadorPreferido({
        boardsMarcador:
          tableros.length > 0
            ? calcularMarcador(
                tableros.map((id) => resultadoPorTablero.get(id)).filter((r): r is number => r !== undefined),
                tableros.length
              )
            : null,
        actaMarcador: calcularMarcador(
          acta.filter((f) => f.resultado !== null).map((f) => Number(f.resultado)),
          acta.length
        ),
        marcadorPropio: j.marcador_propio,
        marcadorRival: j.marcador_rival,
      })
    );
  }
  return resultado;
}

/** Nombre de la temporada activa y su id, que hace falta para casi todo. */
async function temporadaActiva(supabase: Cliente) {
  const { data } = await supabase
    .from("seasons")
    .select("id, nombre")
    .eq("activa", true)
    .maybeSingle();
  return data as { id: string; nombre: string } | null;
}

/**
 * Ejecuta una herramienta y devuelve datos planos, ya en castellano.
 *
 * Se devuelven NOMBRES DE CAMPO EN CASTELLANO y no las columnas de la base: el
 * modelo se los va a leer al socio, y `marcador_propio` en una respuesta queda
 * como lo que es, una fuga de la base de datos.
 */
export async function ejecutar(
  nombre: string,
  args: Record<string, unknown>,
  supabase: Cliente,
  playerId: string | null,
  rango: Rango,
  /** Si quien pregunta ve los equipos y las fichas de prueba (`veEquiposDePrueba`):
   *  admins y fichas de prueba. Al resto, el asistente no le cuenta nada del ensayo. */
  veDePrueba = false
): Promise<unknown> {
  // SE VUELVE A COMPROBAR AQUÍ, aunque las herramientas ya se filtren antes de
  // enseñárselas al modelo: una lista que se filtra en un sitio y se obedece en
  // otro se acaba desincronizando, y el día que pase no puede colarse nada.
  const declarada = HERRAMIENTAS.find((h) => h.name === nombre);
  if (declarada && !alcanza(rango, declarada.rango)) {
    return { error: "Eso no le corresponde a esta persona. No se lo cuentes." };
  }

  switch (nombre) {
    case "solicitudes_de_alta": {
      const { data, error } = await supabase
        .from("link_requests")
        .select("created_at, players(nombre, apodo)")
        .eq("status", "pendiente")
        .order("created_at")
        .limit(limite(args));
      if (error) return { error: "No se han podido leer las solicitudes." };
      return {
        solicitudes: (data ?? []).map((s) => ({
          ficha: nombreDeFila(s.players),
          pedidaEl: s.created_at,
        })),
      };
    }

    case "orden_de_fuerza": {
      const season = await temporadaActiva(supabase);
      if (!season) return { error: "No hay ninguna temporada activa." };
      let consulta = supabase
        .from("force_order")
        // `!inner` PARA PODER FILTRAR POR LA TABLA INCRUSTADA: sin él, `players.activo`
        // no filtra nada y las bajas seguirían contándose.
        .select("numero, bis_index, elo_oficial, players!inner(nombre, apodo, de_prueba)")
        .eq("players.activo", true)
        .eq("season_id", season.id)
        .order("numero")
        .order("bis_index")
        .limit(limite(args));
      // Las fichas de prueba (0040 y las del ensayo) solo para quien ve las pruebas.
      if (!veDePrueba) consulta = consulta.eq("players.de_prueba", false);
      const buscado = typeof args.nombre === "string" ? args.nombre.trim() : "";
      if (buscado) {
        // Se filtra por la tabla incrustada, que aquí SÍ se puede porque no va
        // dentro de un `or()` — ese es el caso que rompía la búsqueda de partidas.
        consulta = consulta.ilike("players.nombre", `%${buscado}%`).not("players", "is", null);
      }
      const { data, error } = await consulta;
      if (error) return { error: "No se ha podido leer el orden de fuerza." };
      return {
        temporada: season.nombre,
        jugadores: (data ?? []).map((f) => ({
          numero: f.bis_index > 0 ? `${f.numero} bis` : String(f.numero),
          nombre: nombreDeFila(f.players),
          elo: f.elo_oficial ?? null,
        })),
      };
    }

    case "mi_ficha": {
      if (!playerId) {
        return { aviso: "Esta persona todavía no tiene ficha del club aprobada." };
      }
      const season = await temporadaActiva(supabase);
      const [{ data: ficha }, { data: orden }] = await Promise.all([
        supabase.from("players").select("nombre").eq("id", playerId).maybeSingle(),
        season
          ? supabase
              .from("force_order")
              .select("numero, bis_index, elo_oficial")
              .eq("season_id", season.id)
              .eq("player_id", playerId)
              .maybeSingle()
          : Promise.resolve({ data: null }),
      ]);
      return {
        nombre: ficha?.nombre ?? null,
        temporada: season?.nombre ?? null,
        numeroDeOrden: orden
          ? orden.bis_index > 0
            ? `${orden.numero} bis`
            : String(orden.numero)
          : null,
        eloOficial: orden?.elo_oficial ?? null,
      };
    }

    case "calendario_interclubs": {
      const season = await temporadaActiva(supabase);
      if (!season) return { error: "No hay ninguna temporada activa." };
      // Sin el equipo del ensayo (0055) para quien no ve las pruebas; si no se sabe
      // cuáles son, sin ninguno (ver `equipoVisiblePorId`).
      const [{ data: leidos }, equiposDePrueba] = await Promise.all([
        supabase.from("teams").select("id, nombre").eq("season_id", season.id),
        equiposDePruebaPara(supabase, veDePrueba),
      ]);
      const todos = (leidos ?? []).filter((e) => equipoVisiblePorId(e.id, equiposDePrueba, veDePrueba));
      const buscado = typeof args.equipo === "string" ? args.equipo.trim() : "";
      const equipos = buscado ? equiposQueCoinciden(todos ?? [], buscado) : (todos ?? []);
      if (buscado && equipos.length === 0) {
        return {
          error: `No hay ningún equipo que encaje con "${buscado}" esta temporada.`,
          equipos: (todos ?? []).map((e) => e.nombre),
        };
      }
      const ids = equipos.map((e) => e.id);
      if (ids.length === 0) return { temporada: season.nombre, proximas: [], jugadas: [] };
      const porEquipo = new Map(equipos.map((e) => [e.id, e.nombre]));

      // Se traen TODAS las de la temporada (tres equipos por once rondas, como mucho
      // unas 35 filas) y se ordenan y cortan aquí: el orden de las jugadas es al revés
      // que el de las próximas, y eso no cabe en un solo `order` de la consulta.
      const { data, error } = await supabase
        .from("matches")
        .select("id, team_id, ronda, rival, es_local, fecha_hora, estado, marcador_propio, marcador_rival")
        .in("team_id", ids);
      if (error) return { error: "No se ha podido leer el calendario." };

      const ahora = new Date();
      const n = limite(args);
      const { proximas, pasadas } = repartirJornadas(
        (data ?? []).map((j) => ({ ...j, fechaHora: j.fecha_hora as string | null })),
        ahora
      );
      const proximasCortadas = proximas.slice(0, n);
      const pasadasCortadas = args.solo_proximas === true ? [] : pasadas.slice(0, n);
      const marcadores = await marcadoresDeJornadas(supabase, [...proximasCortadas, ...pasadasCortadas]);

      const paraLeer = (j: (typeof proximas)[number], yaEmpezada: boolean) => {
        const marcador = marcadores.get(j.id) ?? null;
        return {
          equipo: porEquipo.get(j.team_id) ?? "—",
          ronda: j.ronda,
          rival: j.rival,
          donde: j.es_local ? "en casa" : "fuera",
          ...textoFechaMadrid(j.fechaHora),
          estado:
            j.estado === "jugado" ? "jugada" : yaEmpezada ? "jugada, sin resultado todavía" : "por jugar",
          marcador: marcador?.texto ?? null,
          ...(marcador?.parcial ? { marcadorIncompleto: true } : {}),
        };
      };
      return {
        temporada: season.nombre,
        proximas: proximasCortadas.map((j) => paraLeer(j, false)),
        ...(args.solo_proximas === true ? {} : { jugadas: pasadasCortadas.map((j) => paraLeer(j, true)) }),
      };
    }

    case "proximos_torneos": {
      const hoy = new Date().toISOString().slice(0, 10);
      const { data, error } = await supabase
        .from("tournaments")
        .select("nombre, fecha_inicio, fecha_fin, lugar, hora, ritmo")
        .gte("fecha_inicio", hoy)
        .order("fecha_inicio")
        .limit(limite(args));
      if (error) return { error: "No se ha podido leer el calendario de torneos." };
      return {
        torneos: (data ?? []).map((t) => ({
          nombre: t.nombre,
          empieza: t.fecha_inicio,
          acaba: t.fecha_fin,
          lugar: t.lugar,
          hora: t.hora,
          ritmo: t.ritmo,
        })),
      };
    }

    case "buscar_partidas": {
      const buscado = typeof args.nombre === "string" ? args.nombre.trim() : "";
      let consulta = supabase
        .from("games")
        .select(
          "fecha, ronda, rival_nombre, mi_elo, rival_elo, color, resultado, apertura, pgn, torneo_texto, players!games_player_id_fkey(nombre, apodo), tournaments(nombre)"
        )
        .order("fecha", { ascending: false })
        .limit(limite(args));

      if (buscado) {
        // Los socios que cuadran se resuelven APARTE, y luego se filtra por
        // `player_id`. Filtrar por la tabla incrustada dentro de un `or()` es lo que
        // rompía la búsqueda de la pantalla: ver `src/lib/partidas/buscar.ts`.
        const { data: socios } = await supabase
          .from("players")
          .select("id")
          .ilike("nombre", `%${buscado}%`);
        consulta = consulta.or(
          filtroBusqueda(buscado, (socios ?? []).map((s) => s.id as string))
        );
      }

      const { data, error } = await consulta;
      if (error) return { error: "No se ha podido leer el repositorio de partidas." };
      if ((data ?? []).length === 0) {
        return {
          partidas: [],
          aviso: buscado
            ? `Nadie ha subido todavía ninguna partida que cuadre con "${buscado}".`
            : "Todavía no hay ninguna partida subida al club.",
        };
      }
      return {
        partidas: (data ?? []).map((g) => {
          const duenio =
            nombreDeFila(g.players);
          const conBlancas = g.color === "blancas";
          return {
            fecha: g.fecha,
            blancas: conBlancas ? duenio : g.rival_nombre,
            negras: conBlancas ? g.rival_nombre : duenio,
            // Desde las blancas, que es como se lee un resultado.
            resultado: marcadorDesdeBlancas(
              g.resultado as "1" | "0.5" | "0",
              g.color as "blancas" | "negras"
            ),
            torneo:
              (g.tournaments as unknown as { nombre: string } | null)?.nombre ??
              g.torneo_texto,
            ronda: g.ronda,
            apertura: g.apertura,
            tieneJugadas: Boolean(g.pgn),
          };
        }),
      };
    }

    // El `case "ranking_del_club"` se fue con su declaración (ver arriba). No hace
    // falta dejar uno que conteste "apagado": sin declaración el modelo no puede
    // pedirlo, y si algún día llegara igual, cae en el `default` de este switch.

    default:
      return { error: `No existe ninguna herramienta llamada ${nombre}.` };
  }
}
