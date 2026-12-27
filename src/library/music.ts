// The artist pages: whose albums a CD is, by the name on it.
import type { Disc } from "../shared/types";
import { t } from "../shared/i18n";

/** An artist's name as the server compares it: lowered, letters and digits only, words apart by one space. */
export function artistKey(name: string | null | undefined): string {
  return (name || "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).join(" ");
}

/** The library's CDs of an artist, the oldest first (those without a year last), but the one left out. */
export function albumsOf(discs: Disc[], name: string, except?: string): Disc[] {
  const key = artistKey(name);
  if (!key) return [];
  return discs
    .filter((d) => d.kind === "cd" && d.id !== except && artistKey(d.artist) === key)
    .sort((a, b) => (Number(a.year) || 9999) - (Number(b.year) || 9999) || a.title.localeCompare(b.title));
}

/** The decade of a year ("1997" → "1990s"), or "" without one. */
export function decadeOf(year: string | number | null | undefined): string {
  const y = Number(year);
  return y >= 1000 && y <= 2999 ? Math.floor(y / 10) * 10 + "s" : "";
}

/** The library's CDs of a decade ("1990s"), the oldest first. */
export function decadeAlbums(discs: Disc[], decade: string): Disc[] {
  return discs
    .filter((d) => d.kind === "cd" && decadeOf(d.year) === decade)
    .sort((a, b) => Number(a.year) - Number(b.year) || a.title.localeCompare(b.title));
}

/** "Anos 1990", "1990s". */
export function decadeName(decade: string): string {
  return t("mix.decade", { n: decade.replace(/s$/, "") });
}

/** "1970" or "1970 – 1991" from an artist's dates ("1970-06-27"): their active years, or their life. */
export function yearsText(begin: string, end: string, ended: boolean): string {
  const from = (begin || "").slice(0, 4);
  const to = (end || "").slice(0, 4);
  if (!from) return to;
  return to ? from + " – " + to : ended ? from + " – ?" : from;
}
