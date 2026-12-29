// The library's rules, with no DOM: seasons and films on several discs, sorting, filtering, genre tags and
// the texts on the cards. Season and disc numbers must be read as the catalog reads them (ParseSeason and
// ParseFilmDisc in catalog/internal/domain/titles.go).

import type { BecauseRow, Disc } from "../shared/types";
import { fmtTime } from "../shared/format";
import { t, tn } from "../shared/i18n";
import { finder, hasWords } from "./search";

export interface Prefs {
  sort: SortKey;
  /** Leave out the discs marked as watched (or listened), but not from a search. */
  hideWatched: boolean;
  /** Rows of the most common genres above the DVDs. */
  genreRows: boolean;
}

/** What the bar on top shows: the favorites, or one library (by its name). */
export type Tab = { everything: true } | { favorites: true } | { library: string };

/** The section a disc goes in: a Blu-ray is a "dvd" of another format. */
export function shelfOf(d: Disc): "bluray" | "dvd" | "cd" {
  return d.kind === "cd" ? "cd" : d.format === "bluray" ? "bluray" : "dvd";
}

/** The discs of a tab. */
export function tabDiscs(all: Disc[], tab: Tab): Disc[] {
  if ("everything" in tab) return all;
  return "favorites" in tab ? all.filter((d) => d.favorite) : all.filter((d) => d.libraries.indexOf(tab.library) !== -1);
}

export type SortKey = "title" | "year-desc" | "year-asc" | "added" | "series";

/** A season, or a film on several discs (season null). */
export interface SeasonInfo {
  key: string;
  name: string;
  season: number | null;
  disc: number | null | undefined;
}

/** Several discs shown as one card: a season, or a film on several discs. */
export interface Group {
  key: string;
  name: string;
  season: number | null;
  discs: Disc[];
}

/** The films of a collection ("Harry Potter"), in the order they came out: a wide card above the library's others. */
export interface Collection {
  key: string;
  name: string;
  discs: Disc[];
  /** how many films (or seasons) those discs are */
  films: number;
}

export type Item = Disc | Group;

export function isGroup(item: Item): item is Group {
  return (item as Group).discs !== undefined;
}

export const DEFAULT_GENRES = [
  "Action", "Adventure", "Animation", "Comedy", "Concert", "Crime", "Documentary", "Drama",
  "Family", "Fantasy", "History", "Horror", "Music", "Mystery", "Romance",
  "Science Fiction", "Thriller", "War", "Western",
];

// one for all the comparisons: localeCompare with options makes one each time
const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });

export function cmpText(a: unknown, b: unknown): number {
  return collator.compare(String(a), String(b));
}

function num(v: number | null | undefined, fallback: number): number {
  return v === null || v === undefined ? fallback : v;
}

const given = (v: unknown): v is number => v !== null && v !== undefined;

// ------------------------------------------------------------------------- seasons

// Season / disc numbers written in the title, e.g. "Friends S01 D02", "Lost - Season 2 Disc 3",
// "Dexter T1 Disco 4". The series name is what comes before the season.
const SEASON_RE = /(?:^|[\s\-–:,(])(?:season|temporada|saison|staffel|s|t)\s*0*(\d{1,3})(?=$|[\s\-–:,)]|d(?:is[ck]o?)?\s*\d|e\d)/i;
const DISC_RE = /(?:^|[\s\-–:,(\d])(?:dis[ck]o?|dvd|d)\s*0*(\d{1,3})(?=$|[^\d])/i;
// Disc number of a film on several discs, e.g. "Titanic Disc 2", "Lawrence of Arabia - DVD 1",
// "Ben-Hur D2", "Gandhi (Disco 1 de 2)".
const FILM_DISC_RE = /(?:^|[\s\-–:,(\[])(?:dis[ck]o?|dvd|cd|d)\s*0*(\d{1,2})(?=$|[\s\-–:,)\]]|\s*(?:of|de|\/)\s*\d)/i;

export function parseFilmDisc(title: string | null | undefined): { name: string; disc: number } | null {
  const t = String(title || "");
  const m = FILM_DISC_RE.exec(t);
  if (!m) return null;
  const name = t.slice(0, m.index).replace(/[\s\-–:,(\[]+$/, "").trim();
  return name ? { name, disc: Number(m[1]) } : null;
}

export function parseTitle(title: string | null | undefined): { name: string; season: number; disc: number | null } | null {
  const t = String(title || "");
  const m = SEASON_RE.exec(t);
  if (!m) return null;
  const name = t.slice(0, m.index).replace(/[\s\-–:,(]+$/, "").trim();
  const rest = t.slice(m.index + m[0].length);
  const dm = DISC_RE.exec(rest);
  return { name, season: Number(m[1]), disc: dm ? Number(dm[1]) : null };
}

/**
 * The season a DVD belongs to, from its edited season, its title, or (when the title says nothing) its
 * file name / volume label. The series name is the title, minus any "S02 D1" in it. Discs matched to a TV
 * series on TMDB are grouped by that series, so the seasons of a revival ("Will & Grace", 2017) stay apart
 * from the original's. Without a season, a DVD with a disc number (edited, or "Titanic Disc 2" in its title,
 * file name or volume label) is a film on several discs: season is null and the discs of the same film name
 * form one group. Otherwise null.
 */
export function seasonOf(d: Disc): SeasonInfo | null {
  if (d.kind === "cd") return null;
  const file = String(d.rel || "").replace(/^.*\//, "").replace(/\.[^.]*$/, "").replace(/[_.]+/g, " ");
  const label = String(d.label || "").replace(/[_.]+/g, " ");
  const fromTitle = parseTitle(d.title);
  const p: { season?: number; disc?: number | null } = fromTitle || parseTitle(file) || parseTitle(label) || {};
  let name = (fromTitle && fromTitle.name) || d.title;
  const season = given(d.season) ? d.season : p.season;
  if (!name) return null;
  if (!given(season)) {
    const film = parseFilmDisc(d.title);
    const f: { disc?: number } = film || parseFilmDisc(file) || parseFilmDisc(label) || {};
    const disc = given(d.disc) ? d.disc : f.disc;
    if (!given(disc)) return null;
    name = (film && film.name) || d.title;
    return { key: "film:" + name.toLowerCase(), name, season: null, disc };
  }
  const series = d.tmdb_series ? "tmdb:" + d.tmdb_series : name.toLowerCase();
  return { key: series + "|" + season, name, season, disc: given(d.disc) ? d.disc : p.disc };
}

/** "Friends – Season 2", or just the name of a film on several discs. */
export function groupHeading(s: { name: string; season: number | null }): string {
  return s.season === null ? s.name : t("seasonHeading", { name: s.name, n: s.season });
}

export function byDiscNumber(a: Disc, b: Disc): number {
  const sa = seasonOf(a);
  const sb = seasonOf(b);
  return num(sa && sa.disc, 9999) - num(sb && sb.disc, 9999) || cmpText(a.title, b.title);
}

/** A collection's discs in order: the films by year, disc and title, and each series whole at the year it began,
 * season after season (S1 D1, S1 D2, S2 D1...), whether its discs have that year or their season's. */
export function inOrder(discs: Disc[]): Disc[] {
  const began: Record<string, number> = {};
  const all = discs.map((d) => {
    const s = seasonOf(d);
    const series = s && s.season !== null ? s.key.slice(0, s.key.lastIndexOf("|")) : "";
    const year = num(d.year, 99999);
    if (series) began[series] = Math.min(year, num(began[series], 99999));
    return { d, s, series, year };
  });
  for (const x of all) if (x.series) x.year = began[x.series];
  all.sort((a, b) => a.year - b.year || Number(!!a.series) - Number(!!b.series) ||
    (a.series ? cmpText(a.s!.name, b.s!.name) || cmpText(a.series, b.series) || a.s!.season! - b.s!.season! : 0) || byDiscNumber(a.d, b.d));
  return all.map((x) => x.d);
}

/** The card a disc shares with others: its season's, or its film's on several discs. The numbered discs of a
 * collection that came out in the same year are one film, even if their titles differ. */
export function groupOf(d: Disc): SeasonInfo | null {
  const s = seasonOf(d);
  if (s && s.season === null && d.collection && d.year) return { ...s, key: "film:" + d.collection.key + "@" + d.year };
  return s;
}

/** A collection's name without the word TMDB ends it with ("Jurassic Park: Coleção"); one named in the editor as it is. */
export function collectionName(c: { key: string; name: string }): string {
  if (c.key.indexOf("tmdb:") !== 0) return c.name;
  return c.name.replace(/[\s:\-–(\[]+(?:the\s+)?(?:cole[cç][aã]o|colecci[oó]n|collection)[)\]]?$/i, "").trim() || c.name;
}

/** The collections with two films or more among the discs, by name. The discs of one film alone are none, unless the
 * collection was named in the editor. */
export function collectionsOf(discs: Disc[]): Collection[] {
  const by: Record<string, Collection> = {};
  for (const d of discs) {
    if (!d.collection) continue;
    const k = d.collection.key;
    (by[k] = by[k] || { key: k, name: collectionName(d.collection), discs: [], films: 0 }).discs.push(d);
  }
  const out = Object.keys(by).map((k) => by[k]);
  for (const c of out) {
    c.discs = inOrder(c.discs);
    c.films = new Set(c.discs.map((d) => groupOf(d)?.key || d.id)).size;
  }
  return out.filter((c) => c.films > 1 || (c.discs.length > 1 && c.key.indexOf("tmdb:") !== 0))
    .sort((a, b) => cmpText(a.name, b.name));
}

/** The years of a collection's films: "2001–2011", or one year, or "". */
export function yearSpan(discs: Disc[]): string {
  const years = discs.map((d) => d.year).filter((y): y is number => typeof y === "number" && y > 0);
  if (!years.length) return "";
  const lo = Math.min(...years), hi = Math.max(...years);
  return lo === hi ? String(lo) : lo + "–" + hi;
}

/** The line under a collection's name: "1993–2001 · 3 films" (discs, when it holds more than films). */
export function collectionText(c: Collection): string {
  const onlyFilms = c.discs.every((d) => d.kind !== "cd" && !(seasonOf(d)?.season));
  const seen = c.discs.filter((d) => d.watched).length;
  return [
    yearSpan(c.discs),
    onlyFilms ? tn("films", c.films) : tn("discs", c.discs.length),
    seen ? t("group.seenOf", { seen, total: c.discs.length }) : "",
  ].filter(Boolean).join(" · ");
}

/** What a collection's card shows: the first film's picture that has one, and a cover of each of the first films. */
export function collectionArt(c: Collection): { backdrop: string | null; covers: Disc[] } {
  const seen: Record<string, boolean> = {};
  const covers = c.discs.filter((d) => {
    const k = groupOf(d)?.key || d.id;
    return seen[k] ? false : (seen[k] = true);
  });
  return { backdrop: c.discs.find((d) => d.backdrop)?.backdrop || null, covers: covers.slice(0, 3) };
}

/**
 * Replaces the discs of a season (or of a film) that appear more than once by a single group, kept at the place
 * of its first disc in the current sort order.
 */
export function collapse(items: Disc[]): Item[] {
  const groups: Record<string, Group> = {};
  for (const d of items) {
    const s = groupOf(d);
    if (!s) continue;
    (groups[s.key] = groups[s.key] || { key: s.key, name: s.name, season: s.season, discs: [] }).discs.push(d);
  }
  const out: Item[] = [];
  const placed: Record<string, boolean> = {};
  for (const d of items) {
    const s = groupOf(d);
    const g = s && groups[s.key];
    if (!g || g.discs.length < 2) {
      out.push(d);
      continue;
    }
    if (placed[g.key]) continue;
    placed[g.key] = true;
    g.discs.sort(byDiscNumber);
    out.push(g);
  }
  return out;
}

// ------------------------------------------------------------------------- browse by letter

/** The letters of the A to Z bar: A to Z, then "#" for a title that starts with anything else. */
export const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ#".split("");

/** The letter a title sorts under: its first letter without accents ("Édith" → "E"), or "#". */
export function letterOf(title: string): string {
  const c = (title || "").trim().charAt(0).normalize("NFD").charAt(0).toUpperCase();
  return c >= "A" && c <= "Z" ? c : "#";
}

/** The letter a card sorts under by title: a disc's sort title, or a group's first disc in that order. */
export function itemLetter(item: Item): string {
  const discs = isGroup(item) ? item.discs.slice().sort(byTitle) : [item];
  return letterOf(discs[0].sort_title || discs[0].title);
}

/** For each letter, the first card of the sections (in their order) that sorts under it. */
export function letterTargets(sections: { items: Item[] }[]): Record<string, Item> {
  const out: Record<string, Item> = {};
  for (const sec of sections) for (const it of sec.items) {
    const l = itemLetter(it);
    if (!out[l]) out[l] = it;
  }
  return out;
}

/** The names of the collections the discs show in, for the editor's suggestions. */
export function collectionNames(discs: Disc[]): string[] {
  const seen: Record<string, string> = {};
  for (const d of discs) if (d.collection) seen[d.collection.name.toLowerCase()] = d.collection.name;
  return Object.keys(seen).map((k) => seen[k]).sort(cmpText);
}

// ------------------------------------------------------------------------- sorting and filtering

/** The sort title set in the editor, or else the title shown. */
function byTitle(a: Disc, b: Disc): number {
  return cmpText(a.sort_title || a.title, b.sort_title || b.title) || cmpText(a.title, b.title);
}

export const sorters: Record<SortKey, (a: Disc, b: Disc) => number> = {
  title: byTitle,
  "year-desc": (a, b) => num(b.year, -1) - num(a.year, -1) || byTitle(a, b),
  "year-asc": (a, b) => num(a.year, 99999) - num(b.year, 99999) || byTitle(a, b),
  added: (a, b) => b.added - a.added || byTitle(a, b),
  series: (a, b) => {
    let sa = seasonOf(a);
    let sb = seasonOf(b);
    if (sa && sa.season === null) sa = null; // a film on several discs sorts by title
    if (sb && sb.season === null) sb = null;
    if (!sa !== !sb) return sa ? -1 : 1; // discs of a season first
    if (!sa || !sb) return byTitle(a, b) || byDiscNumber(a, b);
    return (
      cmpText(sa.name, sb.name) ||
      num(a.tmdb_series, 0) - num(b.tmdb_series, 0) || // same-named series (a revival) apart
      (sa.season as number) - (sb.season as number) ||
      num(sa.disc, 0) - num(sb.disc, 0) ||
      cmpText(a.title, b.title)
    );
  },
};

/** The tag a genre is listed under: its name in the app's language ("Documentary" is "Documentário"). */
export function genreTag(aliases: Record<string, string>, g: string): string {
  return Object.prototype.hasOwnProperty.call(aliases, g) ? aliases[g] : g;
}

/** A disc's genres as tags, without repeats ("Comedy" and "Comédia" are one tag). */
export function discTags(aliases: Record<string, string>, d: Disc): string[] {
  const seen: Record<string, boolean> = {};
  return d.genres.map((g) => genreTag(aliases, g)).filter((g) => {
    const k = g.toLowerCase();
    if (seen[k]) return false;
    seen[k] = true;
    return true;
  });
}

/** The discs that match the search, in the chosen order. */
export function visibleList(discs: Disc[], prefs: Prefs, filter: string, aliases: Record<string, string>): Disc[] {
  const q = filter.trim();
  const finds = finder(q, (d) => discTags(aliases, d));
  const list = discs.filter((d) => {
    // Also the watched discs of a season: its card keeps only the ones still to watch.
    if (prefs.hideWatched && !q && d.watched && !d.resume) return false;
    return !q || finds(d);
  });
  list.sort(sorters[prefs.sort] || sorters.title);
  return list;
}

// ------------------------------------------------------------------------- texts

/** "Watched" for DVDs, "Listened" for audio CDs. */
export function seenLabel(d: Disc): string {
  return t(d.kind === "cd" ? "watched.cd" : "watched.dvd");
}

/** "Continue at 1:23:10" for a DVD, "Continue: track 7 · 1:02" for a CD. */
export function resumeText(d: Disc): string {
  const r = d.resume;
  if (!r) return "";
  return d.kind === "cd"
    ? t("resume.cd", { track: r.track || 1, time: fmtTime(r.track_time) })
    : t("resume.dvd", { time: fmtTime(r.time) });
}

/** The line under a card's title. */
export function subText(d: Disc): string {
  const parts: (string | number)[] = [];
  if (d.kind === "cd") {
    if (d.artist) parts.push(d.artist);
    if (d.year) parts.push(d.year);
    parts.push(tn("tracks", d.track_count));
    return parts.join(" · ");
  }
  if (d.year) parts.push(d.year);
  const st: string[] = [];
  if (given(d.season)) st.push(t("seasonShort", { n: d.season }));
  if (given(d.disc)) st.push(t("discShort", { n: d.disc }));
  if (st.length) parts.push(st.join(" "));
  return parts.join(" · ");
}

/** Number of discs behind the cards (a group stands for several). */
export function discCount(items: Item[]): number {
  return items.reduce((n, it) => n + (isGroup(it) ? it.discs.length : 1), 0);
}

/** The other discs grouped with this one (same season, or same film on several discs). */
export function groupSiblings(discs: Disc[], d: Disc): Disc[] {
  const s = seasonOf(d);
  if (!s) return [];
  return discs.filter((o) => {
    const so = o.id !== d.id && seasonOf(o);
    return so && so.key === s.key;
  });
}

export interface Section {
  title: string;
  items: Item[];
  progress: boolean;
  /** a row of a genre (its tag), which runs off the side of the page */
  genre?: string;
  /** a "Because you watched" row: the id of the disc watched */
  because?: string;
  /** the next disc of each series begun (see nextUp) */
  next?: boolean;
}

/**
 * The next disc of each series (or film on several discs) begun: the first one not watched after the last one
 * watched, going on to the next season once one is all watched. None while one of its discs is in progress (it is
 * under "Continue watching").
 */
export function nextUp(discs: Disc[]): Disc[] {
  const series: Record<string, { season: number; disc: number; d: Disc }[]> = {};
  for (const d of discs) {
    const s = seasonOf(d);
    if (!s) continue;
    const id = s.season === null ? s.key : s.key.slice(0, s.key.lastIndexOf("|"));
    (series[id] = series[id] || []).push({ season: num(s.season, 0), disc: num(s.disc, 0), d });
  }
  const out: Disc[] = [];
  for (const id of Object.keys(series)) {
    const list = series[id];
    if (list.some((x) => x.d.resume)) continue;
    list.sort((a, b) => a.season - b.season || a.disc - b.disc || cmpText(a.d.title, b.d.title));
    let last = -1;
    list.forEach((x, i) => {
      if (x.d.watched) last = i;
    });
    if (last < 0) continue;
    const next = list.slice(last + 1).find((x) => !x.d.watched);
    if (next) out.push(next.d);
  }
  return out;
}

// ------------------------------------------------------------------------- genre rows

/** The fewest DVD cards a tab needs for its genre rows, the fewest cards a genre needs for a row, how many rows, and
 * how many cards a row holds. */
export const GENRE_ROWS_FROM = 12, GENRE_ROW_MIN = 5, GENRE_ROWS = 4, GENRE_ROW_MAX = 15;

/**
 * The rows of the most common genres of a tab's DVDs: a genre with enough cards (a season or a collection counts
 * once, by the disc of it to watch next), its discs not yet watched first, then the best rated. None for a tab with
 * few DVDs.
 */
export function genreRows(items: Item[], aliases: Record<string, string>): { genre: string; discs: Disc[] }[] {
  const films = items.map((it) => (isGroup(it) ? it.discs.find((d) => !d.watched) || it.discs[0] : it)).filter((d) => d.kind !== "cd");
  const next: Record<string, Disc> = {}; // each collection's film to watch next
  for (const d of inOrder(films.filter((x) => x.collection))) {
    const k = d.collection!.key;
    if (!next[k] || (next[k].watched && !d.watched)) next[k] = d;
  }
  const cards = films.filter((d) => !d.collection || next[d.collection.key] === d);
  if (cards.length < GENRE_ROWS_FROM) return [];
  const by: Record<string, { genre: string; discs: Disc[] }> = {};
  for (const d of cards) for (const g of discTags(aliases, d)) {
    const k = g.toLowerCase();
    (by[k] = by[k] || { genre: g, discs: [] }).discs.push(d);
  }
  return Object.keys(by).map((k) => by[k])
    .filter((r) => r.discs.length >= GENRE_ROW_MIN)
    .sort((a, b) => b.discs.length - a.discs.length || cmpText(a.genre, b.genre))
    .slice(0, GENRE_ROWS)
    .map((r) => ({
      genre: r.genre,
      discs: r.discs.slice().sort((a, b) => Number(a.watched) - Number(b.watched) || num(b.rating, 0) - num(a.rating, 0) || byTitle(a, b))
        .slice(0, GENRE_ROW_MAX),
    }));
}

/** The fewest cards a "Because you watched" row needs (as the server's). */
export const BECAUSE_MIN = 4;

/** The server's "Because you watched" rows for a tab: the disc watched is in it, and so are the cards shown. */
export function becauseRows(rows: BecauseRow[], pool: Disc[], list: Disc[]): { from: Disc; discs: Disc[] }[] {
  const inPool: Record<string, Disc> = {};
  for (const d of pool) inPool[d.id] = d;
  const shown: Record<string, Disc> = {};
  for (const d of list) shown[d.id] = d;
  const out: { from: Disc; discs: Disc[] }[] = [];
  for (const r of rows) {
    const from = inPool[r.from];
    const discs = r.discs.map((id) => shown[id]).filter((d) => !!d);
    if (from && discs.length >= BECAUSE_MIN) out.push({ from, discs });
  }
  return out;
}

export interface Layout {
  /** Above every section: the collections with a film in the tab, or named as the search. */
  collections: Collection[];
  sections: Section[];
  /** How many discs the tab (or the search) holds. */
  count: string;
  /** Shown when no card is: why. */
  empty: "none" | "no-favorites" | "no-match" | "all-watched" | null;
}

/**
 * A tab as shown: discs in progress first, in a section of their own (even when already watched; one that
 * belongs to a season also stays in its group's card), then the next disc of each series begun, then one section
 * per kind. A search looks through every library, and leaves the discs in progress where they are.
 */
export function layout(all: Disc[], tab: Tab, prefs: Prefs, filter: string, aliases: Record<string, string>,
  because: BecauseRow[] = []): Layout {
  const searching = filter.trim() !== "";
  const pool = searching ? all : tabDiscs(all, tab);
  const list = visibleList(pool, prefs, filter, aliases);
  const progress = searching ? [] : list.filter((d) => d.resume);
  const grouped: Record<string, boolean> = {};
  for (const it of collapse(list)) if (isGroup(it)) for (const d of it.discs) grouped[d.id] = true;
  const rest = list.filter((d) => searching || !d.resume || grouped[d.id]);

  // Every film of theirs, also from another library; one all watched goes with the watched discs.
  const inTab: Record<string, boolean> = {};
  for (const d of pool) if (d.collection) inTab[d.collection.key] = true;
  const collections = "favorites" in tab && !searching ? [] : collectionsOf(all).filter((c) => (searching
    ? hasWords(c.name, filter)
    : inTab[c.key] && !(prefs.hideWatched && c.discs.every((d) => d.watched))));

  const sections: Section[] = [];
  if (progress.length) {
    const onlyCd = progress.every((d) => d.kind === "cd");
    const anyCd = progress.some((d) => d.kind === "cd");
    const title = onlyCd ? "section.continueListening" : anyCd ? "section.continue" : "section.continueWatching";
    sections.push({ title: t(title), items: progress, progress: true });
  }
  // then the next disc of each series begun, also left in its season's card
  const upNext: Record<string, boolean> = {};
  for (const d of searching ? [] : nextUp(pool)) upNext[d.id] = true;
  const next = list.filter((d) => upNext[d.id]);
  if (next.length) sections.push({ title: t("section.nextUp"), items: next, progress: false, next: true });
  // Blu-rays, DVDs and CDs are not mixed. Headings only matter when there are more than one of them, or under the
  // "Continue" section.
  const kinds: Record<string, boolean> = {};
  for (const d of list) kinds[shelfOf(d)] = true;
  // then "Because you watched", not among the favorites
  const recs = !searching && !("favorites" in tab) ? becauseRows(because, pool, list) : [];
  for (const r of recs) sections.push({ title: t("because.title", { title: r.from.title }), items: r.discs, progress: false, because: r.from.id });
  // then rows of the most common genres, not among the favorites
  const rows = !searching && prefs.genreRows && !("favorites" in tab) ? genreRows(collapse(rest), aliases) : [];
  for (const r of rows) sections.push({ title: r.genre, items: r.discs, progress: false, genre: r.genre });
  const showHeadings = Object.keys(kinds).length > 1 || progress.length > 0 || next.length > 0 || recs.length > 0 || rows.length > 0 || collections.length > 0;
  for (const [kind, heading] of [["bluray", t("blurays")], ["dvd", t("dvds")], ["cd", t("musicCds")]] as const) {
    const items = collapse(rest.filter((d) => shelfOf(d) === kind));
    if (items.length) sections.push({ title: showHeadings ? heading : "", items, progress: false });
  }

  let empty: Layout["empty"] = null;
  if (searching && !list.length) empty = collections.length ? null : "no-match";
  else if (!pool.length) empty = "favorites" in tab ? "no-favorites" : "none";
  else if (!list.length) empty = "all-watched";
  return { collections, sections, count: list.length ? tn("discs", list.length) : "", empty };
}
