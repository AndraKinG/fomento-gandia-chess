import { describe, expect, it } from "vitest";
import {
  detectarDispositivo,
  enlaceNavegadorBueno,
  escritorioConChromeOEdge,
  navegadorAndroid,
  type Entorno,
} from "./dispositivo";

const UA_IPHONE_SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1";
const UA_IPHONE_CHROME =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.6099.119 Mobile/15E148 Safari/604.1";
const UA_IPHONE_INSTAGRAM =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 312.0.0.22.114";
const UA_MAC_SAFARI =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Safari/605.1.15";
const UA_ANDROID_CHROME =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";
const UA_ANDROID_WHATSAPP =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36 WhatsApp/2.23.20";
const UA_WINDOWS_CHROME =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
const UA_SAMSUNG =
  "Mozilla/5.0 (Linux; Android 13; SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/23.0 Chrome/115.0.0.0 Mobile Safari/537.36";
const UA_FIREFOX =
  "Mozilla/5.0 (Android 14; Mobile; rv:121.0) Gecko/121.0 Firefox/121.0";
const UA_ANDROID_INSTAGRAM =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36 Instagram 312.0.0.32.112 Android";
const UA_WINDOWS_EDGE =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.2210.91";
const UA_WINDOWS_FIREFOX =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:121.0) Gecko/20100101 Firefox/121.0";
const UA_WINDOWS_OPERA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 OPR/106.0.0.0";
const UA_OPERA =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36 OPR/76.0.0.0";

function entorno(ua: string, resto: Partial<Entorno> = {}): Entorno {
  return { ua, plataforma: "", puntosTactiles: 0, standalone: false, ...resto };
}

describe("detectarDispositivo", () => {
  it("dentro de la app instalada es pwa, aunque el UA sea de iPhone", () => {
    expect(detectarDispositivo(entorno(UA_IPHONE_SAFARI, { standalone: true }))).toBe("pwa");
  });
  it("iPhone con Safari", () => {
    expect(detectarDispositivo(entorno(UA_IPHONE_SAFARI, { plataforma: "iPhone", puntosTactiles: 5 }))).toBe("iphone");
  });
  it("iPhone con Chrome (CriOS) no puede instalar", () => {
    expect(detectarDispositivo(entorno(UA_IPHONE_CHROME))).toBe("iphoneSinSafari");
  });
  it("iPhone dentro de Instagram no puede instalar", () => {
    expect(detectarDispositivo(entorno(UA_IPHONE_INSTAGRAM))).toBe("iphoneSinSafari");
  });
  it("el iPad moderno (MacIntel con dedos) cuenta como iphone", () => {
    expect(detectarDispositivo(entorno(UA_MAC_SAFARI, { plataforma: "MacIntel", puntosTactiles: 5 }))).toBe("iphone");
  });
  it("un Mac sin pantalla tactil es un ordenador", () => {
    expect(detectarDispositivo(entorno(UA_MAC_SAFARI, { plataforma: "MacIntel", puntosTactiles: 0 }))).toBe("ordenador");
  });
  it("Android con WebView y WhatsApp es appExterna", () => {
    expect(detectarDispositivo(entorno(UA_ANDROID_WHATSAPP))).toBe("appExterna");
  });
  it("Android con Chrome", () => {
    expect(detectarDispositivo(entorno(UA_ANDROID_CHROME))).toBe("android");
  });
  it("Windows con Chrome es ordenador", () => {
    expect(detectarDispositivo(entorno(UA_WINDOWS_CHROME))).toBe("ordenador");
  });
});

describe("navegadorAndroid", () => {
  it("distingue los navegadores", () => {
    expect(navegadorAndroid(UA_SAMSUNG)).toBe("samsung");
    expect(navegadorAndroid(UA_FIREFOX)).toBe("firefox");
    expect(navegadorAndroid(UA_ANDROID_CHROME)).toBe("chrome");
    expect(navegadorAndroid(UA_OPERA)).toBe("otro");
  });
});

describe("enlaceNavegadorBueno", () => {
  it("iPhone: x-safari-https", () => {
    expect(enlaceNavegadorBueno("https://x.app/app", entorno(UA_IPHONE_INSTAGRAM))).toBe("x-safari-https://x.app/app");
  });
  it("Android: intent hacia Chrome", () => {
    expect(enlaceNavegadorBueno("https://x.app/app", entorno(UA_ANDROID_WHATSAPP))).toBe(
      "intent://x.app/app#Intent;scheme=https;package=com.android.chrome;end"
    );
  });
  it("Android: sin el #, que rompería el intent (solo puede haber un #Intent)", () => {
    expect(
      enlaceNavegadorBueno("https://x.app/club?pestana=1#arriba", entorno(UA_ANDROID_WHATSAPP))
    ).toBe("intent://x.app/club?pestana=1#Intent;scheme=https;package=com.android.chrome;end");
  });
  it("Android desde Instagram (no solo WhatsApp): intent hacia Chrome, sin el #", () => {
    expect(enlaceNavegadorBueno("https://x.app/app#x", entorno(UA_ANDROID_INSTAGRAM))).toBe(
      "intent://x.app/app#Intent;scheme=https;package=com.android.chrome;end"
    );
  });
  it("iPhone: también sin el #", () => {
    expect(enlaceNavegadorBueno("https://x.app/app#x", entorno(UA_IPHONE_INSTAGRAM))).toBe(
      "x-safari-https://x.app/app"
    );
  });
});

describe("escritorioConChromeOEdge", () => {
  it("Chrome y Edge, sí", () => {
    expect(escritorioConChromeOEdge(UA_WINDOWS_CHROME)).toBe(true);
    expect(escritorioConChromeOEdge(UA_WINDOWS_EDGE)).toBe(true);
  });
  it("Firefox, Safari de Mac y Opera, no", () => {
    expect(escritorioConChromeOEdge(UA_WINDOWS_FIREFOX)).toBe(false);
    expect(escritorioConChromeOEdge(UA_MAC_SAFARI)).toBe(false);
    expect(escritorioConChromeOEdge(UA_WINDOWS_OPERA)).toBe(false);
  });
});
