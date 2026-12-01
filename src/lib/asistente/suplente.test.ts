import { describe, expect, it } from "vitest";
import { pasarAlSuplente, pedirConSuplente, type PedirModelo } from "./suplente";

const respuesta = (status: number) => new Response("{}", { status });

/** Un `fetch` falso: por cada modelo, qué hace (un estado o "cuelga"). */
function falso(plan: Record<string, number | "cuelga">) {
  const llamados: string[] = [];
  const pedir: PedirModelo = (modelo, signal) => {
    llamados.push(modelo);
    const que = plan[modelo];
    if (que === "cuelga") {
      return new Promise((_, rechazar) =>
        signal.addEventListener("abort", () => rechazar(signal.reason))
      );
    }
    return Promise.resolve(respuesta(que));
  };
  return { pedir, llamados };
}

describe("pasarAlSuplente", () => {
  it("solo por saturación o por tardar demasiado", () => {
    expect(pasarAlSuplente("tiempo")).toBe(true);
    expect(pasarAlSuplente(503)).toBe(true);
    expect(pasarAlSuplente(429)).toBe(true);
    expect(pasarAlSuplente(400)).toBe(false);
    expect(pasarAlSuplente(403)).toBe(false);
  });
});

describe("pedirConSuplente", () => {
  it("si el principal contesta bien, no toca el suplente", async () => {
    const { pedir, llamados } = falso({ a: 200, b: 200 });
    const r = await pedirConSuplente(pedir, "a", "b", 50);
    expect(r.modelo).toBe("a");
    expect(llamados).toEqual(["a"]);
  });

  it("con 503 pasa al suplente", async () => {
    const { pedir, llamados } = falso({ a: 503, b: 200 });
    const r = await pedirConSuplente(pedir, "a", "b", 50);
    expect(r.modelo).toBe("b");
    expect(r.respuesta.status).toBe(200);
    expect(llamados).toEqual(["a", "b"]);
  });

  it("si el principal se cuelga, corta a tiempo y pasa al suplente", async () => {
    const { pedir, llamados } = falso({ a: "cuelga", b: 200 });
    const t0 = Date.now();
    const r = await pedirConSuplente(pedir, "a", "b", 50);
    expect(r.modelo).toBe("b");
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(llamados).toEqual(["a", "b"]);
  });

  it("si los dos se cuelgan, lanza con un mensaje claro", async () => {
    const { pedir } = falso({ a: "cuelga", b: "cuelga" });
    await expect(pedirConSuplente(pedir, "a", "b", 50)).rejects.toThrow(
      "Gemini sin respuesta en 0.05 s (b)"
    );
  });

  it("un 400 no se reintenta con el suplente: fallaría igual", async () => {
    const { pedir, llamados } = falso({ a: 400, b: 200 });
    const r = await pedirConSuplente(pedir, "a", "b", 50);
    expect(r.respuesta.status).toBe(400);
    expect(llamados).toEqual(["a"]);
  });

  it("si el principal YA es el suplente, no lo repite", async () => {
    const { pedir, llamados } = falso({ b: 503 });
    const r = await pedirConSuplente(pedir, "b", "b", 50);
    expect(r.respuesta.status).toBe(503);
    expect(llamados).toEqual(["b"]);
  });
});
