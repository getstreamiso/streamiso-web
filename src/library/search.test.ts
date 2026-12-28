import { describe, expect, it } from "vitest";
import type { Disc } from "../shared/types";
import { finder, hasWords } from "./search";

const disc = (d: Partial<Disc>): Disc => ({ id: "", kind: "dvd", title: "", sort_title: "", artist: "", genres: [], rel: "", label: "", year: null, season: null, disc: null, ...d } as Disc);
const simpsons = (season: number, n: number) => disc({ id: `S${season}D${n}`, title: "Os Simpsons", rel: `SIMPSONS_S${season}_D${n}.iso`, year: 1989, season, disc: n });
const all = [
  simpsons(1, 1), simpsons(1, 2), simpsons(6, 1), simpsons(6, 2), simpsons(10, 1),
  disc({ id: "glee", title: "Glee: Em Busca da Fama", rel: "BLURAYs/GLEE_S1_D1.iso", format: "bluray", year: 2009, season: 1, disc: 1 }),
  disc({ id: "familia", title: "A Família do Futuro", year: 2007, genres: ["Animação"] }),
  disc({ id: "toy3", title: "Toy Story 3", year: 2010 }),
  disc({ id: "toy1", title: "Toy Story", year: 1995 }),
  disc({ id: "open2", title: "Open Season 2", year: 2008 }),
  disc({ id: "odisseia", title: "2001: Uma Odisseia no Espaço", year: 1968 }),
  disc({ id: "walle", title: "WALL·E", year: 2008 }),
  disc({ id: "cd", kind: "cd", title: "Em família", artist: "Chitãozinho & Xororó", year: 1997 }),
];
const found = (q: string) => all.filter(finder(q)).map((d) => d.id).join(" ");

describe("the search", () => {
  it("takes a season and a disc, however they are said", () => {
    for (const q of ["Simpsons Season 6", "simpsons s6", "Simpsons S06", "simpsons temporada 6", "6ª temporada simpsons", "6th season of the simpsons", "season 6 simpsons"]) {
      expect([q, found(q)]).toEqual([q, "S6D1 S6D2"]);
    }
    for (const q of ["simpsons s6d2", "Simpsons S06 D02", "simpsons season 6 disc 2", "disco 2 simpsons 6a temporada"]) expect([q, found(q)]).toEqual([q, "S6D2"]);
    expect(found("simpsons season 1")).toBe("S1D1 S1D2"); // not 10
    expect(found("simpsons 6")).toBe("S6D1 S6D2");
  });
  it("keeps what is found while the number is typed", () => expect(found("simpsons season")).toBe("S1D1 S1D2 S6D1 S6D2 S10D1"));
  it("takes a year and a format", () => {
    expect(found("toy story 1995")).toBe("toy1");
    expect(found("glee blu-ray")).toBe("glee");
    expect(found("glee dvd")).toBe("");
    expect(found("familia cd")).toBe("cd");
    expect(found("familia")).toBe("familia cd");
  });
  it("finds words in any order, without accents, and numbers in titles", () => {
    expect(found("futuro família")).toBe("familia");
    expect(found("the simpsons 1989")).toBe("S1D1 S1D2 S6D1 S6D2 S10D1");
    expect(found("toy story 3")).toBe("toy3");
    expect(found("open season 2")).toBe("open2");
    expect(found("2001")).toBe("odisseia");
    expect(found("wall-e")).toBe("walle");
    expect(found("animacao")).toBe("familia");
    expect(found("nada disso")).toBe("");
  });
  it("finds a collection by its words", () => {
    expect(hasWords("Em Busca do Vale Encantado", "vale busca")).toBe(true);
    expect(hasWords("Doze é Demais", "doze e")).toBe(true);
    expect(hasWords("Doze é Demais", "treze")).toBe(false);
  });
});
