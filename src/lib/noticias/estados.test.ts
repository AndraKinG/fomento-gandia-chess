import { describe, it, expect } from "vitest";
import { siguienteEstado, queHacerConExistente, puedeProponer } from "./estados";

describe("estados de una noticia", () => {
  it("transiciones permitidas y prohibidas", () => {
    expect(siguienteEstado("borrador", "publicar")).toBe("publicada");
    expect(siguienteEstado("borrador", "descartar")).toBe("descartada");
    expect(siguienteEstado("publicada", "retirar")).toBe("borrador");
    expect(siguienteEstado("publicada", "publicar")).toBeNull();
    expect(siguienteEstado("descartada", "publicar")).toBeNull();
    expect(siguienteEstado("borrador", "retirar")).toBeNull();
  });
  it("qué hacer con una noticia ya existente", () => {
    expect(queHacerConExistente(null, "interclubs")).toBe("crear");
    expect(queHacerConExistente({ estado: "borrador" }, "interclubs")).toBe("nada");
    expect(queHacerConExistente({ estado: "borrador" }, "torneo_club")).toBe("rehacer");
    expect(queHacerConExistente({ estado: "publicada" }, "torneo_club")).toBe("nada");
    expect(queHacerConExistente({ estado: "descartada" }, "torneo_club")).toBe("nada");
  });
  it("tope de propuestas por día", () => {
    expect(puedeProponer(0)).toBe(true);
    expect(puedeProponer(1)).toBe(false);
  });
});
