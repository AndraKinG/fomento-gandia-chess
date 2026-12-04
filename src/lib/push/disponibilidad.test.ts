import { beforeEach, describe, expect, it, vi } from "vitest";

// Cliente de servicio FALSO: cada tabla devuelve las filas que el test deja en
// `tablas`, sea cual sea la cadena de filtros. Así se prueba el contorno entero
// (leer → decidir → mandar) sin tocar ninguna base.
const tablas: Record<string, unknown[]> = {};
const errores: Record<string, { code?: string; message: string } | undefined> = {};
function consulta(tabla: string) {
  const resultado = errores[tabla]
    ? { data: null, error: errores[tabla] }
    : { data: tablas[tabla] ?? [], error: null };
  const q: Record<string, unknown> = {};
  for (const m of ["select", "eq", "not", "in", "gte", "lte", "lt", "order"]) {
    q[m] = () => q;
  }
  q.then = (ok: (r: typeof resultado) => unknown) => Promise.resolve(resultado).then(ok);
  return q;
}
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ from: (t: string) => consulta(t) }),
}));
const avisarFalso = vi.fn(async (ids: string[]) => ({ guardados: ids.length, pushEnviados: 0 }));
vi.mock("@/lib/avisos/enviar", () => ({
  avisar: (...args: Parameters<typeof avisarFalso>) => avisarFalso(...args),
}));

import {
  calcularDestinatariosRecordatorio,
  fichasQueReciben,
  jornadasReales,
  pedirDisponibilidadSemana,
  recordarPendientes,
} from "./disponibilidad";

// Nota de diseño: esta función pura recibe ya el conjunto de "usuarios"
// candidatos (con player_id no nulo) — el filtro "sin ficha vinculada" ocurre
// aguas arriba, en la consulta que arma ese array (join profiles.player_id).
// Igualmente, la existencia de suscripción push y si le toca recibirla NO se
// decide aquí: la decide `debePush()` dentro de `avisar()` (src/lib/avisos),
// socio a socio, con las suscripciones y el silencio de cada uno. Por eso
// esos dos casos no aparecen como test de esta función: pertenecen a otra
// capa, y aquí basta con que un socio tenga ficha para que se le guarde el
// aviso en la bandeja.

describe("calcularDestinatariosRecordatorio", () => {
  it("excluye a un usuario que ya respondió TODAS las jornadas próximas", () => {
    const jornadas = [{ id: "m1", fecha_hora: "2026-08-15T00:00:00Z" }];
    const disponibilidades = [{ match_id: "m1", player_id: "p1" }];
    const usuarios = [{ user_id: "u1", player_id: "p1" }];

    expect(calcularDestinatariosRecordatorio(jornadas, disponibilidades, usuarios)).toEqual([]);
  });

  it("incluye a un usuario que respondió solo ALGUNA de las jornadas próximas", () => {
    const jornadas = [
      { id: "m1", fecha_hora: "2026-08-15T00:00:00Z" },
      { id: "m2", fecha_hora: "2026-08-16T00:00:00Z" },
    ];
    const disponibilidades = [{ match_id: "m1", player_id: "p1" }];
    const usuarios = [{ user_id: "u1", player_id: "p1" }];

    expect(calcularDestinatariosRecordatorio(jornadas, disponibilidades, usuarios)).toEqual(["u1"]);
  });

  it("incluye a un usuario que no respondió NINGUNA jornada", () => {
    const jornadas = [{ id: "m1", fecha_hora: "2026-08-15T00:00:00Z" }];
    const disponibilidades: { match_id: string; player_id: string }[] = [];
    const usuarios = [{ user_id: "u1", player_id: "p1" }];

    expect(calcularDestinatariosRecordatorio(jornadas, disponibilidades, usuarios)).toEqual(["u1"]);
  });

  it("con varias jornadas y varios usuarios, filtra solo a quien le falta alguna", () => {
    const jornadas = [
      { id: "m1", fecha_hora: "2026-08-15T00:00:00Z" },
      { id: "m2", fecha_hora: "2026-08-16T00:00:00Z" },
    ];
    const disponibilidades = [
      { match_id: "m1", player_id: "p1" },
      { match_id: "m2", player_id: "p1" }, // p1: respondió todo
      { match_id: "m1", player_id: "p2" }, // p2: le falta m2
      // p3: no respondió nada
    ];
    const usuarios = [
      { user_id: "u1", player_id: "p1" },
      { user_id: "u2", player_id: "p2" },
      { user_id: "u3", player_id: "p3" },
    ];

    expect(calcularDestinatariosRecordatorio(jornadas, disponibilidades, usuarios)).toEqual([
      "u2",
      "u3",
    ]);
  });

  it("sin jornadas próximas, no hay nada que recordar", () => {
    const usuarios = [{ user_id: "u1", player_id: "p1" }];
    expect(calcularDestinatariosRecordatorio([], [], usuarios)).toEqual([]);
  });
});

describe("fichasQueReciben", () => {
  it("solo socios con ficha activa y que no es de prueba", () => {
    const filas = [
      { id: "u1", player_id: "p1", players: { activo: true, de_prueba: false } },
      { id: "u2", player_id: "p2", players: { activo: false, de_prueba: false } }, // baja
      { id: "u3", player_id: "p3", players: { activo: true, de_prueba: true } }, // prueba
      { id: "u4", player_id: null, players: null }, // sin ficha
      { id: "u5", player_id: "p5", players: null }, // ficha ilegible: no se arriesga
    ];
    expect(fichasQueReciben(filas)).toEqual([{ user_id: "u1", player_id: "p1" }]);
  });

  it("acepta el embed como lista de un elemento", () => {
    const filas = [{ id: "u1", player_id: "p1", players: [{ activo: true, de_prueba: false }] }];
    expect(fichasQueReciben(filas)).toEqual([{ user_id: "u1", player_id: "p1" }]);
  });
});

describe("jornadasReales", () => {
  it("deja fuera las jornadas de equipos de prueba y las que no tienen fecha", () => {
    const filas = [
      { id: "m1", team_id: "tB", fecha_hora: "2027-01-09T16:00:00Z", rival: "Sueca", teams: { nombre: "Fomento B" } },
      { id: "m2", team_id: "tE", fecha_hora: "2027-01-09T16:00:00Z", rival: "Inventado", teams: { nombre: "ENSAYO" } },
      { id: "m3", team_id: "tA", fecha_hora: null, rival: "Alzira", teams: { nombre: "Fomento A" } },
    ];
    expect(jornadasReales(filas, new Set(["tE"]))).toEqual([
      { id: "m1", fecha_hora: "2027-01-09T16:00:00Z", rival: "Sueca", equipo: "Fomento B" },
    ]);
  });

  it("si no se sabe qué equipos son de prueba, ninguna (no se pide la del ensayo por error)", () => {
    const filas = [
      { id: "m1", team_id: "tB", fecha_hora: "2027-01-09T16:00:00Z", rival: "Sueca", teams: { nombre: "Fomento B" } },
    ];
    expect(jornadasReales(filas, null)).toEqual([]);
  });
});

describe("pedir y recordar, de punta a punta con un cliente falso", () => {
  beforeEach(() => {
    avisarFalso.mockClear();
    errores.teams = undefined;
    tablas.matches = [
      { id: "m1", team_id: "tB", fecha_hora: "2027-01-09T16:00:00Z", rival: "Sueca", teams: { nombre: "Fomento de Gandia B" } },
      { id: "m2", team_id: "tE", fecha_hora: "2027-01-09T16:00:00Z", rival: "Club Inventado", teams: { nombre: "ENSAYO" } },
    ];
    // Lo que devuelve `select id from teams where de_prueba`: solo el de prueba.
    tablas.teams = [{ id: "tE" }];
    tablas.profiles = [
      { id: "u1", player_id: "p1", players: { activo: true, de_prueba: false } },
      { id: "u2", player_id: "p2", players: { activo: true, de_prueba: false } },
      { id: "u3", player_id: "p3", players: { activo: false, de_prueba: false } },
      { id: "u4", player_id: "p4", players: { activo: true, de_prueba: true } },
    ];
    tablas.availability = [{ match_id: "m1", player_id: "p1" }];
  });

  it("pedir en SECO no guarda ni manda nada y dice a cuántos, qué jornadas y qué texto", async () => {
    const r = await pedirDisponibilidadSemana(7, { seco: true });
    expect(avisarFalso).not.toHaveBeenCalled();
    expect(r.seco).toBe(true);
    expect(r.notificados).toBe(0);
    expect(r.destinatarios).toBe(2);
    expect(r.jornadas).toHaveLength(1);
    expect(r.jornadas[0]).toContain("Fomento de Gandia B");
    expect(r.jornadas[0]).toContain("Sueca");
    expect(r.jornadas.join(" ")).not.toContain("ENSAYO");
    expect(r.texto).toContain("marca tu disponibilidad");
  });

  it("pedir de verdad avisa solo a los socios reales (ni bajas ni pruebas)", async () => {
    const r = await pedirDisponibilidadSemana(7);
    expect(avisarFalso).toHaveBeenCalledTimes(1);
    expect(avisarFalso.mock.calls[0][0]).toEqual(["u1", "u2"]);
    expect(r.notificados).toBe(2);
    expect(r.seco).toBe(false);
  });

  it("recordar en SECO no manda nada y cuenta solo a quien le falta", async () => {
    const r = await recordarPendientes(4, { seco: true });
    expect(avisarFalso).not.toHaveBeenCalled();
    expect(r.destinatarios).toBe(1); // u1 ya contestó m1; la de ENSAYO no cuenta
    expect(r.texto).toContain("marca tu disponibilidad");
  });

  it("recordar de verdad avisa solo a quien le falta", async () => {
    const r = await recordarPendientes(4);
    expect(avisarFalso.mock.calls[0][0]).toEqual(["u2"]);
    expect(r.notificados).toBe(1);
  });

  it("ANTES DE LA 0055 (falta la columna) se pide igual: no puede haber equipos de prueba", async () => {
    tablas.matches = [tablas.matches[0]];
    errores.teams = { code: "42703", message: "column teams.de_prueba does not exist" };
    const r = await pedirDisponibilidadSemana(7);
    expect(avisarFalso.mock.calls[0][0]).toEqual(["u1", "u2"]);
    expect(r.jornadas).toHaveLength(1);
  });

  it("si leer los equipos de prueba falla por otra cosa, no se manda nada", async () => {
    errores.teams = { message: "fetch failed" };
    const r = await pedirDisponibilidadSemana(7);
    expect(avisarFalso).not.toHaveBeenCalled();
    expect(r).toMatchObject({ notificados: 0, destinatarios: 0, jornadas: [] });
  });

  it("sin jornadas reales en la ventana, no se manda nada", async () => {
    tablas.matches = [tablas.matches[1]]; // solo la del equipo de prueba
    const r = await pedirDisponibilidadSemana(7);
    expect(avisarFalso).not.toHaveBeenCalled();
    expect(r).toMatchObject({ notificados: 0, destinatarios: 0, jornadas: [] });
  });
});
