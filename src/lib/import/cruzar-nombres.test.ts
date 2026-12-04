import { describe, expect, it } from "vitest";
import {
  buscarFicha,
  avisoCruceAproximado,
  buscarFichaDelOrden,
  claveNombre,
  fideCompatible,
  indicePorNombre,
} from "./cruzar-nombres";

describe("claveNombre", () => {
  it("da la misma clave con los dos formatos reales de la base", () => {
    // Los dos existen en `players.nombre`: el de la FACV y el metido a mano.
    expect(claveNombre("Gregori Olivares, Borja")).toBe(
      claveNombre("Borja Gregori Olivares")
    );
  });

  it("ignora los acentos, que el acta no lleva", () => {
    expect(claveNombre("Boronat Castello, Alvaro")).toBe(
      claveNombre("Álvaro Boronat Castelló")
    );
    expect(claveNombre("Escriva Hernandez, Aaron")).toBe(
      claveNombre("Aarón Escrivá Hernández")
    );
  });

  it("ignora mayúsculas, comas y espacios de sobra", () => {
    expect(claveNombre("  SEGUI   PASTOR ,  Rafael ")).toBe(
      claveNombre("Rafael Segui Pastor")
    );
  });

  it("aguanta nombres compuestos", () => {
    expect(claveNombre("Sabater Santonja, Juan Jose")).toBe(
      claveNombre("Juan Jose Sabater Santonja")
    );
  });

  it("dos personas distintas no comparten clave", () => {
    expect(claveNombre("Delord, Tristan")).not.toBe(claveNombre("Delord, Raphael"));
  });

  it("un nombre que le falta una palabra NO cuadra", () => {
    // Preferimos no enlazar antes que enlazar de más.
    expect(claveNombre("Gregori, Borja")).not.toBe(
      claveNombre("Borja Gregori Olivares")
    );
  });

  it("ignora el año de nacimiento que el acta añade a los homónimos", () => {
    // Real: chess-results escribe "Gonzalez Rodriguez, Manuel 1969" cuando hay dos
    // jugadores con el mismo nombre en el grupo.
    expect(claveNombre("Gonzalez Rodriguez, Manuel 1969")).toBe(
      claveNombre("Manuel González Rodríguez")
    );
  });

  it("no se carga un número que no parece un año", () => {
    expect(claveNombre("Perez, Juan 3")).toContain("3");
  });

  it("un nombre vacío da clave vacía", () => {
    expect(claveNombre("   ")).toBe("");
  });
});

describe("indicePorNombre y buscarFicha", () => {
  const fichas = [
    { id: "f1", nombre: "Gregori Olivares, Borja" },
    { id: "f2", nombre: "Álvaro Boronat Castelló" },
    { id: "f3", nombre: "Delord, Tristan" },
  ];
  const indice = indicePorNombre(fichas);

  it("encuentra la ficha viniendo del formato del acta", () => {
    expect(buscarFicha("Boronat Castello, Alvaro", indice)).toBe("f2");
  });

  it("encuentra la ficha viniendo del formato de la app", () => {
    expect(buscarFicha("Borja Gregori Olivares", indice)).toBe("f1");
  });

  it("devuelve null para alguien que no es del club", () => {
    expect(buscarFicha("Efimovich, Sergey", indice)).toBeNull();
  });

  it("devuelve null con un nombre vacío", () => {
    expect(buscarFicha("", indice)).toBeNull();
  });

  it("si dos fichas dan la misma clave, NINGUNA se enlaza", () => {
    // Es la protección que evita colgarle una partida al socio equivocado.
    const conDuplicado = indicePorNombre([
      { id: "a", nombre: "Perez Gomez, Juan" },
      { id: "b", nombre: "Juan Perez Gomez" },
      { id: "c", nombre: "Delord, Tristan" },
    ]);
    expect(buscarFicha("Perez Gomez, Juan", conDuplicado)).toBeNull();
    // Y el resto del índice sigue funcionando.
    expect(buscarFicha("Delord, Tristan", conDuplicado)).toBe("c");
  });

  it("los nombres vacíos no ensucian el índice", () => {
    const conVacio = indicePorNombre([
      { id: "a", nombre: "   " },
      { id: "b", nombre: "  " },
      { id: "c", nombre: "Delord, Tristan" },
    ]);
    expect(buscarFicha("Delord, Tristan", conVacio)).toBe("c");
  });

  describe("la pasada tolerante (los cuatro mangles reales de las actas 2026)", () => {
    const club = indicePorNombre([
      { id: "lloren", nombre: "Llorenç Pérez Barberán" },
      { id: "mafe", nombre: "Lorenzo Mafé Coll" },
      { id: "jairo", nombre: "Jairo Manuel Hernández González" },
      { id: "ximo", nombre: "Ximo Almiñana Almiñana", alias: "Joaquim" },
      { id: "otro", nombre: "Delord, Tristan" },
    ]);

    it("guion en los apellidos", () => {
      expect(buscarFicha("Mafe-Coll, Lorenzo", club)).toBe("mafe");
    });

    it("nombre de pila truncado (la ç se comió lo que seguía)", () => {
      expect(buscarFicha("Perez Barberan, Lloren", club)).toBe("lloren");
    });

    it("segundo nombre que el acta no trae", () => {
      expect(buscarFicha("Hernandez Gonzalez, Jairo 1982", club)).toBe("jairo");
    });

    it("apodo en la ficha y nombre de pila en el acta, vía alias", () => {
      expect(buscarFicha("Alminana Alminana, Joaquim", club)).toBe("ximo");
    });

    it("con dos fichas que casarían, NINGUNA: mejor sin ficha que la equivocada", () => {
      const ambiguo = indicePorNombre([
        { id: "a", nombre: "Juan García Pérez" },
        { id: "b", nombre: "Juan García Pons" },
      ]);
      expect(buscarFicha("Garcia, Juan", ambiguo)).toBeNull();
    });

    it("una sola palabra no cruza ni aunque sea única", () => {
      // Un apellido suelto casaría con media plantilla en cuanto crezca la lista.
      expect(buscarFicha("Delord", club)).toBeNull();
    });
  });
});

describe("fideCompatible", () => {
  it("sin FIDE en la línea o en la ficha, no hay nada que contradiga", () => {
    expect(fideCompatible(null, null)).toBe(true);
    expect(fideCompatible(null, "111")).toBe(true);
    expect(fideCompatible("111", null)).toBe(true);
  });

  it("el mismo FIDE es compatible; uno distinto prueba que son dos personas", () => {
    expect(fideCompatible("111", "111")).toBe(true);
    expect(fideCompatible("111", "222")).toBe(false);
  });
});

describe("buscarFichaDelOrden", () => {
  const fichas = [
    { id: "manual", nombre: "Borja Gregori Olivares", fide_id: null },
    { id: "otro", nombre: "Pedro Aalbersberg Kroon", fide_id: "999" },
    { id: "jairo", nombre: "Jairo Manuel Hernández González", fide_id: null },
    { id: "mote", nombre: "Pepe Inventado Ficticio", alias: "Josep", fide_id: null },
    { id: "lluis1", nombre: "Lluís Imaginà Fals", fide_id: null },
    { id: "lluis2", nombre: "Lluís Imaginà Fals Supòsit", fide_id: null },
    { id: "federado", nombre: "Vicent Andrés Ficció Irreal", fide_id: "777" },
  ];
  const indice = indicePorNombre(fichas);
  const fides = new Map(fichas.map((f) => [f.id, f.fide_id]));

  it("sin FIDE en la línea, cruza también con la pasada tolerante (sin marcarla)", () => {
    expect(buscarFichaDelOrden("Hernandez Gonzalez, Jairo", null, indice, fides)).toEqual({
      id: "jairo",
      aproximada: false,
    });
  });

  it("con FIDE en la línea y la ficha sin FIDE, acepta la clave EXACTA", () => {
    expect(buscarFichaDelOrden("Gregori Olivares, Borja", "123", indice, fides)).toEqual({
      id: "manual",
      aproximada: false,
    });
  });

  it("con FIDE en la línea, acepta la pasada tolerante si UNA sola ficha sin FIDE casa, y la marca como aproximada", () => {
    // El nombre de pila que la FACV no publica ("Manuel"): antes acababa en ficha duplicada.
    expect(buscarFichaDelOrden("Hernandez Gonzalez, Jairo", "123", indice, fides)).toEqual({
      id: "jairo",
      aproximada: true,
    });
  });

  it("con FIDE en la línea, cruza por el alias de la ficha (aproximada)", () => {
    expect(buscarFichaDelOrden("Inventado Ficticio, Josep", "123", indice, fides)).toEqual({
      id: "mote",
      aproximada: true,
    });
  });

  it("con FIDE en la línea y DOS fichas que casarían, ninguna: se crea ficha nueva", () => {
    expect(buscarFichaDelOrden("Imagina, Lluis", "123", indice, fides)).toBeNull();
  });

  it("con FIDE en la línea, la pasada tolerante NO acepta una ficha con OTRO FIDE", () => {
    expect(buscarFichaDelOrden("Ficcio Irreal, Vicent", "123", indice, fides)).toBeNull();
  });

  it("con FIDE en la línea, NO acepta una ficha que tiene OTRO FIDE (aunque el nombre sea exacto)", () => {
    expect(buscarFichaDelOrden("Aalbersberg Kroon, Pedro", "123", indice, fides)).toBeNull();
  });

  it("sin FIDE en la línea, una ficha con FIDE se sigue aceptando por nombre", () => {
    expect(buscarFichaDelOrden("Aalbersberg Kroon, Pedro", null, indice, fides)).toEqual({
      id: "otro",
      aproximada: false,
    });
  });

  it("nadie con ese nombre: null", () => {
    expect(buscarFichaDelOrden("Nadie Ninguno, Fulano", "123", indice, fides)).toBeNull();
    expect(buscarFichaDelOrden("Nadie Ninguno, Fulano", null, indice, fides)).toBeNull();
  });
});

describe("avisoCruceAproximado", () => {
  it("dice la línea de la FACV y la ficha a la que se ha unido", () => {
    expect(avisoCruceAproximado("Hernandez Gonzalez, Jairo", "Jairo Manuel Hernández González")).toBe(
      "Hernandez Gonzalez, Jairo se ha unido por nombre aproximado a la ficha Jairo Manuel Hernández González: compruébalo."
    );
  });
});
