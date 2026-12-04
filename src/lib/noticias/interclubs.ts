import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { equipoVisiblePorId } from "@/lib/club/equipos-de-prueba";
import { leerEquiposDePrueba } from "@/lib/club/equipos-de-prueba-bd";
import { fechaMadrid } from "@/lib/fecha-madrid";
import { calcularMarcador, marcadorPreferido } from "@/lib/marcador";
import {
  claveInterclubs,
  hayAlgoQueContar,
  type DatosInterclubs,
  type EquipoCronica,
  type TableroCronica,
} from "./cronica";
import { nombrePublico, type Redaccion } from "./texto";
import { redactar } from "./redactar";
import { crearBorradorAutomatico } from "./guardar";

const DIAS_ATRAS = 7;

type FilaActa = {
  match_id: string;
  tablero: number;
  nuestro_nombre: string;
  nuestro_player_id: string | null;
  rival_nombre: string;
  resultado: number | string | null;
  incomparecencia: boolean | null;
};

function resultadoDeTablero(r: number | string | null): TableroCronica["resultado"] {
  if (r === null || r === undefined) return null;
  const n = Number(r);
  if (n === 1) return "1";
  if (n === 0.5) return "0.5";
  if (n === 0) return "0";
  return null;
}

/**
 * Una entrada por fecha de jornada (Madrid) de los últimos 7 días.
 *
 * NO se filtra por temporada activa, solo por la ventana de fechas: `matches`
 * solo contiene los encuentros de NUESTROS equipos, y así el script de prueba
 * puede mirar jornadas de la temporada pasada (la actual aún no ha empezado).
 * El marcador sigue EXACTAMENTE la precedencia de `/club/jornadas/[matchId]`.
 */
export async function datosInterclubs(ahora: Date): Promise<DatosInterclubs[]> {
  const admin = createAdminClient();
  const desde = new Date(ahora.getTime() - DIAS_ATRAS * 24 * 3600 * 1000);

  const [{ data: todas, error }, equiposDePrueba] = await Promise.all([
    admin
      .from("matches")
      .select("id, team_id, ronda, fecha_hora, rival, es_local, marcador_propio, marcador_rival, teams(nombre, categoria)")
      .gte("fecha_hora", desde.toISOString())
      .lte("fecha_hora", ahora.toISOString())
      .order("fecha_hora"),
    leerEquiposDePrueba(admin),
  ]);
  if (error) throw new Error(`No se pudieron leer las jornadas: ${error.message}`);
  // La jornada del ensayo (equipos de prueba, 0055) no sale en ninguna crónica. Si no se
  // sabe qué equipos son de prueba, se lanza: el cron lo reintenta (ver más abajo).
  if (equiposDePrueba === null) throw new Error("No se pudo saber qué equipos son de prueba");
  const matches = (todas ?? []).filter((m) =>
    equipoVisiblePorId(m.team_id as string, equiposDePrueba, false)
  );
  if (matches.length === 0) return [];
  const ids = matches.map((m) => m.id as string);

  const [{ data: lineups, error: errLineups }, { data: actas, error: errActas }] = await Promise.all([
    admin
      .from("lineups")
      .select("match_id, lineup_boards(id)")
      .in("match_id", ids)
      .eq("estado", "publicada"),
    admin
      .from("match_boards")
      .select("match_id, tablero, nuestro_nombre, nuestro_player_id, rival_nombre, resultado, incomparecencia")
      .in("match_id", ids)
      .order("tablero"),
  ]);

  // Un error aquí NO se puede tragar: el match parecería "sin resultado" y el borrador
  // se guardaría así para siempre. Al lanzar, el cron lo cuenta en su JSON y lo
  // reintenta: intento el lunes y reintento el jueves (la ventana de 7 días aún cubre
  // el sábado anterior). Después solo queda `?forzar=noticias` a mano.
  if (errLineups) throw new Error(`No se pudieron leer las convocatorias: ${errLineups.message}`);
  if (errActas) throw new Error(`No se pudieron leer las actas: ${errActas.message}`);

  const tablerosCapitan = new Map<string, string[]>(); // match_id -> ids de lineup_boards
  for (const l of lineups ?? []) {
    const lb = (l.lineup_boards ?? []) as unknown as { id: string }[];
    tablerosCapitan.set(l.match_id as string, lb.map((b) => b.id));
  }
  const todosLb = [...tablerosCapitan.values()].flat();
  const resultadoPorLb = new Map<string, number>();
  if (todosLb.length > 0) {
    const { data: res, error: errRes } = await admin
      .from("board_results")
      .select("lineup_board_id, resultado")
      .in("lineup_board_id", todosLb);
    if (errRes) throw new Error(`No se pudieron leer los resultados por tablero: ${errRes.message}`);
    for (const r of res ?? []) resultadoPorLb.set(r.lineup_board_id as string, Number(r.resultado));
  }

  const filasActa = (actas ?? []) as unknown as FilaActa[];
  const playerIds = [...new Set(filasActa.map((f) => f.nuestro_player_id).filter((x): x is string => !!x))];
  const excluidos = new Set<string>();
  if (playerIds.length > 0) {
    const { data: pl, error: errPl } = await admin
      .from("players")
      .select("id, de_prueba, activo")
      .in("id", playerIds);
    if (errPl) throw new Error(`No se pudieron leer las fichas: ${errPl.message}`);
    for (const p of pl ?? []) if (p.de_prueba === true || p.activo === false) excluidos.add(p.id as string);
  }

  const porFecha = new Map<string, EquipoCronica[]>();
  for (const m of matches) {
    const id = m.id as string;
    const lbIds = tablerosCapitan.get(id) ?? [];
    const boardsMarcador = calcularMarcador(
      lbIds.map((b) => resultadoPorLb.get(b)).filter((r): r is number => r !== undefined),
      lbIds.length
    );
    const acta = filasActa.filter((f) => f.match_id === id);
    const marcador = marcadorPreferido({
      boardsMarcador,
      actaMarcador: calcularMarcador(
        acta.filter((f) => f.resultado !== null).map((f) => Number(f.resultado)),
        acta.length
      ),
      marcadorPropio: m.marcador_propio as number | null,
      marcadorRival: m.marcador_rival as number | null,
    });
    const equipo = m.teams as unknown as { nombre: string; categoria: string } | null;
    const fila: EquipoCronica = {
      equipo: equipo?.nombre ?? "Equipo",
      categoria: equipo?.categoria ?? "",
      rival: m.rival as string,
      enCasa: m.es_local as boolean,
      marcador: marcador?.texto ?? null,
      parcial: marcador?.parcial ?? false,
      // Una ficha de prueba o de baja NO se omite (los tableros dejarían de sumar el
      // marcador): se queda el tablero con un nombre genérico, sin nombrar a nadie.
      tableros: acta
        .map((f) => ({
          tablero: f.tablero,
          nuestro:
            f.nuestro_player_id && excluidos.has(f.nuestro_player_id)
              ? "Un jugador del club"
              : nombrePublico(f.nuestro_nombre),
          rival: nombrePublico(f.rival_nombre),
          resultado: resultadoDeTablero(f.resultado),
          incomparecencia: f.incomparecencia === true,
        })),
      // La app no guarda la clasificación de la liga.
      posicion: null,
    };
    const fecha = fechaMadrid(m.fecha_hora as string);
    porFecha.set(fecha, [...(porFecha.get(fecha) ?? []), fila]);
  }
  return [...porFecha.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([fecha, equipos]) => ({ fecha, equipos }));
}

export type ResultadoCronica = {
  fecha: string;
  resultado: "creada" | "rehecha" | "nada" | "sin-datos" | "mirado";
  redaccion?: Redaccion;
};

/** Con `soloMirar` redacta y devuelve sin escribir NADA en la base. */
export async function prepararCronicaInterclubs(
  opciones: { ahora?: Date; soloMirar?: boolean } = {}
): Promise<ResultadoCronica[]> {
  const jornadas = await datosInterclubs(opciones.ahora ?? new Date());
  const salida: ResultadoCronica[] = [];
  for (const datos of jornadas) {
    if (!hayAlgoQueContar(datos)) {
      salida.push({ fecha: datos.fecha, resultado: "sin-datos" });
      continue;
    }
    if (opciones.soloMirar) {
      const { redaccion } = await redactar({ tipo: "interclubs", datos });
      salida.push({ fecha: datos.fecha, resultado: "mirado", redaccion });
      continue;
    }
    const resultado = await crearBorradorAutomatico({
      tipo: "interclubs",
      datos,
      clave: claveInterclubs(datos.fecha),
    });
    salida.push({ fecha: datos.fecha, resultado });
  }
  return salida;
}
