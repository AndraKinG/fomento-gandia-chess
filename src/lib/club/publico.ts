/**
 * Lo que la web pública cuenta del club. ÚNICO sitio con estos datos: la portada los lee
 * de aquí, y lo que falte se rellena aquí y en ningún otro lado. La sede va aparte, en
 * `sede.ts`, porque también la usa `/unirse`.
 *
 * TODO LO QUE ESTÁ A `null` ESTÁ PENDIENTE DE CONFIRMAR CON EL PRESIDENTE (2026-11-30).
 * Mientras siga a `null`, la portada NO lo inventa: en su sitio dice "escríbenos y te
 * contamos" y manda al formulario de `/unirse`. La web la ve Google, y un horario
 * inventado acaba con alguien en la puerta un día que no hay nadie.
 *
 * NO SE PUBLICA, aunque aparezca en el blog viejo del club (ajedrezgandia.blogspot.com,
 * parado desde 2019): el correo y el teléfono que salen allí son de personas concretas,
 * y el repositorio es público. El contacto tiene que ser uno que el club quiera dar.
 */

/** Equipos en los Interclubs de la FACV. ACTUALIZAR AL ARRANCAR CADA TEMPORADA: con un
 *  ascenso o un descenso la categoría cambia (skill `arrancar-temporada`). */
export const EQUIPOS = [
  { nombre: "Equipo A", categoria: "1ª Autonómica Sur" },
  { nombre: "Equipo B", categoria: "1ª Provincial Valencia Sur" },
  { nombre: "Equipo C", categoria: "2ª Provincial Valencia Sur" },
] as const;

export const CLUB = {
  nombre: "Fomento de Gandia",
  nombreCompleto: "Club de Ajedrez Fomento de Gandia",
  /** Redondeado a propósito: 42 socios activos el 2026-11-30. Un número exacto
   *  caducaría con la primera alta o baja; "más de cuarenta" aguanta. */
  socios: "más de cuarenta",
  /** Cuándo se juega la liga por equipos: la jornada es el sábado y el Interclubs va de
   *  enero a marzo (calendario de la FACV). */
  liga: "los sábados, de enero a marzo",

  // ── PENDIENTE: preguntar al presidente ──────────────────────────────────────────
  /** Días y horas en que se puede ir a jugar al local. Ej.: "Martes y viernes, de 18:00
   *  a 21:00". */
  horario: null as string | null,
  /** Contacto oficial que el club quiera publicar. */
  contacto: null as { email?: string; telefono?: string } | null,
  /** Año de fundación del club. */
  fundacion: null as number | null,
  /** La escuela de ajedrez. El blog (2019) habla de clases de 6 a 18 años con monitores
   *  titulados por la FACV; hay que confirmar si sigue y con qué horario y precio. */
  escuela: null as { edades: string; horario?: string; precio?: string } | null,
};
