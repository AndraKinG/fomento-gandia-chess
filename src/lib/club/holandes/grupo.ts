/**
 * Proceso de un grupo de emparejamiento del holandés (FIDE C.04.3, vigente
 * desde 1-feb-2026, Art. 3 con los criterios de 2.1–2.4). Módulo puro.
 *
 * Qué candidato sale. El reglamento genera los candidatos en un orden fijo
 * (conjuntos de MDP, transposiciones, intercambios: 3.6, 3.7, 4.2–4.4), acepta
 * el primero perfecto (3.4) y, si no hay ninguno, el mejor por C5 → C6 … C21
 * y, a igualdad, el primero generado (3.8). Eso es lo mismo que quedarse con
 * el MÍNIMO lexicográfico de `vectorCalidad` entre los candidatos que cumplen
 * C1–C4 y, a igualdad, con el primero generado: el perfecto es justo el mínimo.
 *
 * Cómo se encuentra sin probarlos todos (un grupo de 16 ya pasa de cien
 * millones de candidatos). Nunca cambia el resultado, solo evita trabajo:
 *  1. Los criterios C5–C9, C14 y C16 dependen solo de QUIÉN BAJA. Se listan
 *     primero los conjuntos de descendentes admisibles (C1–C4 y C2 en el
 *     último grupo) y, sin C3 relajado, se quedan los de mejor C5–C9.
 *  2. El resto de criterios se suman pareja a pareja. Para un S1 dado, el
 *     mejor emparejamiento con su S2 es un problema de asignación
 *     (asignacion.ts), y con el mínimo ya conocido se baja por las
 *     transposiciones en su orden hasta la primera que lo alcanza.
 *  3. Una cota inferior global (la asignación "doble", que relaja el
 *     emparejamiento) dice cuándo ya no se puede mejorar y se para.
 * grupo-literal.test.ts compara el resultado con la enumeración literal en
 * cientos de grupos al azar.
 *
 * Dos lecturas del reglamento, explicadas donde se aplican: el C4 no cuenta
 * parejas entre dos que bajan (`sePuedeCompletar`) y el Limbo de 4.4.1 es
 * "el de menos puntos posible" (`conjuntosMdpPosibles`).
 */

import { asignacionMinima, cero, comparar, sumar, type Vec } from "./asignacion";
import { conjuntosMdp, intercambios } from "./candidatos";
import { asignarColores } from "./colores";
import * as K from "./criterios";
import { emparejamientoMaximo, puedeRecibirBye, puedenJugar } from "./legalidad";
import type { EntradaHolandes, JugadorHolandes } from "./tipos";

export type ContextoGrupo = {
  entrada: EntradaHolandes;
  /** Los del grupo de puntuación. */
  residentes: JugadorHolandes[];
  /** Bajados del grupo anterior. */
  mdps: JugadorHolandes[];
  /** Todos los de grupos inferiores (para C4 y C8). */
  resto: JugadorHolandes[];
  /** El último grupo: puede salir el bye. */
  esUltimo: boolean;
  relajarC3: boolean;
  /**
   * Ronda impar: la puntuación de quien tiene que acabar descansando (C5 con
   * C4, ver `puntosDelDescanso` en legalidad.ts). Sin él, solo C2.
   */
  topeBye?: number;
};

export type ResultadoGrupo = {
  pares: [JugadorHolandes, JugadorHolandes][];
  bajan: JugadorHolandes[];
  /**
   * true si se acabó el presupuesto de trabajo y este es el mejor candidato
   * LEGAL (C1–C4) encontrado hasta entonces, no necesariamente el del
   * reglamento. Solo pasa en grupos patológicos (ver PRESUPUESTO_TRABAJO).
   */
  aproximado?: boolean;
};

/**
 * Se acabó el presupuesto de trabajo sin haber encontrado ningún candidato
 * legal. NO significa "no hay emparejamiento legal" (eso es `null`): el
 * grupo es tan grande y retorcido que no se ha podido averiguar a tiempo.
 */
export class PresupuestoAgotado extends Error {
  constructor() {
    super("El emparejamiento de este grupo necesita más trabajo del permitido; lo tiene que decidir el árbitro.");
    this.name = "PresupuestoAgotado";
  }
}

/**
 * Presupuesto de trabajo de un grupo, en unidades deterministas (no en
 * tiempo: el resultado no puede depender de lo rápida que sea la máquina).
 * Una unidad es, a grandes rasgos, una vuelta de bucle interno: n³ por
 * comprobar un conjunto de descendentes (Edmonds), (|bajan|+1)·V² por un C4,
 * 200 + f·c²·ancho/2 por una asignación húngara, 50 por calcular el coste de
 * una pareja, y lo que cuesta filtrar los conjuntos de descendentes.
 *
 * Medido en este equipo (dic. 2026): 18 000–40 000 unidades por milisegundo.
 * El peor grupo de 300 torneos simulados (4–30 jugadores, 2 597 rondas)
 * gastó 3,1 millones y el de 15 torneos de 40 jugadores, 9,3 millones
 * (0,2 s): con 30 millones los casos reales no lo tocan. Los grupos
 * patológicos de la revisión (17 o 21 residentes con un 60 % de la misma
 * preferencia absoluta, que tardaban de 4 s a más de 90 s) acaban en 0,4–1,2 s.
 *
 * Al pasar el límite se deja de explorar: con un candidato legal ya hallado
 * se devuelve con `aproximado: true`; si aún no hay ninguno se sigue hasta
 * encontrar el primero, con una reserva de un tercio más. Si también se
 * acaba la reserva: el emparejamiento directo de un conjunto admisible ya
 * visto (aproximado) o, si no se llegó a ver ninguno, `PresupuestoAgotado`.
 */
export const PRESUPUESTO_TRABAJO = 30_000_000;

/** Señal interna: también se acabó la reserva. */
class SinReserva {}

class Presupuesto {
  gastado = 0;
  agotado = false;
  constructor(
    private limite: number,
    private readonly reserva: number
  ) {}
  /** Para construir el candidato de emergencia sin que vuelva a saltar. */
  sinLimite(): void {
    this.limite = Infinity;
  }
  gastar(unidades: number): void {
    this.gastado += unidades;
    if (this.gastado > this.limite) {
      this.agotado = true;
      if (this.gastado > this.limite + this.reserva) throw new SinReserva();
    }
  }
}

type J = JugadorHolandes;
type Modo = "completo" | "hastaC7";

/** Lo que depende de quién baja: C5–C9, C14 y C16. */
type Partes = { c5: number; c6: number; c7: Vec; c8: Vec; c9: number; c14: number; c16: number };

/** Un conjunto de descendentes admisible. */
type Bajada = { limbo: J[]; residentes: J[]; todos: J[]; partes: Partes };

type Hallazgo = { clave: Vec; coste: Vec; pares: [J, J][]; bajada: Bajada };

/** Art. 1.2: más puntos primero; a igualdad, menor TPN. */
const porClasificacion = (a: J, b: J) => b.puntos - a.puntos || a.tpn - b.tpn;
const claveDe = (js: J[]) => js.map((j) => j.ficha).sort().join("|");
const doble = (v: Vec) => v.map((x) => 2 * x);

function* combinar<T>(xs: T[], k: number, desde = 0, acc: T[] = []): Generator<T[]> {
  if (acc.length === k) {
    yield [...acc];
    return;
  }
  for (let i = desde; i <= xs.length - (k - acc.length); i++) {
    acc.push(xs[i]);
    yield* combinar(xs, k, i + 1, acc);
    acc.pop();
  }
}

/**
 * Recorre las transposiciones de un S2 de `m` elementos frente a un S1 de
 * `k` en el orden del Art. 4.2 (prefijos de largo k en orden lexicográfico;
 * la cola no cambia las parejas), como índices 0..m−1 de S2. `entrar` se
 * llama con cada prefijo al añadirle un elemento y decide si se sigue por
 * ahí; `hoja` recibe cada prefijo completo y devuelve true para parar.
 * Devuelve true si se paró.
 */
export function recorrerTransposiciones(
  m: number,
  k: number,
  entrar: (prefijo: number[]) => boolean,
  hoja: (prefijo: number[]) => boolean | void
): boolean {
  if (k > m) return false;
  const usado = new Array<boolean>(m).fill(false);
  const prefijo: number[] = [];
  const ir = (): boolean => {
    if (prefijo.length === k) return hoja(prefijo) === true;
    for (let j = 0; j < m; j++) {
      if (usado[j]) continue;
      usado[j] = true;
      prefijo.push(j);
      const parar = entrar(prefijo) && ir();
      prefijo.pop();
      usado[j] = false;
      if (parar) return true;
    }
    return false;
  };
  return ir();
}

class Motor {
  private readonly e: EntradaHolandes;
  private readonly relajar: boolean;
  private readonly completo: boolean;
  private readonly esUltimo: boolean;
  private readonly topeBye: number | undefined;
  private readonly mdps: J[];
  private readonly residentes: J[];
  private readonly todos: J[];
  private readonly resto: J[];
  private readonly esMdp: Set<string>;
  /** Diferencias de puntos MDP − residente posibles, de mayor a menor (C18–C21). */
  private readonly difs: number[];
  private readonly siguiente: { residentes: J[]; resto: J[] } | null;
  readonly anchoC8: number;

  // Posiciones dentro del coste de una pareja. La 0 marca una pareja ilegal
  // (C1, C3 sin relajar, o dos MDP: en un heterogéneo los MDP solo juegan
  // contra residentes, Art. 3.3).
  private readonly iC3: number;
  private readonly iC10: number;
  private readonly iC18: number;
  readonly anchoCoste: number;

  private readonly cachePar = new Map<string, Vec>();
  private readonly cacheC4 = new Map<string, boolean>();
  private readonly cacheC8 = new Map<string, Vec>();
  private readonly cacheResto = new Map<string, Hallazgo | null>();
  private readonly cacheRelajacion = new Map<string, Vec>();
  private readonly cacheConjuntos = new Map<number, { s1: J[]; limbo: J[] }[]>();
  private permitidasCache: Bajada[] | null = null;
  /** El mejor candidato completo hasta ahora (para devolverlo si se agota la reserva). */
  mejorHastaAhora: Hallazgo | null = null;
  /** El primer conjunto de descendentes admisible visto (para la emergencia). */
  primeraAdmisible: Bajada | null = null;

  constructor(
    ctx: ContextoGrupo,
    modo: Modo,
    private readonly presupuesto: Presupuesto
  ) {
    this.e = ctx.entrada;
    this.relajar = ctx.relajarC3;
    this.completo = modo === "completo";
    this.esUltimo = ctx.esUltimo;
    this.topeBye = ctx.topeBye;
    this.mdps = [...ctx.mdps].sort(porClasificacion);
    this.residentes = [...ctx.residentes].sort(porClasificacion);
    this.todos = [...this.mdps, ...this.residentes];
    this.resto = ctx.resto;
    this.esMdp = new Set(this.mdps.map((j) => j.ficha));

    const difs = new Set<number>();
    for (const m of this.mdps) for (const r of this.residentes) difs.add(m.puntos - r.puntos);
    this.difs = [...difs].sort((x, y) => y - x);

    let o = 1;
    this.iC3 = this.relajar ? o++ : -1;
    this.iC10 = this.completo ? o : -1;
    if (this.completo) o += 6; // C10, C11, C12, C13, C15, C17
    this.iC18 = this.completo ? o : -1;
    if (this.completo) o += 4 * this.difs.length; // C18, C19, C20, C21
    this.anchoCoste = o;

    // El grupo siguiente (para C8): los MDP serán los que bajen de aquí y los
    // residentes, el grupo de puntuación más alto del resto (Art. 1.3).
    if (this.completo && !this.esUltimo && this.resto.length > 0) {
      const max = Math.max(...this.resto.map((j) => j.puntos));
      this.siguiente = {
        residentes: this.resto.filter((j) => j.puntos === max),
        resto: this.resto.filter((j) => j.puntos !== max),
      };
    } else {
      this.siguiente = null;
    }
    // [sin solución, C3?, C5, C6, C7 × tamaño máximo del grupo siguiente]
    this.anchoC8 = this.completo
      ? 1 + (this.relajar ? 1 : 0) + 2 + this.todos.length + (this.siguiente?.residentes.length ?? 0)
      : 0;
  }

  // ─── Costes ──────────────────────────────────────────────────────────────

  /** Coste de una pareja: los criterios que se suman pareja a pareja. */
  costePar(a: J, b: J): Vec {
    const k = a.ficha < b.ficha ? `${a.ficha}\n${b.ficha}` : `${b.ficha}\n${a.ficha}`;
    const guardado = this.cachePar.get(k);
    if (guardado) return guardado;
    // Colores y preferencias: bastante más caro que una vuelta de bucle.
    this.presupuesto.gastar(50);
    const v = cero(this.anchoCoste);
    const ma = this.esMdp.has(a.ficha);
    const mb = this.esMdp.has(b.ficha);
    if ((ma && mb) || !puedenJugar(a, b, this.e, this.relajar)) {
      v[0] = 1;
    } else {
      if (this.relajar) v[this.iC3] = K.c3MismaPreferenciaAbsoluta(a, b, this.e);
      if (this.completo) {
        const par = asignarColores(a, b, this.e.colorInicial);
        const i = this.iC10;
        v[i] = K.c10DiferenciaMayorQueDos(a, b, par, this.e);
        v[i + 1] = K.c11TresVecesSeguidas(a, b, par, this.e);
        v[i + 2] = K.c12NoRecibenPreferencia(a, b, par);
        v[i + 3] = K.c13NoRecibenPreferenciaFuerte(a, b, par);
        if (ma || mb) {
          const mdp = ma ? a : b;
          const rival = ma ? b : a;
          v[i + 4] = K.c15RivalDeMdpQueSubioLaAnterior(rival, this.e);
          v[i + 5] = K.c17RivalDeMdpQueSubioHaceDos(rival, this.e);
          // Las listas "en orden descendente" se guardan como cuántas veces
          // sale cada diferencia, de la mayor a la menor: comparar esas
          // cuentas equivale a comparar las listas ordenadas (todas las
          // diferencias son > 0) y, a diferencia de las listas, se suman.
          const listas = [
            K.c18DiferenciaMdpQueBajoLaAnterior(mdp, rival, this.e),
            K.c19DiferenciaRivalQueSubioLaAnterior(mdp, rival, this.e),
            K.c20DiferenciaMdpQueBajoHaceDos(mdp, rival, this.e),
            K.c21DiferenciaRivalQueSubioHaceDos(mdp, rival, this.e),
          ];
          listas.forEach((d, n) => {
            if (d !== null) v[this.iC18 + n * this.difs.length + this.difs.indexOf(d)] += 1;
          });
        }
      }
    }
    this.cachePar.set(k, v);
    return v;
  }

  /** Lo que depende del conjunto de descendentes. */
  partesDe(limbo: J[], residentes: J[]): Partes {
    const bajan = [...limbo, ...residentes];
    return {
      c5: K.c5PuntosDelBye(bajan, this.esUltimo),
      c6: K.c6Descendentes(bajan),
      c7: K.c7PuntosDeLosDescendentes(bajan, this.todos.length),
      // Agotado el presupuesto ya no se mira el grupo siguiente (el resultado
      // irá marcado como aproximado).
      c8: !this.completo ? [] : this.presupuesto.agotado ? cero(this.anchoC8) : this.c8SiguienteGrupo(bajan),
      c9: this.completo ? K.c9PartidasNoJugadasDelBye(bajan, this.esUltimo, this.e) : 0,
      c14: this.completo ? K.c14ResidentesQueBajanYBajaronLaAnterior(residentes, this.e) : 0,
      c16: this.completo ? K.c16ResidentesQueBajanYBajaronHaceDos(residentes, this.e) : 0,
    };
  }

  /**
   * C8 (Art. 2.4.3): elegir a los descendentes de forma que el grupo
   * siguiente cumpla de C1 a C7. Como C5–C7 son de minimizar, se mide lo
   * mejor que puede quedar el grupo siguiente con estos MDP en esos
   * criterios (y C3 si está relajado): [sin solución, C3?, C5, C6, C7].
   * El grupo siguiente se evalúa solo hasta C7, como dice el texto.
   */
  private c8SiguienteGrupo(bajan: J[]): Vec {
    const sig = this.siguiente;
    if (!sig) return cero(this.anchoC8);
    const k = claveDe(bajan);
    const guardado = this.cacheC8.get(k);
    if (guardado) return guardado;
    const sub = new Motor(
      {
        entrada: this.e,
        residentes: sig.residentes,
        mdps: bajan,
        resto: sig.resto,
        esUltimo: sig.resto.length === 0,
        relajarC3: this.relajar,
        topeBye: this.topeBye,
      },
      "hastaC7",
      this.presupuesto
    );
    const valor = sub.mejorValor();
    const v = valor === null ? [1] : [0, ...valor];
    while (v.length < this.anchoC8) v.push(0);
    this.cacheC8.set(k, v);
    return v;
  }

  /**
   * El vector de calidad: [C3 si se relaja] C5, C6, C7…, C8…, C9, C10, C11,
   * C12, C13, C14, C15, C16, C17, C18…C21. `f` multiplica la parte que
   * depende de los descendentes (sirve para comparar con la cota doble).
   */
  clave(coste: Vec, p: Partes, f = 1): Vec {
    const v: number[] = [];
    if (this.relajar) v.push(coste[this.iC3]);
    v.push(f * p.c5, f * p.c6, ...p.c7.map((x) => f * x));
    if (this.completo) {
      const i = this.iC10;
      v.push(...p.c8.map((x) => f * x), f * p.c9);
      v.push(coste[i], coste[i + 1], coste[i + 2], coste[i + 3]); // C10–C13
      v.push(f * p.c14, coste[i + 4], f * p.c16, coste[i + 5]); // C14–C17
      v.push(...coste.slice(this.iC18)); // C18–C21
    }
    return v;
  }

  // ─── Descendentes admisibles ─────────────────────────────────────────────

  /**
   * Conjuntos de M1 MDP (Art. 4.4.2), en su orden: por el BSN diferente más
   * pequeño.
   *
   * El 4.4.1 llama válidos a los que dejan un Limbo "que cumple C7". C7 es un
   * criterio de minimizar, así que se lee como "el Limbo de menos puntos
   * POSIBLE": aquí salen todos y el vector de calidad (C7) prefiere los de
   * Limbo más bajo; uno peor solo gana si con los mejores no hay ningún
   * candidato legal. Filtrar de antemano dejaría la ronda sin emparejar en
   * casos en que sí se puede (decisión documentada en el informe de la T5).
   */
  private conjuntosMdpPosibles(m1: number): { s1: J[]; limbo: J[] }[] {
    const guardado = this.cacheConjuntos.get(m1);
    if (guardado) return guardado;
    const bsn = this.mdps.map((_, i) => i + 1);
    const todos = [...conjuntosMdp(bsn, m1)].map((c) => ({
      s1: c.map((b) => this.mdps[b - 1]),
      limbo: this.mdps.filter((_, i) => !c.includes(i + 1)),
    }));
    this.cacheConjuntos.set(m1, todos);
    return todos;
  }

  /** Los mismos conjuntos, del Limbo de menos puntos al de más (C7). */
  private conjuntosPorLimbo(m1: number): { s1: J[]; limbo: J[] }[] {
    const clave = (l: J[]) => K.c7PuntosDeLosDescendentes(l, this.mdps.length);
    return [...this.conjuntosMdpPosibles(m1)].sort((a, b) => comparar(clave(a.limbo), clave(b.limbo)));
  }

  /** C4 (Art. 2.2), ver `sePuedeCompletar`. */
  private c4(bajan: J[]): boolean {
    const k = claveDe(bajan);
    let v = this.cacheC4.get(k);
    if (v === undefined) {
      this.presupuesto.gastar((bajan.length + 1) * (bajan.length + this.resto.length) ** 2);
      v = sePuedeCompletar(bajan, this.resto, this.e, this.relajar, this.topeBye);
      this.cacheC4.set(k, v);
    }
    return v;
  }

  /**
   * Emergencia, con el presupuesto y la reserva agotados: un candidato legal
   * construido directamente con el emparejamiento de Edmonds de los que se
   * quedan. Existe seguro: es lo que comprobó `admisible`. Cumple C1–C4, pero
   * no se ha comparado con nada (sale como aproximado).
   */
  candidatoDirecto(b: Bajada): Hallazgo {
    const fuera = new Set(b.todos.map((j) => j.ficha));
    const js = this.todos.filter((j) => !fuera.has(j.ficha));
    const aristas: [number, number][] = [];
    for (let i = 0; i < js.length; i++)
      for (let k = i + 1; k < js.length; k++)
        if (this.costePar(js[i], js[k])[0] === 0) aristas.push([i, k]);
    const pareja = emparejamientoMaximo(js.length, aristas);
    const pares: [J, J][] = [];
    let coste = cero(this.anchoCoste);
    // `todos` va por el Art. 1.2: el primero de cada pareja es el mejor clasificado.
    pareja.forEach((p, i) => {
      if (p > i) {
        pares.push([js[i], js[p]]);
        coste = sumar(coste, this.costePar(js[i], js[p]));
      }
    });
    return { clave: this.clave(coste, b.partes), coste, pares, bajada: b };
  }

  /** ¿Se pueden emparejar todos estos (sin dos MDP juntos)? */
  private hayParejasParaTodos(js: J[]): boolean {
    const aristas: [number, number][] = [];
    for (let i = 0; i < js.length; i++)
      for (let k = i + 1; k < js.length; k++)
        if (this.costePar(js[i], js[k])[0] === 0) aristas.push([i, k]);
    return emparejamientoMaximo(js.length, aristas).every((p) => p !== -1);
  }

  private admisible(limbo: J[], residentes: J[]): boolean {
    this.presupuesto.gastar(this.todos.length ** 3);
    const bajan = [...limbo, ...residentes];
    if (this.esUltimo) {
      // 1.9.1: del último grupo baja como mucho uno, que descansa (C2).
      if (bajan.length > 1) return false;
      if (bajan.length === 1 && !puedeRecibirBye(bajan[0], this.topeBye)) return false;
    } else if (!this.c4(bajan)) {
      return false;
    }
    const fuera = new Set(bajan.map((j) => j.ficha));
    return this.hayParejasParaTodos(this.todos.filter((j) => !fuera.has(j.ficha)));
  }

  /**
   * Conjuntos de descendentes admisibles por niveles: primero menos
   * descendentes (C6) y, con los mismos, menos MDP en el Limbo (C7: un MDP
   * tiene más puntos que cualquier residente). En el último grupo también es
   * el orden de C5.
   *
   * Con `uno`, cada nivel trae solo su primer conjunto admisible: basta para
   * el C8 del grupo anterior sin C3 relajado. Los Limbos se prueban del de
   * menos puntos al de más, y los residentes empatan a puntos, así que el
   * primero admisible ya tiene el mejor C5–C7 del nivel.
   */
  private *niveles(uno = false): Generator<Bajada[]> {
    const m0 = this.mdps.length;
    const r0 = this.residentes.length;
    const n = this.todos.length;
    for (let t = n % 2; t <= n; t += 2) {
      if (this.esUltimo && t > 1) return;
      for (let l = 0; l <= Math.min(m0, t); l++) {
        const m1 = m0 - l;
        const d = t - l;
        const r = r0 - m1;
        if (m1 > r0 || d > r || (r - d) % 2 !== 0) continue;
        const nivel: Bajada[] = [];
        for (const { limbo } of this.conjuntosPorLimbo(m1)) {
          for (const res of combinar(this.residentes, d)) {
            if (!this.admisible(limbo, res)) continue;
            nivel.push({ limbo, residentes: res, todos: [...limbo, ...res], partes: this.partesDe(limbo, res) });
            this.primeraAdmisible ??= nivel[nivel.length - 1];
            if (uno || this.presupuesto.agotado) break;
          }
          if ((uno || this.presupuesto.agotado) && nivel.length) break;
        }
        if (nivel.length) yield nivel;
        // Agotado el presupuesto, con un nivel admisible ya basta.
        if (nivel.length && this.presupuesto.agotado) return;
      }
    }
  }

  private claveF(p: Partes): Vec {
    return [p.c5, p.c6, ...p.c7, ...p.c8, p.c9];
  }

  /**
   * Los conjuntos de descendentes que pueden dar el mejor candidato. Sin C3
   * relajado, C5–C9 van antes que cualquier criterio de parejas: basta el
   * primer nivel con alguno admisible y, dentro, los de mejor C5–C9. (Con C3
   * relajado no vale: ver `buscar`.)
   */
  private permitidas(): Bajada[] {
    if (this.permitidasCache) return this.permitidasCache;
    let res: Bajada[] = [];
    if (!this.completo) {
      for (const nivel of this.niveles(true)) {
        res = nivel;
        break;
      }
    } else {
      for (const nivel of this.niveles()) {
        let min: Vec | null = null;
        for (const b of nivel) {
          const k = this.claveF(b.partes);
          const c = min === null ? -1 : comparar(k, min);
          if (c < 0) {
            min = k;
            res = [b];
          } else if (c === 0) {
            res.push(b);
          }
        }
        break;
      }
    }
    this.permitidasCache = res;
    return res;
  }

  /** Valor óptimo hasta C7 (para el C8 del grupo anterior), o null. */
  mejorValor(): Vec | null {
    if (this.relajar) return this.buscar()?.clave ?? null;
    const p = this.permitidas();
    return p.length === 0 ? null : this.clave(cero(this.anchoCoste), p[0].partes);
  }

  // ─── Búsqueda ────────────────────────────────────────────────────────────

  /**
   * Unidades de una asignación húngara f × c: el bucle interno es f·c² sobre
   * vectores de ancho `anchoCoste`, más un fijo por preparar las matrices
   * (medido: en grupos pequeños el fijo es lo que más pesa).
   */
  private costeAsignacion(f: number, c: number): number {
    return 200 + (f * c * c * this.anchoCoste) / 2;
  }

  /**
   * Cota inferior (doblada) de cualquier emparejamiento completo de `js`:
   * la mejor asignación en la que cada uno elige un rival distinto de sí
   * mismo. Un emparejamiento es una de esas asignaciones (cada pareja cuenta
   * dos veces), así que el óptimo de la asignación es ≤ 2 × el del
   * emparejamiento.
   */
  private relajacion(js: J[]): Vec {
    const k = claveDe(js);
    const guardada = this.cacheRelajacion.get(k);
    if (guardada) return guardada;
    const ilegal = cero(this.anchoCoste);
    ilegal[0] = 1;
    this.presupuesto.gastar(this.costeAsignacion(js.length, js.length));
    const total = asignacionMinima(
      js.length,
      js.length,
      (i, k) => (i === k ? ilegal : this.costePar(js[i], js[k])),
      this.anchoCoste
    ).total;
    this.cacheRelajacion.set(k, total);
    return total;
  }

  private cotaDe(js: J[], bajadas: Bajada[]): Vec {
    let min: Vec | null = null;
    for (const b of bajadas) {
      const fuera = new Set(b.todos.map((j) => j.ficha));
      const k = this.clave(this.relajacion(js.filter((j) => !fuera.has(j.ficha))), b.partes, 2);
      if (min === null || comparar(k, min) < 0) min = k;
    }
    return min ?? [Infinity];
  }

  buscar(): Hallazgo | null {
    if (!this.relajar) return this.buscarEn(this.permitidas(), "", null);
    // Con C3 relajado sus violaciones van delante de C5–C9, así que un nivel
    // peor de descendentes puede ganar si viola C3 menos veces. Los niveles
    // van de mejor a peor en C5–C7 (nunca empatan), así que uno posterior
    // solo gana con menos violaciones; con 0 ya no hay nada mejor y se para.
    // Se recorren de uno en uno para no calcular los que no hacen falta.
    let mejor: Hallazgo | null = null;
    let n = 0;
    for (const nivel of this.niveles()) {
      mejor = this.buscarEn(nivel, `n${n++}`, mejor);
      // Agotado el presupuesto, el primero legal basta (sale como aproximado).
      if (mejor !== null && (mejor.clave[0] === 0 || this.presupuesto.agotado)) break;
    }
    return mejor;
  }

  /**
   * El mejor candidato cuyos descendentes están entre `permitidas`, o
   * `previo` si ninguno lo mejora (a igualdad gana el previo, que se generó
   * antes). `etiqueta` separa las cachés de llamadas con permitidas distintas.
   */
  private buscarEn(permitidas: Bajada[], etiqueta: string, previo: Hallazgo | null): Hallazgo | null {
    if (permitidas.length === 0) return previo;
    const cota = this.cotaDe(this.todos, permitidas);
    let mejor: Hallazgo | null = previo;
    // Se para al alcanzar la cota o, agotado el presupuesto, con el primero.
    const basta = () =>
      mejor !== null && (this.presupuesto.agotado || comparar(doble(mejor.clave), cota) <= 0);
    if (basta()) return mejor;

    const porLimbo = new Map<string, Bajada[]>();
    for (const b of permitidas) {
      const k = claveDe(b.limbo);
      porLimbo.set(k, [...(porLimbo.get(k) ?? []), b]);
    }
    const tamaños = [...new Set(permitidas.map((b) => b.limbo.length))].sort((x, y) => x - y);
    const res = this.residentes;

    // Art. 3.7: conjunto de MDP (M1 de mayor a menor) → transposiciones de S2
    // para el emparejamiento de MDP → el resto con sus propios S1R/S2R.
    for (const l of tamaños) {
      const m1 = this.mdps.length - l;
      for (const { s1, limbo } of this.conjuntosMdpPosibles(m1)) {
        const delLimbo = porLimbo.get(claveDe(limbo));
        if (!delLimbo) continue;
        const fMin = partesMinimas(delLimbo);
        const pila: Vec[] = [];
        const parar = recorrerTransposiciones(
          res.length,
          m1,
          (pre) => {
            this.presupuesto.gastar(1);
            const i = pre.length - 1;
            const c = this.costePar(s1[i], res[pre[i]]);
            if (c[0] !== 0) return false;
            pila[i] = i > 0 ? sumar(pila[i - 1], c) : c;
            return mejor === null || comparar(this.clave(pila[i], fMin), mejor.clave) < 0;
          },
          (pre) => {
            const usados = new Set(pre);
            const rm = res.filter((_, idx) => !usados.has(idx));
            const r = this.resolverResto(rm, limbo, delLimbo, etiqueta);
            if (r) {
              const costeMdp = m1 > 0 ? pila[m1 - 1] : cero(this.anchoCoste);
              const coste = sumar(costeMdp, r.coste);
              const clave = this.clave(coste, r.bajada.partes);
              if (mejor === null || comparar(clave, mejor.clave) < 0) {
                const paresMdp = s1.map((m, i) => [m, res[pre[i]]] as [J, J]);
                mejor = { clave, coste, pares: [...paresMdp, ...r.pares], bajada: r.bajada };
                this.mejorHastaAhora = mejor;
              }
            }
            return basta();
          }
        );
        if (parar) return mejor;
      }
    }
    return mejor;
  }

  /**
   * El resto (o el grupo homogéneo entero, Art. 3.6): mejor candidato y el
   * primero generado entre los iguales, comparando solo lo que depende del
   * resto (el emparejamiento de MDP ya está fijado y suma lo mismo).
   */
  private resolverResto(rm: J[], limbo: J[], delLimbo: Bajada[], etiqueta: string): Hallazgo | null {
    const clave = `${etiqueta}#${claveDe(limbo)}#${claveDe(rm)}`;
    if (this.cacheResto.has(clave)) return this.cacheResto.get(clave)!;
    const enRm = new Set(rm.map((j) => j.ficha));
    const permitidas = delLimbo.filter((b) => b.residentes.every((j) => enRm.has(j.ficha)));
    let mejor: Hallazgo | null = null;
    const tamaños = [...new Set(permitidas.map((b) => b.residentes.length))].sort((x, y) => x - y);

    for (const d of tamaños) {
      const conD = permitidas.filter((b) => b.residentes.length === d);
      const cota = this.cotaDe(rm, conD);
      const basta = () =>
        mejor !== null && (this.presupuesto.agotado || comparar(doble(mejor.clave), cota) <= 0);
      if (basta()) continue;
      const n1 = (rm.length - d) / 2;
      // Art. 4.1: BSN 1..r dentro del resto; S1R = los n1 primeros.
      const bsn1 = Array.from({ length: n1 }, (_, i) => i + 1);
      const bsn2 = Array.from({ length: rm.length - n1 }, (_, i) => n1 + i + 1);

      const probar = (b1: number[], b2: number[]): boolean => {
        const s1 = b1.map((b) => rm[b - 1]);
        const s2 = b2.map((b) => rm[b - 1]);
        // Filtrar y valorar cada conjunto de descendentes también cuesta: con
        // muchos que bajan, son miles por cada intercambio.
        this.presupuesto.gastar(conD.length * 5);
        const enS2 = new Set(s2.map((j) => j.ficha));
        const posibles = conD.filter((b) => b.residentes.every((j) => enS2.has(j.ficha)));
        // Solo interesa si mejora lo ya encontrado (a igualdad gana el primero).
        const objetivo = this.optimoDeS1(s1, s2, [], cero(this.anchoCoste), posibles, mejor?.clave ?? null, true);
        if (objetivo === null) return basta();
        // Hay mejora: la primera transposición que alcanza el óptimo de este S1.
        const pila: Vec[] = [];
        recorrerTransposiciones(
          s2.length,
          s1.length,
          (pre) => {
            this.presupuesto.gastar(1);
            const i = pre.length - 1;
            const c = this.costePar(s1[i], s2[pre[i]]);
            if (c[0] !== 0) return false;
            pila[i] = i > 0 ? sumar(pila[i - 1], c) : c;
            // Exacto: se entra solo si desde aquí aún se alcanza el objetivo.
            return this.optimoDeS1(s1, s2, pre, pila[i], posibles, objetivo, false) !== null;
          },
          (pre) => {
            const usados = new Set(pre);
            const quedan = s2.filter((_, i) => !usados.has(i));
            const b = posibles.find((x) => claveDe(x.residentes) === claveDe(quedan));
            if (!b) return false;
            const coste = pre.length > 0 ? pila[pre.length - 1] : cero(this.anchoCoste);
            const clave = this.clave(coste, b.partes);
            if (comparar(clave, objetivo) !== 0) return false;
            mejor = { clave, coste, pares: s1.map((j, i) => [j, s2[pre[i]]] as [J, J]), bajada: b };
            return true;
          }
        );
        return basta();
      };

      // Art. 3.6: transposiciones del S1R/S2R originales y luego intercambios.
      if (!probar(bsn1, bsn2)) {
        for (const x of intercambios(bsn1, bsn2)) if (probar(x.s1, x.s2)) break;
      }
    }
    this.cacheResto.set(clave, mejor);
    return mejor;
  }

  /**
   * El mejor valor alcanzable con este S1 frente a este S2 cuando ya están
   * fijadas las parejas de `prefijo` (con coste acumulado `acumulado`): para
   * cada conjunto de descendentes posible, una asignación de los que faltan
   * de S1 a los que quedan de S2. Es exacto, así que sirve de guía.
   *
   * Solo cuentan los valores que "sirven": < `limite` si `estricto` (buscar
   * una mejora), ≤ `limite` si no (comprobar que el objetivo se alcanza; ahí
   * basta el primero que sirva). Sin límite, todos. Devuelve null si ninguno.
   */
  private optimoDeS1(
    s1: J[],
    s2: J[],
    prefijo: number[],
    acumulado: Vec,
    posibles: Bajada[],
    limite: Vec | null,
    estricto: boolean
  ): Vec | null {
    this.presupuesto.gastar(posibles.length * 20);
    const sirve = (k: Vec) => limite === null || (estricto ? comparar(k, limite) < 0 : comparar(k, limite) <= 0);
    const usados = new Set(prefijo);
    const filas = s1.slice(prefijo.length);
    const libres = s2.filter((_, i) => !usados.has(i));
    const enLibres = new Set(libres.map((j) => j.ficha));
    let min: Vec | null = null;
    for (const b of posibles) {
      if (!b.residentes.every((j) => enLibres.has(j.ficha))) continue;
      // Lo que falte por emparejar no resta: si ya no sirve, no hace falta
      // resolver la asignación.
      if (!sirve(this.clave(acumulado, b.partes))) continue;
      const fuera = new Set(b.residentes.map((j) => j.ficha));
      const cols = libres.filter((j) => !fuera.has(j.ficha));
      if (cols.length !== filas.length) continue;
      this.presupuesto.gastar(this.costeAsignacion(filas.length, cols.length));
      const h = asignacionMinima(filas.length, cols.length, (i, k) => this.costePar(filas[i], cols[k]), this.anchoCoste);
      if (h.total[0] !== 0) continue;
      const k = this.clave(sumar(acumulado, h.total), b.partes);
      if (!sirve(k)) continue;
      if (!estricto) return k;
      if (min === null || comparar(k, min) < 0) min = k;
    }
    return min;
  }
}

/**
 * C4 (Art. 2.2): "siempre debe existir un emparejamiento que cumpla los
 * criterios absolutos para todos los que aún no están emparejados", es decir,
 * para los que bajan y los de los grupos inferiores.
 *
 * Se excluyen las parejas entre dos de los que bajan: desde aquí serán MDP
 * en todos los grupos siguientes, y un MDP solo juega contra residentes
 * (Art. 3.3). Con el grafo general (hayEmparejamientoCompleto) se aceptaba
 * una bajada que luego no se podía completar (en simulación: tres MDP y un
 * residente en el último grupo, con la única salida MDP contra MDP). Así la
 * comprobación es exacta: pasa si y solo si el proceso por grupos puede
 * terminar la ronda. No rechaza nada que el grafo general aceptara y que se
 * pudiera completar: cualquier emparejamiento completo de la ronda lo puede
 * producir el proceso (cada pareja se forma en el grupo del de menos puntos).
 * Con número impar, el descanso es un vértice más, unido a quien puede
 * descansar (C2) y, si se da `topeBye`, no pasa de esa puntuación (C5).
 */
export function sePuedeCompletar(
  bajan: JugadorHolandes[],
  resto: JugadorHolandes[],
  e: EntradaHolandes,
  relajarC3: boolean,
  topeBye?: number
): boolean {
  // Índices: primero el resto, luego los que bajan, y el descanso al final.
  const base = baseDelResto(resto, e, relajarC3);
  const m = resto.length;
  const n = m + bajan.length;
  const aristas = [...base.aristas];
  for (let i = 0; i < bajan.length; i++)
    for (let k = 0; k < m; k++) if (puedenJugar(bajan[i], resto[k], e, relajarC3)) aristas.push([m + i, k]);
  let total = n;
  if (n % 2 === 1) {
    total = n + 1;
    for (let i = 0; i < m; i++) if (puedeRecibirBye(resto[i], topeBye)) aristas.push([i, n]);
    for (let i = 0; i < bajan.length; i++) if (puedeRecibirBye(bajan[i], topeBye)) aristas.push([m + i, n]);
  }
  const inicial = [...base.pareja, ...new Array<number>(total - m).fill(-1)];
  return emparejamientoMaximo(total, aristas, inicial).every((p) => p !== -1);
}

/**
 * Un emparejamiento máximo de los de abajo entre ellos, calculado una vez
 * por ronda: el C4 se comprueba para muchos conjuntos de descendentes con el
 * mismo resto, y partiendo de él solo hay que buscar caminos de aumento
 * desde los que bajan (y el descanso). El resultado es el mismo.
 */
const basesDelResto = new WeakMap<EntradaHolandes, Map<string, { aristas: [number, number][]; pareja: number[] }>>();

function baseDelResto(resto: JugadorHolandes[], e: EntradaHolandes, relajarC3: boolean) {
  let porRonda = basesDelResto.get(e);
  if (!porRonda) {
    porRonda = new Map();
    basesDelResto.set(e, porRonda);
  }
  const clave = `${relajarC3 ? 1 : 0}:${resto.map((j) => j.ficha).join("|")}`;
  let base = porRonda.get(clave);
  if (!base) {
    const aristas: [number, number][] = [];
    for (let i = 0; i < resto.length; i++)
      for (let k = i + 1; k < resto.length; k++)
        if (puedenJugar(resto[i], resto[k], e, relajarC3)) aristas.push([i, k]);
    base = { aristas, pareja: emparejamientoMaximo(resto.length, aristas) };
    porRonda.set(clave, base);
  }
  return base;
}

/** Mínimo componente a componente: cota de cualquiera de las bajadas. */
function partesMinimas(bs: Bajada[]): Partes {
  const minV = (vs: Vec[]) => vs[0].map((_, i) => Math.min(...vs.map((v) => v[i])));
  return {
    c5: Math.min(...bs.map((b) => b.partes.c5)),
    c6: Math.min(...bs.map((b) => b.partes.c6)),
    c7: minV(bs.map((b) => b.partes.c7)),
    c8: minV(bs.map((b) => b.partes.c8)),
    c9: Math.min(...bs.map((b) => b.partes.c9)),
    c14: Math.min(...bs.map((b) => b.partes.c14)),
    c16: Math.min(...bs.map((b) => b.partes.c16)),
  };
}

/**
 * Empareja un grupo (Art. 3). Devuelve las parejas (la primera de cada una
 * es la de S1) y los que bajan, ordenados por el Art. 1.2; o null si ningún
 * candidato cumple C1–C4 (o, en el último grupo, nadie puede descansar).
 *
 * Presupuesto (ver PRESUPUESTO_TRABAJO): si se agota con algún candidato
 * legal ya encontrado, devuelve el mejor con `aproximado: true`; si se agota
 * sin ninguno, lanza `PresupuestoAgotado`. `limiteTrabajo` solo lo cambian
 * las pruebas.
 */
export function emparejarGrupo(ctx: ContextoGrupo, limiteTrabajo = PRESUPUESTO_TRABAJO): ResultadoGrupo | null {
  const presupuesto = new Presupuesto(limiteTrabajo, Math.ceil(limiteTrabajo / 3));
  const motor = new Motor(ctx, "completo", presupuesto);
  let h: Hallazgo | null;
  try {
    h = motor.buscar();
  } catch (x) {
    if (!(x instanceof SinReserva)) throw x;
    presupuesto.sinLimite();
    h = motor.mejorHastaAhora ?? (motor.primeraAdmisible && motor.candidatoDirecto(motor.primeraAdmisible));
    if (!h) throw new PresupuestoAgotado();
  }
  if (!h) {
    // Con el presupuesto agotado, un "no hay" no está demostrado.
    if (presupuesto.agotado) throw new PresupuestoAgotado();
    return null;
  }
  return { pares: h.pares, bajan: [...h.bajada.todos].sort(porClasificacion), aproximado: presupuesto.agotado };
}

/**
 * Vector de calidad de un candidato que ya cumple C1–C4; menor es mejor en
 * orden lexicográfico. Forma:
 *   [C3?] C5, C6, C7 × n, C8 × anchoC8, C9, C10, C11, C12, C13, C14, C15,
 *   C16, C17, C18 × k, C19 × k, C20 × k, C21 × k
 * donde n es el tamaño del grupo, C3 solo aparece con `relajarC3`, C7 es la
 * lista de puntos de los descendentes de mayor a menor, C8 es
 * [sin solución, C3?, C5, C6, C7…] del grupo siguiente, y C18–C21 cuentan
 * cuántas veces sale cada diferencia de puntos posible, de la mayor a la
 * menor (k = diferencias distintas entre MDP y residentes).
 */
export function vectorCalidad(candidato: ResultadoGrupo, ctx: ContextoGrupo): number[] {
  return evaluadorDeCalidad(ctx)(candidato);
}

/**
 * Lo mismo que `vectorCalidad`, pero reutilizando los cálculos (sobre todo
 * el C8, que mira el grupo siguiente) para evaluar muchos candidatos del
 * mismo grupo. Lo usan las pruebas que enumeran candidatos uno a uno.
 */
export function evaluadorDeCalidad(ctx: ContextoGrupo): (candidato: ResultadoGrupo) => number[] {
  const m = new Motor(ctx, "completo", new Presupuesto(Infinity, 0));
  const mdps = new Set(ctx.mdps.map((j) => j.ficha));
  return (candidato) => {
    let coste = cero(m.anchoCoste);
    for (const [a, b] of candidato.pares) coste = sumar(coste, m.costePar(a, b));
    const limbo = candidato.bajan.filter((j) => mdps.has(j.ficha));
    const residentes = candidato.bajan.filter((j) => !mdps.has(j.ficha));
    return m.clave(coste, m.partesDe(limbo, residentes));
  };
}
