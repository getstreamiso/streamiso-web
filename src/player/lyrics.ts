// A CD track's lyrics in the player (GET /api/disc/<id>/lyrics/<n>, from LRCLIB): the timed line being sung.
import { api, ApiError } from "../shared/api";

export interface LyricsAnswer {
  n: number;
  plain: string;
  synced: { t: number; text: string }[];
  instrumental: boolean;
  source: string;
}

/** What the lyrics view shows: the lyrics, none found, or the service not answering. */
export type LyricsState = { n: number; lyrics: LyricsAnswer } | { n: number; none: true } | { n: number; failed: true };

/** The line sung at that time: the last one started (-1 before the first). */
export function lineAt(lines: { t: number }[], time: number): number {
  let lo = 0, hi = lines.length - 1, at = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].t <= time) {
      at = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return at;
}

const kept = new Map<string, Promise<LyricsState>>();

/** A track's lyrics, asked once per page (a failure is asked again the next time). */
export function loadLyrics(disc: string, n: number): Promise<LyricsState> {
  const key = disc + ":" + n;
  let p = kept.get(key);
  if (!p) {
    p = api<LyricsAnswer>("/api/disc/" + encodeURIComponent(disc) + "/lyrics/" + n).then(
      (lyrics): LyricsState => ({ n, lyrics }),
      (err): LyricsState => {
        if (err instanceof ApiError && err.code === "no_lyrics") return { n, none: true };
        kept.delete(key);
        return { n, failed: true };
      });
    kept.set(key, p);
  }
  return p;
}
