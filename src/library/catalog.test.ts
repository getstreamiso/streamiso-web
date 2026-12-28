import { describe, expect, it } from "vitest";
import type { Disc } from "../shared/types";
import { becauseRows, collapse, collectionArt, collectionName, collectionNames, collectionsOf, collectionText, discTags, genreRows, GENRE_ROWS_FROM, itemLetter, letterOf, letterTargets, isGroup, layout, nextUp, parseFilmDisc, parseTitle, resumeText, seasonOf, sorters, subText, tabDiscs, visibleList } from "./catalog";
import { watcherNames } from "./WatchingNow";
import { speedText } from "../shared/format";
import type { Prefs, Tab } from "./catalog";
import { setLang } from "../shared/i18n";

setLang("en"); // the texts below are the English ones, whatever the language of the machine

let n = 0;
function disc(over: Partial<Disc>): Disc {
  n++;
  return {
    id: "d" + n, kind: "dvd", artist: "", track_count: 0, duration: null, title: "Film " + n, sort_title: "Film " + n,
    year: null, genres: [], synopsis: "", watched: false, favorite: false, libraries: ["Movies"], cover_fill: true, resume: null, tmdb_series: null,
    season: null, disc: null, collection: null, rating: null, ratings: null, imdb_id: null, backdrop: null, logo: null, trailer: null, age_rating: null, runtime: null, tagline: "",
    label: "", size: 4.7e9, rel: "film" + n + ".iso", added: n, cover_v: 0,
    custom_cover: false, custom: {}, auto: { title: "", year: null, genres: [], synopsis: "" }, ...over,
  };
}

const prefs: Prefs = { sort: "title", hideWatched: false, genreRows: false };
const movies: Tab = { library: "Movies" };
const favorites: Tab = { favorites: true };

describe("titles", () => {
  it("reads seasons and discs", () => {
    expect(parseTitle("Friends S01 D02")).toEqual({ name: "Friends", season: 1, disc: 2 });
    expect(parseTitle("Lost - Season 2 Disc 3")).toEqual({ name: "Lost", season: 2, disc: 3 });
    expect(parseTitle("Dexter T1 Disco 4")).toEqual({ name: "Dexter", season: 1, disc: 4 });
    expect(parseTitle("Titanic")).toBeNull();
  });
  it("reads films on several discs", () => {
    expect(parseFilmDisc("Titanic Disc 2")).toEqual({ name: "Titanic", disc: 2 });
    expect(parseFilmDisc("Gandhi (Disco 1 de 2)")).toEqual({ name: "Gandhi", disc: 1 });
    expect(parseFilmDisc("Ben-Hur D2")).toEqual({ name: "Ben-Hur", disc: 2 });
    expect(parseFilmDisc("Apollo 13")).toBeNull();
  });
  it("groups the discs the server sends already split: the name alone, with season and disc filled in", () => {
    expect(seasonOf(disc({ title: "Friends", season: 1, disc: 2 }))).toMatchObject({ key: "friends|1", name: "Friends", season: 1, disc: 2 });
    expect(seasonOf(disc({ title: "Titanic", disc: 2 }))).toMatchObject({ key: "film:titanic", name: "Titanic", season: null, disc: 2 });
    expect(seasonOf(disc({ title: "Titanic" }))).toBeNull();
  });
  it("takes the season from the file name when the title has none", () => {
    const s = seasonOf(disc({ title: "Friends", rel: "tv/Friends_S02_D1.iso" }));
    expect(s).toMatchObject({ key: "friends|2", name: "Friends", season: 2, disc: 1 });
  });
  it("keeps a TMDB series apart from a same-named one", () => {
    expect(seasonOf(disc({ title: "Will & Grace S01 D1", tmdb_series: 1234 }))?.key).toBe("tmdb:1234|1");
  });
  it("has no season for CDs", () => {
    expect(seasonOf(disc({ kind: "cd", title: "Album S01" }))).toBeNull();
  });
});

describe("groups", () => {
  it("makes rows of the most common genres", () => {
    const list: Disc[] = [];
    for (let i = 0; i < GENRE_ROWS_FROM; i++) list.push(disc({ genres: i < 6 ? ["Drama"] : i < 11 ? ["Comedy"] : i < 13 ? ["War"] : [] }));
    list[0].watched = true;
    list[1].rating = 9;
    const rows = genreRows(list, {});
    expect(rows.map((r) => r.genre)).toEqual(["Drama", "Comedy"]); // War has too few
    expect(rows[0].discs.length).toBe(6);
    expect(rows[0].discs[0]).toBe(list[1]); // the best rated, not watched
    expect(rows[0].discs[5]).toBe(list[0]); // the watched one last
    expect(genreRows(list.slice(1), {})).toEqual([]); // too few DVDs
    // in a library's tab, after the cards in progress, when the setting is on
    const shown = layout(list, movies, { ...prefs, genreRows: true }, "", {});
    expect(shown.sections.filter((s) => s.genre).map((s) => s.title)).toEqual(["Drama", "Comedy"]);
    expect(layout(list, movies, prefs, "", {}).sections.some((s) => s.genre)).toBe(false);
    expect(layout(list, favorites, { ...prefs, genreRows: true }, "", {}).sections.some((s) => s.genre)).toBe(false);
  });

  it("shows the server's Because you watched rows in a library's tab", () => {
    const heat = disc({ title: "Heat", watched: true });
    const recs = [1, 2, 3, 4, 5].map((i) => disc({ title: "Rec " + i }));
    const other = disc({ title: "Elsewhere", libraries: ["Shows"] });
    const list = [heat, other, ...recs];
    const rows = [{ from: heat.id, discs: recs.map((d) => d.id) }, { from: other.id, discs: recs.map((d) => d.id) }];
    const shown = layout(list, movies, prefs, "", {}, rows).sections.filter((s) => s.because);
    expect(shown.map((s) => s.title)).toEqual(["Because you watched Heat"]); // the other disc is in another tab
    expect(shown[0].items).toEqual(recs);
    // a card the tab does not show (watched, hidden) leaves the row, and too few cards drop it
    recs[0].watched = recs[1].watched = true;
    expect(layout(list, movies, { ...prefs, hideWatched: true }, "", {}, rows).sections.some((s) => s.because)).toBe(false);
    expect(becauseRows(rows, list, list.filter((d) => !d.watched))).toEqual([]);
    expect(layout(list, movies, prefs, "heat", {}, rows).sections.some((s) => s.because)).toBe(false); // searching
  });

  it("tells the letter a title sorts under", () => {
    expect(letterOf("alien")).toBe("A");
    expect(letterOf("  Édith Piaf")).toBe("E");
    expect(letterOf("2001: A Space Odyssey")).toBe("#");
    expect(letterOf("")).toBe("#");
    const z = disc({ title: "Zorro", sort_title: "Mask of Zorro" });
    expect(itemLetter(z)).toBe("M");
    const g = collapse([disc({ title: "Show S01 D2", sort_title: "Show S01 D2" }), disc({ title: "Show S01 D1", sort_title: "Show S01 D1" })])[0];
    expect(itemLetter(g)).toBe("S");
    const a = disc({ title: "Alien", sort_title: "Alien" }), b = disc({ title: "Aliens", sort_title: "Aliens" }), c = disc({ title: "Cars", sort_title: "Cars" });
    const targets = letterTargets([{ items: [a, b] }, { items: [c] }]);
    expect(targets.A).toBe(a);
    expect(targets.C).toBe(c);
    expect(targets.B).toBeUndefined();
  });

  it("makes a collection of two films or more, in the order they came out", () => {
    const hp = { key: "tmdb:1241", name: "Harry Potter: Coleção" };
    const a = disc({ title: "Alien" });
    const p3 = disc({ title: "Prisoner of Azkaban", year: 2004, collection: hp });
    const p1 = disc({ title: "Philosopher's Stone", year: 2001, collection: hp, backdrop: "/b" });
    const [c, ...others] = collectionsOf([a, p3, p1]);
    expect(others).toEqual([]);
    expect([c.name, c.films, c.discs.map((d) => d.id)]).toEqual(["Harry Potter", 2, [p1.id, p3.id]]);
    expect(collectionText(c)).toBe("2001–2004 · 2 films");
    expect(collectionArt(c)).toEqual({ backdrop: "/b", covers: [p1, p3] });
    expect(collapse([a, p3, p1])).toEqual([a, p3, p1]); // each film keeps its own card
    expect(collectionsOf([p1])).toEqual([]);
    expect(collectionNames([p1, p3, a])).toEqual(["Harry Potter: Coleção"]);
  });
  it("takes the discs of one film as no collection of TMDB's, but as one named in the editor", () => {
    const mulan = { key: "tmdb:87236", name: "Mulan: Coleção" };
    const d1 = disc({ title: "Mulan", year: 1998, disc: 1, collection: mulan });
    const d2 = disc({ title: "Mulan (bonus)", year: 1998, disc: 2, collection: mulan });
    expect(collectionsOf([d1, d2])).toEqual([]);
    const g = collapse([d1, d2]);
    expect(g.length === 1 && isGroup(g[0]) && g[0].discs.length).toBe(2);
    const box = { key: "name:box", name: "My Collection" };
    expect(collectionsOf([{ ...d1, collection: box }, { ...d2, collection: box }]).map((c) => c.name)).toEqual(["My Collection"]);
  });
  it("orders a series by season, then disc", () => {
    const box = { key: "name:box", name: "Box" };
    const d = (season: number, n: number) => disc({ id: `S${season}D${n}`, title: "Lost", sort_title: "Lost", season, disc: n, year: season === 2 ? 2005 : 2004, collection: box });
    const film = disc({ id: "film", title: "Zodiac", year: 2004, collection: box });
    const [c] = collectionsOf([d(2, 1), d(10, 1), d(1, 2), film, d(2, 2), d(1, 1)]);
    expect(c.discs.map((x) => x.id)).toEqual(["film", "S1D1", "S1D2", "S2D1", "S2D2", "S10D1"]);
  });
  it("mixes DVDs, Blu-rays and CDs in a collection, shown in the tab of each", () => {
    const own = { key: "name:dirty dancing", name: "Dirty Dancing" };
    const film = disc({ title: "Dirty Dancing", year: 1987, collection: own });
    const album = disc({ title: "Soundtrack", kind: "cd", year: 1988, collection: own, libraries: ["Music"] });
    const [c] = collectionsOf([album, film]);
    expect([c.discs, collectionText(c)]).toEqual([[film, album], "1987–1988 · 2 discs"]);
    for (const tab of [movies, { library: "Music" }]) {
      expect(layout([album, film], tab, prefs, "", {}).collections.map((x) => x.discs.length)).toEqual([2]);
    }
  });
  it("drops the word a collection's name ends with in TMDB", () => {
    const name = (s: string) => collectionName({ key: "tmdb:1", name: s });
    expect(["Jurassic Park: Coleção", "Tarzan (Disney) Coleção", "Timon and Pumbaa Collection", "Os Batutinhas", "Collection"].map(name))
      .toEqual(["Jurassic Park", "Tarzan (Disney)", "Timon and Pumbaa", "Os Batutinhas", "Collection"]);
  });
  it("shows a tab's collections above its sections, and those a search names", () => {
    const jp = { key: "tmdb:328", name: "Jurassic Park Collection" };
    const j1 = disc({ title: "Jurassic Park", year: 1993, collection: jp, watched: true });
    const j2 = disc({ title: "The Lost World", year: 1997, collection: jp, libraries: ["Blu-rays"] });
    const all = [j1, j2, disc({ title: "Heat" })];
    const names = (l: ReturnType<typeof layout>) => l.collections.map((c) => c.name + " " + c.discs.length);
    expect(names(layout(all, movies, prefs, "", {}))).toEqual(["Jurassic Park 2"]);
    expect(names(layout(all, { library: "Music" }, prefs, "", {}))).toEqual([]);
    expect(names(layout(all, favorites, prefs, "", {}))).toEqual([]);
    expect(names(layout(all, movies, prefs, "jurassic", {}))).toEqual(["Jurassic Park 2"]);
    expect(names(layout(all, movies, prefs, "heat", {}))).toEqual([]);
    const seen = all.map((d) => ({ ...d, watched: true }));
    expect(names(layout(seen, movies, { ...prefs, hideWatched: true }, "", {}))).toEqual([]);
  });

  it("collapses the discs of a season, in disc order, at the first one's place", () => {
    const a = disc({ title: "Alpha" });
    const d2 = disc({ title: "Friends S01 D2" });
    const d1 = disc({ title: "Friends S01 D1" });
    const out = collapse([a, d2, d1]);
    expect(out.length).toBe(2);
    const g = out[1];
    expect(isGroup(g) && g.discs.map((d) => d.id)).toEqual([d1.id, d2.id]);
  });
  it("leaves a single disc of a season alone", () => {
    const d = disc({ title: "Friends S01 D1" });
    expect(collapse([d])).toEqual([d]);
  });
});

describe("sorting and filtering", () => {
  it("sorts by sort title, numbers in order", () => {
    const list = [disc({ title: "Film 10", sort_title: "Film 10" }), disc({ title: "Film 9", sort_title: "Film 9" }), disc({ title: "B", sort_title: "A" })];
    expect(list.sort(sorters.title).map((d) => d.title)).toEqual(["B", "Film 9", "Film 10"]);
  });
  it("tags a genre stored in English in the app's language, and finds it by either name", () => {
    const aliases = { Comedy: "Comédia" };
    const a = disc({ genres: ["Comedy"] });
    const b = disc({ genres: ["Drama"] });
    expect(discTags(aliases, a)).toEqual(["Comédia"]);
    expect(visibleList([a, b], prefs, "comédia", aliases)).toEqual([a]);
    expect(visibleList([a, b], prefs, "comedy", aliases)).toEqual([a]);
  });
  it("searches titles, artists and genres", () => {
    const a = disc({ kind: "cd", artist: "Nina Simone", title: "Pastel Blues" });
    expect(visibleList([a, disc({})], prefs, "nina", {})).toEqual([a]);
  });
});

describe("layout", () => {
  it("hides the watched discs when asked, also in a season, but not from a search or a disc in progress", () => {
    const hide: Prefs = { sort: "title", hideWatched: true, genreRows: false };
    const seen = disc({ title: "Seen", watched: true });
    const again = disc({ title: "Again", watched: true, resume: { time: 100, pct: 5 } });
    const s1 = disc({ title: "Show - Season 1 Disc 1", watched: true });
    const s2 = disc({ title: "Show - Season 1 Disc 2" });
    const s3 = disc({ title: "Show - Season 1 Disc 3" });
    const titles = (l: ReturnType<typeof layout>) => l.sections.flatMap((s) => s.items).map((it) => isGroup(it) ? it.key : it.title);
    const l = layout([seen, again, s1, s2, s3, disc({ title: "New" })], movies, hide, "", {});
    expect(titles(l)).not.toContain("Seen");
    expect(titles(l)).toContain("Again");
    expect(l.count).toBe("4 discs");
    const season = l.sections.flatMap((s) => s.items).find(isGroup);
    expect(season && season.discs.map((d) => d.title)).toEqual(["Show - Season 1 Disc 2", "Show - Season 1 Disc 3"]);
    expect(titles(layout([seen], movies, hide, "seen", {}))).toEqual(["Seen"]);
    expect(layout([seen], movies, hide, "", {}).empty).toBe("all-watched");
  });
  it("puts discs in progress first, and shows the watched ones too", () => {
    const going = disc({ title: "Going", resume: { time: 100, pct: 5 } });
    const seen = disc({ title: "Seen", watched: true });
    const l = layout([going, seen, disc({ title: "New" })], movies, prefs, "", {});
    expect(l.sections.map((s) => s.title)).toEqual(["Continue watching", "DVDs"]);
    expect(l.sections[1].items.map((d) => (d as { title: string }).title).sort()).toEqual(["New", "Seen"]);
    expect(l.count).toBe("3 discs");
  });
  it("shows a tab's discs: a library's, or the favorites", () => {
    const a = disc({ title: "A", libraries: ["Movies", "Kids"] });
    const b = disc({ title: "B", libraries: ["Kids"], favorite: true });
    const c = disc({ kind: "cd", title: "C", libraries: ["Music"], favorite: true });
    expect(tabDiscs([a, b, c], { library: "Kids" })).toEqual([a, b]);
    expect(tabDiscs([a, b, c], favorites)).toEqual([b, c]);
    expect(layout([a, b, c], favorites, prefs, "", {}).sections.map((s) => s.title)).toEqual(["DVDs", "Music CDs"]);
    const blu = disc({ format: "bluray", favorite: true });
    expect(layout([a, b, c, blu], favorites, prefs, "", {}).sections.map((s) => s.title)).toEqual(["Blu-rays", "DVDs", "Music CDs"]);
    expect(layout([blu], favorites, prefs, "", {}).sections.map((s) => [s.title, s.items.length])).toEqual([["", 1]]);
  });
  it("searches every library, whatever the tab", () => {
    const a = disc({ title: "Alien", libraries: ["Movies"] });
    const b = disc({ kind: "cd", title: "Alien Ant Farm", libraries: ["Music"], resume: { time: 9, pct: 1 } });
    const l = layout([a, b, disc({ title: "Other" })], favorites, prefs, "alien", {});
    expect(l.sections.map((s) => s.items.length)).toEqual([1, 1]); // and no "Continue" section
    expect(l.count).toBe("2 discs");
  });
  it("says why nothing shows", () => {
    expect(layout([], movies, prefs, "", {}).empty).toBe("none");
    expect(layout([disc({})], favorites, prefs, "", {}).empty).toBe("no-favorites");
    expect(layout([disc({})], movies, prefs, "zzz", {}).empty).toBe("no-match");
  });
});

describe("texts", () => {
  it("writes the line under a title", () => {
    expect(subText(disc({ year: 2004, season: 2, disc: 3 }))).toBe("2004 · S2 D3");
    expect(subText(disc({ kind: "cd", artist: "Art", year: 1999, track_count: 1 }))).toBe("Art · 1999 · 1 track");
  });
  it("writes where a disc continues", () => {
    expect(resumeText(disc({ resume: { time: 4990, pct: 50 } }))).toBe("Continue at 1:23:10");
    expect(resumeText(disc({ kind: "cd", resume: { time: 900, pct: 20, track: 7, track_time: 62 } }))).toBe("Continue: track 7 · 1:02");
  });
});

describe("up next", () => {
  it("is the disc after the last one watched, then the next season's first, none while one plays", () => {
    const s1d1 = disc({ title: "Lost S01 D1", watched: true });
    const s1d2 = disc({ title: "Lost S01 D2" });
    const s2d1 = disc({ title: "Lost S02 D1" });
    expect(nextUp([s2d1, s1d2, s1d1]).map((d) => d.title)).toEqual(["Lost S01 D2"]);
    expect(nextUp([s1d1, { ...s1d2, watched: true }, s2d1]).map((d) => d.title)).toEqual(["Lost S02 D1"]);
    expect(nextUp([s1d1, { ...s1d2, resume: { time: 60, pct: 3 } }, s2d1])).toEqual([]);
    expect(nextUp([s1d2, s2d1])).toEqual([]); // not begun
    const l = layout([s1d1, s1d2, s2d1, disc({ title: "Heat" })], movies, prefs, "", {});
    expect(l.sections[0].title).toBe("Up next");
    expect(l.sections[0].items.map((d) => (d as Disc).title)).toEqual(["Lost S01 D2"]);
    expect(layout([s1d1, s1d2], movies, prefs, "lost", {}).sections.every((s) => !s.next)).toBe(true);
  });
});

describe("watching now", () => {
  it("names who watches, else who opened the disc", () => {
    const user = (id: number, name: string) => ({ user: { id, name } });
    expect(watcherNames({ id: "1", disc: { id: "d", title: "T" }, opened_by: user(1, "Ana"), viewers: [user(2, "Bia"), user(2, "Bia"), user(1, "Ana")], together: false }))
      .toEqual(["Bia", "Ana"]);
    expect(watcherNames({ id: "1", disc: { id: "d", title: "T" }, opened_by: user(1, "Ana"), viewers: [], together: false })).toEqual(["Ana"]);
  });
  it("spells the speed", () => {
    expect(speedText(150)).toBe("1.5×");
    expect(speedText(100)).toBe("1×");
    expect(speedText(125)).toBe("1.25×");
  });
});
