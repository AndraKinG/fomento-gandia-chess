import { alcanza, type Rango } from "@/lib/asistente/rangos";

/**
 * La guía de la app: qué hay y qué puede hacer cada uno.
 *
 * UNA SOLA FUENTE PARA DOS BOCAS: de aquí leen la pantalla "¿Qué puedes hacer
 * aquí?" del perfil Y el mapa de la app que se le da al asistente. Antes el
 * asistente llevaba el suyo escrito a mano en `instrucciones.ts`, y dos textos
 * que cuentan lo mismo en dos sitios acaban contando cosas distintas.
 *
 * RECORTADA POR RANGO con la misma escala del asistente (`rangos.ts`): a un
 * jugador no se le enseña la sección de admin — ni en pantalla ni en lo que el
 * modelo ve, que lo que no ve no lo puede mencionar. Los CARGOS SE ACUMULAN
 * (un admin ve también lo de junta y jugador), así que basta el mínimo.
 *
 * TEXTOS CORTOS a propósito (regla del propietario): qué es y qué haces ahí,
 * sin razonar el reglamento. El detalle se pregunta al asistente, que para eso
 * comparte esta misma guía.
 */

export type SeccionGuia = {
  clave: string;
  icono: string;
  titulo: string;
  /** Rango mínimo que la ve. */
  rango: Rango;
  /** Qué es, en una línea. */
  que: string;
  /** Qué puedes hacer ahí, una cosa por punto. */
  puntos: string[];
};

export const GUIA: readonly SeccionGuia[] = [
  {
    clave: "inicio",
    icono: "🏠",
    titulo: "Inicio",
    rango: "jugador",
    que: "Lo que está pasando en el club, de un vistazo.",
    puntos: [
      "Próximas jornadas y torneos",
      "«Estás convocado»: si te han puesto en una convocatoria, con tu equipo, tablero y hora",
      "Torneos del club en marcha",
      "Accesos a lo que tengas pendiente",
    ],
  },
  {
    clave: "interclubs",
    icono: "🛡️",
    titulo: "Interclubs",
    rango: "jugador",
    que: "La liga por equipos de la FACV: equipos, calendario y orden de fuerza.",
    puntos: [
      "Calendario de cada equipo con el acta tablero a tablero",
      "Marcar tu disponibilidad para las jornadas",
      // Decía "Orden de fuerza oficial, por número o por ELO". Las dos mitades se
      // quedaron viejas el 2026-08-26: la pantalla ya no se llama "oficial" —el ELO
      // oficial es el FIDE— y la ordenación por ELO se fue con la lista de socios.
      "El orden de fuerza que manda en las convocatorias",
      "Compartir una jornada por WhatsApp con la fecha y la sede",
      "Cuadrar los coches para las jornadas fuera, entre los convocados y el capitán",
      "Temporadas pasadas, con el desplegable de arriba",
      // El rango de capitán no tiene sección propia (la escala de rangos es
      // jugador/junta/admin): se cuenta aquí, que es donde lo usa (2026-12-01).
      "Si eres capitán: la convocatoria, con aviso si incumple el reglamento, el acta tablero a tablero y la sede de la jornada",
    ],
  },
  {
    clave: "socios",
    icono: "👥",
    titulo: "Socios del club",
    rango: "jugador",
    que: "Todos los socios con su ELO y su ficha. Se entra desde Inicio.",
    puntos: [
      "Ver la ficha de cualquiera: foto, aperturas y sus partidas",
      "Están TODOS, también quien entró a mitad de temporada",
      "Tu mote y tu ELO estimado se cambian en tu propia ficha",
    ],
  },
  {
    clave: "torneos",
    icono: "🏆",
    titulo: "Torneos",
    rango: "jugador",
    que: "El calendario de torneos de fuera (FACV) y su logística.",
    puntos: [
      "Decir si vas a cada torneo",
      "Cuadrar los coches para ir",
      "Compartirlo por WhatsApp con quién va y si queda sitio en un coche",
      "Los torneos del club NO están aquí: están en Jugar",
    ],
  },
  {
    clave: "jugar",
    icono: "♟️",
    titulo: "Jugar",
    rango: "jugador",
    que: "Todo lo que se juega en la app: retos y torneos del club.",
    puntos: [
      "Retar a cualquier socio conectado (el punto verde lo dice)",
      "Cadencia de siempre o a tu medida, y color a elegir o al azar",
      // Decía "y ranking de ELO propio". Fuera con el ELO interno el 2026-08-13: la
      // guía es lo primero que lee un socio nuevo, así que prometer una pantalla que
      // ya no existe es peor aquí que en cualquier otro sitio.
      "Torneos del club: apúntate tú con «Apuntarme» mientras la inscripción esté abierta",
      "Tu partida del torneo: «Jugar aquí» se la pide a tu rival y, cuando acepta, entráis los dos con los colores y el ritmo del torneo",
      "Si la jugáis en el club, apunta el resultado (Gané, Tablas o Perdí) y tu rival lo confirma",
      "¿No puedes venir a una ronda de un suizo? Pide descanso antes de que se empareje: los primeros valen medio punto",
      "Si tienes que dejar un suizo a medias, «Me retiro»: lo jugado cuenta",
      "Rondas, resultados y clasificación se actualizan solos, sin recargar",
      "Al acabar una partida, guárdala en el repositorio si quieres: no se guarda sola",
      "Compartir un torneo del club para que se apunte más gente",
    ],
  },
  {
    clave: "organizar-torneos",
    icono: "🗂️",
    titulo: "Organizar torneos del club",
    rango: "junta",
    que: "Crear y llevar los torneos del club desde Jugar → Torneos.",
    puntos: [
      "Suizo con el sistema holandés de la FIDE (nunca repite rival) o liguilla, con su ritmo de juego",
      "Apuntar o quitar inscritos; los socios también se apuntan solos",
      "Añadir invitados que no son del club, con su nombre y su ELO: juegan el torneo pero no salen en los socios",
      "Torneos por parejas (suizo o liguilla): la junta forma cada pareja con su tablero 1 y su tablero 2; gana el encuentro quien más puntos suma (2 ganar, 1 empatar)",
      "Generar cada ronda cuando la anterior tenga todos los resultados",
      "Poner la hora de la ronda (hora de Madrid): a quien juega le llega un aviso una hora antes",
      "Apuntar incomparecencias (no vino blancas, negras o ninguno): no cuentan como partida jugada",
      "Descansos pedidos, retiradas e incorporaciones con el torneo empezado; la regla del medio punto se elige al crearlo",
      "Cambiar a mano los emparejamientos de la última ronda antes de que se juegue, con aviso si repite rival o rompe colores",
      "Corregir resultados, borrar la última ronda y cerrar el torneo, que deja la crónica en borrador",
      "O llevarlo en ChessPairings: pega su enlace y la app enseña allí rondas y clasificación",
    ],
  },
  {
    clave: "partidas",
    icono: "📖",
    titulo: "Partidas",
    rango: "jugador",
    que: "El repositorio compartido de partidas del club.",
    puntos: [
      "Subir las tuyas moviendo piezas o pegando el PGN",
      "Reproducir cualquiera y analizarla con motor",
      "Buscar por nombre e importar de Lichess o Chess.com",
    ],
  },
  {
    clave: "perfil",
    icono: "👤",
    titulo: "Perfil",
    rango: "jugador",
    que: "Tu ficha y tu experiencia en la app.",
    puntos: [
      "Foto y aperturas favoritas, que salen en tu ficha de socio",
      "Colores del tablero y juego de piezas, a tu gusto",
      "Tema claro u oscuro y qué avisos quieres recibir",
    ],
  },
  {
    clave: "avisos",
    icono: "🔔",
    titulo: "Avisos",
    rango: "jugador",
    que: "Todo lo que te ha pasado en el club, en una bandeja.",
    puntos: [
      "Retos, resultados y novedades, con su enlace",
      "Notificaciones en el móvil si las activas en el perfil",
      "En iPhone hay que instalar la app antes para recibirlas",
    ],
  },
  {
    clave: "asistente",
    icono: "💬",
    titulo: "Asistente",
    rango: "jugador",
    que: "El botón flotante de abajo a la derecha.",
    puntos: [
      "Pregúntale de ajedrez o del club: consulta los datos reales",
      "Sabe usar la app: si no encuentras algo, pregúntale dónde está",
    ],
  },
  {
    clave: "vinculaciones",
    icono: "🔗",
    titulo: "Vinculaciones pendientes",
    rango: "junta",
    que: "Quién dice ser quién, para darle acceso. Se entra desde el perfil.",
    puntos: [
      "Aprobar que un socio es quien dice: hasta entonces NO puede entrar",
      "Rechazar si algo no cuadra; el socio puede volver a pedirlo",
      "Es lo más urgente de la junta: al otro lado hay alguien esperando",
    ],
  },
  {
    clave: "noticias",
    icono: "📰",
    titulo: "Noticias del club",
    rango: "jugador",
    que: "Las noticias de la web del club, firmadas por el club.",
    puntos: [
      "Proponer una noticia (una al día) con texto y foto opcional; se llega desde el perfil",
      "Ver en qué estado están tus propuestas",
      "Las publicadas salen en la web pública del club, en Noticias",
    ],
  },
  {
    clave: "web",
    icono: "🌐",
    titulo: "La web del club",
    rango: "jugador",
    que: "La portada pública del Fomento, para quien todavía no es socio.",
    puntos: [
      "Qué hacemos, dónde jugamos y cómo apuntarse",
      "Las noticias del club, que también encuentra Google",
      "Pásasela a quien quiera venir a jugar: es la puerta de entrada",
      "Para descargar la app en otro móvil: la página /app de la web",
    ],
  },
  {
    clave: "revisar-noticias",
    icono: "✍️",
    titulo: "Revisar noticias",
    rango: "junta",
    que: "Nada sale en la web sin que lo apruebe la junta. Se entra desde el perfil.",
    puntos: [
      "Llegan como borrador: propuestas de socios, la crónica del Interclubs (los lunes) y el resumen al acabar un torneo del club",
      "Editar, publicar, retirar o descartar; el enlace de una publicada no cambia al editarla",
      "Fotos de menores, solo con permiso de su familia",
    ],
  },
  {
    clave: "solicitudes",
    icono: "📥",
    titulo: "Solicitudes de ingreso",
    rango: "junta",
    que: "Las altas de socios nuevos, que aprueba la junta.",
    puntos: [
      "Revisar y aprobar solicitudes de ingreso al club",
      "Se llega desde el perfil; avisa cuando hay pendientes",
    ],
  },
  {
    clave: "admin",
    icono: "⚙️",
    titulo: "Administración",
    rango: "admin",
    que: "La gestión del club entera, solo para el administrador.",
    puntos: [
      "Orden de fuerza, calendario y actas: importar y sincronizar",
      "Abrir la temporada nueva del Interclubs (ELO de los socios), con el número del calendario de la FACV",
      "Vinculaciones de cuentas, roles y código de acceso",
      "Equipos y capitanes de la temporada; «Editar equipo» para cambiar nombre, categoría, margen o tableros",
      "«Pedir disponibilidad ahora» para las jornadas de los próximos 7 días, sin esperar al lunes",
      "Actualización de ELO, notificaciones y datos de uso",
    ],
  },
];

/** Las secciones que le tocan a un rango, en el orden de la navegación. */
export function guiaPara(rango: Rango): SeccionGuia[] {
  return GUIA.filter((s) => alcanza(rango, s.rango));
}

/**
 * La misma guía dicha para el MODELO: es el bloque "qué hay en la aplicación"
 * de las instrucciones del asistente. Filtrada por el mismo rango que la
 * pantalla — lo que el modelo no ve, no lo puede mencionar ni explicar.
 */
export function guiaParaElModelo(rango: Rango): string {
  return guiaPara(rango)
    .map((s) => `- ${s.titulo}: ${s.que} ${s.puntos.join("; ")}.`)
    .join("\n");
}
