import { describe, expect, it } from "vitest";
import { normalizarFideId } from "./fide-id";

describe("normalizarFideId", () => {
  it("acepta números de 4 a 10 cifras y quita los espacios", () => {
    expect(normalizarFideId("2208318")).toBe("2208318");
    expect(normalizarFideId(" 22 083 18 ")).toBe("2208318");
  });

  it("vacío es quitarlo", () => {
    expect(normalizarFideId("")).toBeNull();
    expect(normalizarFideId("   ")).toBeNull();
    expect(normalizarFideId(null)).toBeNull();
  });

  it("lo que no es un ID FIDE no vale", () => {
    expect(normalizarFideId("123")).toBeUndefined();
    expect(normalizarFideId("12345678901")).toBeUndefined();
    expect(normalizarFideId("22O8318")).toBeUndefined();
    expect(normalizarFideId("https://ratings.fide.com/profile/2208318")).toBeUndefined();
  });
});
