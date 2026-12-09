import { describe, expect, it } from "vitest";
import { cookieMenuPlegado, estaPlegado } from "./menu-lateral";

describe("menú lateral plegado", () => {
  it("solo '1' es plegado; sin cookie o con otro valor, abierto", () => {
    expect(estaPlegado("1")).toBe(true);
    expect(estaPlegado("0")).toBe(false);
    expect(estaPlegado(undefined)).toBe(false);
    expect(estaPlegado("true")).toBe(false);
  });

  it("la cookie vale para toda la web y dura un año", () => {
    expect(cookieMenuPlegado(true)).toBe("menu_plegado=1; path=/; max-age=31536000; samesite=lax");
    expect(cookieMenuPlegado(false)).toMatch(/^menu_plegado=0;/);
  });
});
