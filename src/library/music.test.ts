import { describe, expect, it } from "vitest";
import type { Disc } from "../shared/types";
import { albumsOf, artistKey, decadeAlbums, decadeOf, yearsText } from "./music";

const cd = (id: string, artist: string, year: string | null, title = id) => ({ id, kind: "cd", artist, year, title }) as unknown as Disc;

describe("artist pages", () => {
  it("compares names as the server does", () => {
    expect(artistKey("  Simon & Garfunkel ")).toBe("simon garfunkel");
    expect(artistKey("Björk")).toBe("björk");
    expect(artistKey(null)).toBe("");
  });
  it("lists an artist's CDs, the oldest first", () => {
    const discs = [cd("b", "Queen", "1975"), cd("a", "QUEEN", "1973"), cd("c", "Queen", null), cd("x", "Other", "1970"),
      { id: "d", kind: "dvd", artist: "Queen", year: "1986", title: "Live" } as unknown as Disc];
    expect(albumsOf(discs, "queen").map((d) => d.id)).toEqual(["a", "b", "c"]);
    expect(albumsOf(discs, "Queen", "a").map((d) => d.id)).toEqual(["b", "c"]);
    expect(albumsOf(discs, "")).toEqual([]);
  });
  it("groups CDs by decade", () => {
    expect(decadeOf("1997")).toBe("1990s");
    expect(decadeOf(2003)).toBe("2000s");
    expect(decadeOf(null)).toBe("");
    const discs = [cd("b", "X", "1999"), cd("a", "Y", "1990"), cd("c", "Z", "1989")];
    expect(decadeAlbums(discs, "1990s").map((d) => d.id)).toEqual(["a", "b"]);
  });
  it("says the years", () => {
    expect(yearsText("1970-06-27", "", false)).toBe("1970");
    expect(yearsText("1962", "2003-01-01", true)).toBe("1962 – 2003");
    expect(yearsText("1962", "", true)).toBe("1962 – ?");
    expect(yearsText("", "", false)).toBe("");
  });
});
