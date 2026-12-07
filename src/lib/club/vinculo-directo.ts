/**
 * DAR ACCESO DIRECTO A UNA CUENTA SIN FICHA (2026-12-06, petición del propietario: "que
 * todo se pueda autogestionar desde la app").
 *
 * El camino normal es que el socio se busque en `/club/vincular` y la junta apruebe. Pero
 * esa lista sale del ORDEN DE FUERZA, y quien entra al club después de que la FACV lo
 * publique no está en él. Hasta ahora la junta le creaba la ficha a mano y... el socio
 * seguía sin encontrarse, porque una ficha creada sin meterla en el orden de fuerza no
 * sale en esa lista. Se quedaba atascado hasta que la FACV lo publicara.
 *
 * Ahora la junta, desde Vinculaciones → "Cuentas sin ficha", elige la ficha de esa cuenta
 * (o la crea ahí mismo y luego la elige) y la cuenta queda vinculada al momento.
 *
 * Reglas PURAS aquí; la acción (`vincularCuentaDirecto`) lee los datos y las aplica.
 */

export type CuentaParaVincular = { id: string; player_id: string | null } | null;
export type FichaParaVincular = {
  id: string;
  activo: boolean | null;
  de_prueba: boolean | null;
  invitado: boolean | null;
} | null;

/**
 * Por qué no se puede vincular esta cuenta a esta ficha, o null si se puede.
 *
 * - `otraCuenta`: la ficha ya es de otra cuenta (la base además lo impide: `player_id`
 *   es único en `profiles`).
 * - `otraSolicitud`: otra cuenta ha pedido ESA ficha y está esperando: decidir aquí sería
 *   quitársela por la puerta de atrás. Se resuelve primero su solicitud.
 */
export function motivoParaNoVincular(d: {
  cuenta: CuentaParaVincular;
  ficha: FichaParaVincular;
  otraCuenta: boolean;
  otraSolicitud: boolean;
}): string | null {
  if (!d.cuenta) return "Esa cuenta ya no existe.";
  if (d.cuenta.player_id) return "Esa cuenta ya tiene ficha: ya puede entrar.";
  if (!d.ficha) return "Esa ficha ya no existe.";
  if (d.ficha.de_prueba) return "Esa es una ficha de pruebas: no es de nadie.";
  if (d.ficha.invitado) {
    return "Esa ficha es de un invitado de un torneo. Hazlo socio primero con «Crear la ficha de un socio nuevo» (con el mismo nombre) y luego elígela.";
  }
  if (d.ficha.activo === false) {
    return "Esa ficha está de baja. Reactívala desde su ficha de socio y luego elígela.";
  }
  if (d.otraCuenta) return "Esa ficha ya es de otra cuenta.";
  if (d.otraSolicitud) {
    return "Otra cuenta ha pedido esa ficha y está esperando: resuelve primero su solicitud, arriba.";
  }
  return null;
}

/**
 * Por qué no se puede APROBAR una solicitud de `/club/vinculaciones`, o null si se puede
 * (auditoría del 2026-12-07).
 *
 * La RLS (`link_requests: crear la propia`, 0001) deja a cualquier cuenta crear su propia
 * solicitud llamando a la base directamente, sin pasar por las comprobaciones de
 * `/club/vincular`. Aprobar tiene que repetirlas, o un socio YA vinculado podía pedir la
 * ficha de otro y quedarse con ella si la junta aprobaba fiándose del correo; o un
 * invitado de un torneo acababa con cuenta.
 *
 * Las mismas reglas que el vínculo directo, salvo "otra cuenta la ha pedido": aquí la
 * solicitud que se aprueba ES una de esas, y las demás se rechazan al aprobarla.
 */
export function motivoParaNoAprobarSolicitud(d: {
  cuenta: CuentaParaVincular;
  ficha: FichaParaVincular;
  otraCuenta: boolean;
}): string | null {
  return motivoParaNoVincular({ ...d, otraSolicitud: false });
}
