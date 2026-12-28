// The search of the library and of the collection's editor. Every word must be found, in any order and without
// accents, and the season, disc, year and format may be said too: "simpsons season 6", "simpsons s6d2",
// "simpsons 6ª temporada disco 2", "dracula 1992", "glee blu-ray".
import type { Disc } from "../shared/types";
import { seasonOf } from "./catalog";

/** Lowered, without accents, and only letters and digits: "WALL·E" is "wall e", "6ª" is "6a". */
export function plain(s: string): string {
  return s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

const SEASON = "season|temporada|temp|saison|staffel";
const DISC = "discs?|disks?|discos?";
const SEASON_AFTER = new RegExp(`(^| )(?:${SEASON}|s|t) ?0*(\\d{1,2})(?=$| |d ?\\d)`);
const SEASON_BEFORE = new RegExp(`(^| )0*(\\d{1,2}) ?(?:a|o|st|nd|rd|th)? (?:${SEASON})(?=$| )`);
const DISC_AFTER = new RegExp(`(^| )(?:${DISC}|dvd|cd|d) ?0*(\\d{1,2})(?=$| )`);
const UNFINISHED = new RegExp(`^(?:${SEASON}|${DISC})$`); // its number is still to be typed
// they join the words of a title, and differ between a title and its translation: "The Simpsons", "Os Simpsons"
const JOINING = /^(?:the|an?|of|and|os?|as|d[aeo]|d[ao]s|e)$/;

/** The text holds the words; a number at their end is a whole one ("season 1" is not in "season 10"). */
function holds(text: string, words: string): boolean {
  for (let i = text.indexOf(words); i !== -1; i = text.indexOf(words, i + 1)) {
    if (!/\d$/.test(words) || !/\d/.test(text.charAt(i + words.length))) return true;
  }
  return false;
}

const holdsNumber = (text: string, n: string) => new RegExp("(^|\\D)0*" + Number(n) + "(?=\\D|$)").test(text);

/** Whether the text has every word of the search. */
export function hasWords(text: string, search: string): boolean {
  const hay = plain(text);
  return plain(search).split(" ").every((w) => hay.indexOf(w) !== -1);
}

/** The test of a search: whether it finds a disc. tags: the genres as shown, besides the disc's own. */
export function finder(search: string, tags: (d: Disc) => string[] = () => []): (d: Disc) => boolean {
  const whole = plain(search);
  const wants: { said: string; ok(d: Disc): boolean }[] = [];
  let rest = whole;
  const take = (re: RegExp, ok: (d: Disc, n: number) => boolean) => {
    const m = re.exec(rest);
    if (!m) return false;
    rest = (rest.slice(0, m.index) + " " + rest.slice(m.index + m[0].length)).replace(/ +/g, " ").trim();
    wants.push({ said: m[0].trim(), ok: (d) => ok(d, Number(m[2])) });
    return true;
  };
  const season = (d: Disc, n: number) => (seasonOf(d)?.season ?? d.season) === n;
  if (!take(SEASON_BEFORE, season)) take(SEASON_AFTER, season);
  take(DISC_AFTER, (d, n) => (seasonOf(d)?.disc ?? d.disc) === n);
  take(/(^| )blu ?rays?(?=$| )/, (d) => d.format === "bluray");
  take(/(^| )dvds?(?=$| )/, (d) => d.kind === "dvd" && d.format !== "bluray");
  take(/(^| )cds?(?=$| )/, (d) => d.kind === "cd");
  let words = rest.split(" ").filter(Boolean);
  const telling = words.filter((w) => !JOINING.test(w));
  if (telling.length || wants.length) words = telling;

  return (d) => {
    const names = plain([d.title, d.sort_title, d.artist].concat(d.genres, tags(d)).filter(Boolean).join(" "));
    if (holds(names, whole)) return true; // as written, also "Open Season 2"
    const text = names + " " + plain(d.rel + " " + d.label);
    return wants.every((w) => w.ok(d) || holds(names, w.said)) && words.every((w, i) => {
      if (/^\d+$/.test(w)) return holdsNumber(text, w) || (w.length > 2 && String(d.year || "").indexOf(w) === 0) || d.season === Number(w) || d.disc === Number(w);
      return text.indexOf(w) !== -1 || (i > 0 && i === words.length - 1 && UNFINISHED.test(w));
    });
  };
}
