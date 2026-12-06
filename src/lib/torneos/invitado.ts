/**
 * Jugadores invitados en los torneos del club (0061): alguien que NO es del club, creado
 * por la junta desde el torneo con su nombre y, si se sabe, su ELO. Es una ficha de
 * `players` con `invitado = true`, sin cuenta: sus resultados los apunta el rival o la
 * junta, como con cualquier socio que no usa la app.
 *
 * Reglas puras: la acción `crearInvitado` (jugar/torneos/actions.ts) las usa, y aquí se
 * prueban sin base.
 */

export const NOMBRE_MIN = 3;
export const NOMBRE_MAX = 80;
export const ELO_MIN = 0;
export const ELO_MAX = 3500;

export type DatosInvitado = { nombre: string; elo: number | null };

/**
 * Limpia y comprueba lo escrito en el formulario. El nombre se deja con un solo espacio
 * entre palabras; el ELO vacío es "no se sabe" (null), no 0.
 */
export function validarInvitado(nombreEscrito: string, eloEscrito: string): DatosInvitado | { error: string } {
  const nombre = nombreEscrito.replace(/\s+/g, " ").trim();
  if (nombre.length < NOMBRE_MIN) return { error: "Escribe el nombre del invitado (nombre y apellido)." };
  if (nombre.length > NOMBRE_MAX) return { error: `El nombre es demasiado largo (máximo ${NOMBRE_MAX} letras).` };
  if (!/\p{L}/u.test(nombre)) return { error: "El nombre tiene que llevar letras." };

  const eloLimpio = eloEscrito.trim();
  if (eloLimpio === "") return { nombre, elo: null };
  if (!/^\d{1,4}$/.test(eloLimpio)) return { error: "El ELO tiene que ser un número entero, o déjalo vacío." };
  const elo = Number(eloLimpio);
  if (elo < ELO_MIN || elo > ELO_MAX) return { error: `El ELO tiene que estar entre ${ELO_MIN} y ${ELO_MAX}.` };
  return { nombre, elo };
}

/**
 * Normaliza un nombre para ver si ya existe: sin tildes, en minúsculas y con las palabras
 * en orden. Así "Pérez García, Juan" y "juan perez garcia" son el mismo.
 */
export function claveDeNombre(nombre: string): string {
  return nombre
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
    .sort()
    .join(" ");
}
