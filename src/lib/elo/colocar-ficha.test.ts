import { describe, expect, it } from "vitest";
import {
  BIS_MANUAL_DESDE,
  colocarFichaManual,
  ordenPublicado,
  primerBisLibre,
  type FilaOrden,
} from "./colocar-ficha";

/** Orden de ejemplo: cuatro números publicados, de más fuerte a menos. */
const ORDEN: FilaOrden[] = [
  { numero: 1, bisIndex: 0, eloOficial: 2100 },
  { numero: 2, bisIndex: 0, eloOficial: 1950 },
  { numero: 3, bisIndex: 0, eloOficial: 1800 },
  { numero: 4, bisIndex: 0, eloOficial: 1650 },
];

const sinElo = { eloFide: null, eloFeda: null, eloOtro: null };

describe("colocarFichaManual", () => {
  it("coloca la ficha detrás del último que es igual o más fuerte", () => {
    // 1875 está entre el nº2 (1950) y el nº3 (1800): va como bis del 2.
    expect(colocarFichaManual(ORDEN, { ...sinElo, eloFide: 1875 })).toEqual({
      numero: 2,
      bisIndex: BIS_MANUAL_DESDE,
    });
  });

  it("con el mismo ELO que uno publicado, va detrás de él y no delante", () => {
    expect(colocarFichaManual(ORDEN, { ...sinElo, eloFide: 1800 })).toEqual({
      numero: 3,
      bisIndex: BIS_MANUAL_DESDE,
    });
  });

  it("el más débil va al final", () => {
    expect(colocarFichaManual(ORDEN, { ...sinElo, eloFide: 1400 })).toEqual({
      numero: 4,
      bisIndex: BIS_MANUAL_DESDE,
    });
  });

  it("el más fuerte del club NO adelanta al número 1", () => {
    // Decisión consciente: el orden publicado manda en las convocatorias, y
    // adelantar a alguien por decisión de la app seria inventarse el reglamento.
    expect(colocarFichaManual(ORDEN, { ...sinElo, eloFide: 2400 })).toEqual({
      numero: 1,
      bisIndex: BIS_MANUAL_DESDE,
    });
  });

  it("usa el ELO del RGC: el mayor entre FEDA y FIDE", () => {
    // FEDA 1990 manda sobre FIDE 1700, así que va como bis del nº1 (2100 > 1990).
    expect(
      colocarFichaManual(ORDEN, { eloFide: 1700, eloFeda: 1990, eloOtro: null })
    ).toEqual({ numero: 1, bisIndex: BIS_MANUAL_DESDE });
  });

  it("sin ELO oficial usa el estimado", () => {
    expect(
      colocarFichaManual(ORDEN, { eloFide: null, eloFeda: null, eloOtro: 1700 })
    ).toEqual({ numero: 3, bisIndex: BIS_MANUAL_DESDE });
  });

  it("sin ningún ELO cae al 1400 del reglamento y va al final", () => {
    expect(colocarFichaManual(ORDEN, sinElo)).toEqual({
      numero: 4,
      bisIndex: BIS_MANUAL_DESDE,
    });
  });

  it("con el orden vacío va al 1, PERO en la franja manual (1bis): el 1 lo ocupará la FACV", () => {
    // Entre el 4 y el 5 de enero la temporada está abierta y sin orden. Una ficha en el
    // número 1 "de verdad" (bis 0) haría chocar el número 1 de la FACV (23505) en cuanto
    // la sincronización trajera el orden nuevo.
    expect(colocarFichaManual([], { ...sinElo, eloFide: 1500 })).toEqual({
      numero: 1,
      bisIndex: BIS_MANUAL_DESDE,
    });
  });

  it("con el orden vacío, la segunda ficha manual va al hueco siguiente de la franja", () => {
    const soloManual: FilaOrden[] = [{ numero: 1, bisIndex: BIS_MANUAL_DESDE, eloOficial: 1500 }];
    expect(colocarFichaManual(soloManual, { ...sinElo, eloFide: 1400 })).toEqual({
      numero: 1,
      bisIndex: BIS_MANUAL_DESDE + 1,
    });
  });

  it("las fichas de prueba (ensayo, 901-910) no cuentan para elegir el número", () => {
    const conEnsayo: FilaOrden[] = [
      ...ORDEN,
      { numero: 901, bisIndex: 0, eloOficial: 2500, dePrueba: true },
      { numero: 902, bisIndex: 0, eloOficial: 1500, dePrueba: true },
    ];
    // Más débil que todos los de verdad: detrás del 4, no detrás del 901 de prueba.
    expect(colocarFichaManual(conEnsayo, { ...sinElo, eloFide: 1400 })).toEqual({
      numero: 4,
      bisIndex: BIS_MANUAL_DESDE,
    });
    // Y uno de prueba más fuerte (2500) no le arrastra al 901: detrás del 2 de verdad.
    expect(colocarFichaManual(conEnsayo, { ...sinElo, eloFide: 1875 })).toEqual({
      numero: 2,
      bisIndex: BIS_MANUAL_DESDE,
    });
  });

  it("con solo fichas de prueba en el orden, es como si estuviera vacío", () => {
    const soloEnsayo: FilaOrden[] = [{ numero: 901, bisIndex: 0, eloOficial: 1500, dePrueba: true }];
    expect(colocarFichaManual(soloEnsayo, { ...sinElo, eloFide: 1400 })).toEqual({
      numero: 1,
      bisIndex: BIS_MANUAL_DESDE,
    });
  });

  it("no le importa el orden en que lleguen las filas", () => {
    const revuelto = [...ORDEN].reverse();
    expect(colocarFichaManual(revuelto, { ...sinElo, eloFide: 1875 })).toEqual(
      colocarFichaManual(ORDEN, { ...sinElo, eloFide: 1875 })
    );
  });

  it("una fila publicada sin ELO no se cuela por delante", () => {
    // `eloOficial` es nullable en la base: tratarlo como 0 la deja al final de las
    // comparaciones, que es lo prudente.
    const conHueco: FilaOrden[] = [
      { numero: 1, bisIndex: 0, eloOficial: null },
      { numero: 2, bisIndex: 0, eloOficial: 1900 },
    ];
    expect(colocarFichaManual(conHueco, { ...sinElo, eloFide: 1950 })).toEqual({
      numero: 1,
      bisIndex: BIS_MANUAL_DESDE,
    });
  });
});

describe("primerBisLibre", () => {
  it("empieza en la franja reservada a las manuales, no en 1", () => {
    // Importa: la FACV usa bis 0 y 1, y una manual sentada en un bis que la FACV
    // luego asigne haría fallar la sincronización con clave duplicada.
    expect(primerBisLibre(ORDEN, 2)).toBe(BIS_MANUAL_DESDE);
  });

  it("salta los que ya están ocupados por otras manuales", () => {
    const conManuales: FilaOrden[] = [
      ...ORDEN,
      { numero: 2, bisIndex: BIS_MANUAL_DESDE, eloOficial: 1900 },
      { numero: 2, bisIndex: BIS_MANUAL_DESDE + 1, eloOficial: 1880 },
    ];
    expect(primerBisLibre(conManuales, 2)).toBe(BIS_MANUAL_DESDE + 2);
  });

  it("no le afectan los bis de otros números", () => {
    const conManuales: FilaOrden[] = [
      ...ORDEN,
      { numero: 3, bisIndex: BIS_MANUAL_DESDE, eloOficial: 1790 },
    ];
    expect(primerBisLibre(conManuales, 2)).toBe(BIS_MANUAL_DESDE);
  });

  it("convive con un bis 1 de la propia FACV", () => {
    const conBisFacv: FilaOrden[] = [
      ...ORDEN,
      { numero: 2, bisIndex: 1, eloOficial: 1930 },
    ];
    expect(primerBisLibre(conBisFacv, 2)).toBe(BIS_MANUAL_DESDE);
  });
});

describe("ordenPublicado", () => {
  // EL CASO DEL 2026-12-11: con el orden de 2027 sin publicar, una ficha creada a mano
  // con "meterlo en el orden" se quedó sola como "1bis" y rompió la lista de /vincular.
  it("vacío: no está publicado", () => {
    expect(ordenPublicado([])).toBe(false);
  });

  it("solo con fichas manuales (franja bis 90+): no está publicado", () => {
    expect(ordenPublicado([{ numero: 1, bisIndex: 90, eloOficial: null }])).toBe(false);
  });

  it("solo con fichas de prueba del ensayo: no está publicado", () => {
    expect(ordenPublicado([{ numero: 901, bisIndex: 0, eloOficial: 1500, dePrueba: true }])).toBe(false);
  });

  it("con alguna fila de la FACV (bis 0 o 1): sí está publicado", () => {
    expect(
      ordenPublicado([
        { numero: 1, bisIndex: 90, eloOficial: null },
        { numero: 1, bisIndex: 0, eloOficial: 2087 },
      ])
    ).toBe(true);
    expect(ordenPublicado([{ numero: 12, bisIndex: 1, eloOficial: 1700 }])).toBe(true);
  });
});
