import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { clasificar } from "@/lib/club/clasificacion";
import { clasificarParejas, parejasListas } from "@/lib/club/parejas";
import { reglaDelTorneo } from "@/lib/club/situacion";
import { leerTorneoChessPairings } from "@/lib/import/chesspairings-leer";
import { leerTorneo } from "@/app/club/(vinculado)/jugar/torneos/datos";
import { claveTorneo, debeRedactarTorneo, type DatosTorneo } from "./cronica";
import { crearBorradorAutomatico } from "./guardar";
import { podioDeChessPairings, podioDeTabla } from "./podio";

type Resultado = "creada" | "rehecha" | "nada" | "sin-datos";

async function datosDeTorneoApp(id: string): Promise<DatosTorneo | null> {
  const admin = createAdminClient();
  const torneo = await leerTorneo(admin, id);
  if (!torneo) return null;
  const fichas = torneo.inscritos.map((i) => i.ficha);
  if (fichas.length === 0) return null;

  // `leerTorneo` trae el mote; en público va el nombre OFICIAL, así que se lee aparte.
  const { data, error } = await admin
    .from("players")
    .select("id, nombre, de_prueba, activo")
    .in("id", fichas);
  if (error) throw new Error(`No se pudieron leer las fichas: ${error.message}`);
  // Las fichas de prueba no cuentan como jugadores (ni en el aviso ni en la web pública).
  const reales = (data ?? []).filter((p) => p.de_prueba !== true).length;
  const nombres = new Map<string, { nombre: string; anonimo: boolean }>();
  for (const p of data ?? []) {
    nombres.set(p.id as string, {
      nombre: p.nombre as string,
      anonimo: p.de_prueba === true || p.activo === false,
    });
  }

  const conResultados = torneo.rondas.some((r) => r.emparejamientos.some((e) => e.resultado !== null));

  // POR PAREJAS (0062): el podio es de PAREJAS, por su nombre, con sus puntos de
  // encuentro. La misma clasificación que la pantalla.
  if (torneo.porParejas) {
    const listas = parejasListas(
      torneo.parejas,
      torneo.inscritos.map((i) => ({ ficha: i.ficha, nombre: i.nombre, pareja: i.pareja, tablero: i.tablero }))
    );
    if ("error" in listas) return null;
    const filas = clasificarParejas(torneo.rondas, listas.parejas, torneo.sistema);
    return {
      nombre: torneo.nombre,
      jugadores: reales,
      rondas: torneo.rondasTotales ?? torneo.rondas.length,
      podio: filas.slice(0, 3).map((f, i) => ({ puesto: i + 1, nombre: f.nombre, puntos: f.puntos })),
      conResultados,
    };
  }

  // Mismos desempates que la pantalla del torneo: el podio no puede salir distinto.
  const tabla = clasificar(torneo.rondas, torneo.inscritos, {
    sistema: torneo.sistema,
    rondasTotales: torneo.rondasTotales,
    pedidos: torneo.descansosPedidos,
    regla: reglaDelTorneo(torneo),
  });
  return {
    nombre: torneo.nombre,
    jugadores: reales,
    rondas: torneo.rondasTotales ?? torneo.rondas.length,
    podio: podioDeTabla(tabla, nombres),
    conResultados,
  };
}

async function datosDeChessPairings(nombre: string, url: string | null): Promise<DatosTorneo | null> {
  const lectura = await leerTorneoChessPairings(url);
  // Con error no hay datos fiables: mejor no escribir que escribir un borrador engañoso.
  if (lectura.error) return null;
  const filas = lectura.clasificacion;
  return {
    nombre,
    jugadores: filas.length,
    rondas: lectura.rondasTotales ?? lectura.ronda ?? 0,
    podio: podioDeChessPairings(filas),
    conResultados: filas.some((f) => f.puntos > 0),
  };
}

/** Borrador de noticia al terminar un torneo del club. Lanza si la base falla. */
export async function prepararNoticiaTorneo(tournamentId: string): Promise<Resultado> {
  const admin = createAdminClient();
  const { data: t, error } = await admin
    .from("club_tournaments")
    .select("organizado_en, url_publica, nombre, estado")
    .eq("id", tournamentId)
    .maybeSingle();
  if (error) throw new Error(`No se pudo leer el torneo: ${error.message}`);
  if (!t) return "sin-datos";
  // Una reapertura rápida, o un `after()` lanzado sin que el cierre llegara a
  // escribirse, no deben redactar un torneo que no está terminado.
  if (t.estado !== "terminado") return "sin-datos";

  const datos =
    t.organizado_en === "chesspairings"
      ? await datosDeChessPairings(t.nombre as string, (t.url_publica as string | null) ?? null)
      : await datosDeTorneoApp(tournamentId);
  if (!datos || !debeRedactarTorneo(datos)) return "sin-datos";

  return crearBorradorAutomatico({ tipo: "torneo_club", datos, clave: claveTorneo(tournamentId) });
}
