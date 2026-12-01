/**
 * Qué móvil (o ordenador) tiene delante el socio, para decirle cómo instalar la app.
 *
 * Es PURO: no toca `window`. Quien llama le pasa un `Entorno` ya leído del navegador,
 * y así se puede probar con user agents reales. Antes vivía dentro de `InstalarApp`.
 */

export type Dispositivo =
  /** Ejecutándose COMO app. Es lo único que se puede afirmar con certeza. */
  | "pwa"
  /** iPhone/iPad en Safari: instrucciones, que es todo lo que Apple permite. */
  | "iphone"
  /** iPhone/iPad en un navegador que NO es Safari: ahí NO se puede instalar. */
  | "iphoneSinSafari"
  /** Navegador DENTRO de otra app (WhatsApp, Instagram…): no puede instalar. */
  | "appExterna"
  /**
   * Android en un navegador de verdad (Chrome, Samsung Internet, Firefox…): se puede
   * con el botón si el navegador da el aviso, y si no, desde su menú.
   */
  | "android"
  /**
   * Todo lo demás: Windows, Mac, Linux. Solo Chrome y Edge pueden tenerla como app
   * (ver `escritorioConChromeOEdge`); en el resto, mejor el móvil.
   */
  | "ordenador";

export type NavegadorAndroid = "chrome" | "samsung" | "firefox" | "otro";

export type Entorno = {
  ua: string;
  /** `navigator.platform` */
  plataforma: string;
  /** `navigator.maxTouchPoints` */
  puntosTactiles: number;
  /** Ejecutándose como app instalada (`display-mode: standalone` o `navigator.standalone`). */
  standalone: boolean;
};

/**
 * ¿Estamos dentro del navegador de otra app?
 *
 * ESTO IMPORTA MÁS QUE NADA EN LA PRÁCTICA: el enlace del club se reparte por
 * WhatsApp, y al tocarlo NO se abre Chrome ni Safari — se abre el navegador
 * interno de WhatsApp, que no puede instalar nada. Un socio hace todo bien y no
 * le sale el botón; sin decírselo, concluye que la app está rota.
 */
function esAppExterna(ua: string): boolean {
  return /FBAN|FBAV|FB_IAB|Instagram|WhatsApp|Line\/|Twitter|TikTok|MicroMessenger|; wv\)/i.test(ua);
}

function esApple(e: Entorno): boolean {
  // El iPad moderno se declara "MacIntel" con dedos, de ahí la segunda comprobación.
  return /iphone|ipad|ipod/i.test(e.ua) || (e.plataforma === "MacIntel" && e.puntosTactiles > 1);
}

export function detectarDispositivo(e: Entorno): Dispositivo {
  if (e.standalone) return "pwa";

  if (esApple(e)) {
    // En iOS solo Safari puede añadir a la pantalla de inicio: Chrome y Firefox
    // de iPhone (CriOS/FxiOS) y los navegadores dentro de otras apps, no.
    const enSafari = !/CriOS|FxiOS|EdgiOS/i.test(e.ua) && !esAppExterna(e.ua);
    return enSafari ? "iphone" : "iphoneSinSafari";
  }
  if (esAppExterna(e.ua)) return "appExterna";
  return /android/i.test(e.ua) ? "android" : "ordenador";
}

/** Qué navegador es, en un Android: cada uno tiene su propio menú para instalar. */
export function navegadorAndroid(ua: string): NavegadorAndroid {
  if (/SamsungBrowser/i.test(ua)) return "samsung";
  if (/Firefox\//i.test(ua)) return "firefox";
  // Opera, Edge, Brave con marca propia… llevan "Chrome" también: se descartan antes.
  if (/OPR\/|EdgA\/|Opera|DuckDuckGo|Vivaldi/i.test(ua)) return "otro";
  if (/Chrome\//i.test(ua)) return "chrome";
  return "otro";
}

/**
 * El enlace que saca al socio del navegador de la otra app y lo lleva al bueno,
 * con la MISMA página.
 *
 * `intent://` es el esquema de Android para "ábreme esto con esta app": funciona
 * desde un WebView y es la vía documentada. En iOS no hay equivalente oficial;
 * `x-safari-https:` funciona en la práctica desde hace años pero NO está
 * documentado, así que se intenta y punto.
 */
export function enlaceNavegadorBueno(url: string, e: Entorno): string {
  // SIN EL `#…`: en el `intent://` solo puede haber un `#`, el de `#Intent;…`, y una
  // dirección con ancla (`/app#x`) lo dejaba roto. El ancla no hace falta para nada.
  const sinAncla = url.replace(/#.*$/, "");
  if (esApple(e)) return sinAncla.replace(/^https:/, "x-safari-https:");
  const sinEsquema = sinAncla.replace(/^https?:\/\//, "");
  return `intent://${sinEsquema}#Intent;scheme=https;package=com.android.chrome;end`;
}

/**
 * ¿Es Chrome o Edge, en un ordenador? Son los que pueden tenerla como app (el icono de
 * la barra de direcciones). Firefox y Safari de Mac no tienen esa opción: enseñarles
 * los pasos de Chrome sería mandarles a buscar un botón que no existe.
 *
 * Opera y compañía también llevan "Chrome/" en el user agent, pero su menú es otro: se
 * descartan antes, como en `navegadorAndroid`.
 */
export function escritorioConChromeOEdge(ua: string): boolean {
  if (/OPR\/|Opera|Vivaldi|YaBrowser|SamsungBrowser/i.test(ua)) return false;
  return /Edg\/|Chrome\//.test(ua);
}
