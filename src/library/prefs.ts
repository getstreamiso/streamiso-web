// The library's settings, kept in the browser between visits.
import { sessionPath } from "../shared/api";
import type { Prefs, SortKey } from "./catalog";

const KEY = "streamisoPrefs";

export function loadPrefs(): Prefs {
  const prefs: Prefs = { sort: "title", hideWatched: true, genreRows: true };
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || "{}");
    if (p.sort) prefs.sort = p.sort as SortKey;
    if (typeof p.hideWatched === "boolean") prefs.hideWatched = p.hideWatched;
    if (typeof p.genreRows === "boolean") prefs.genreRows = p.genreRows;
  } catch {
    /* no localStorage: the defaults */
  }
  return prefs;
}

export function savePrefs(prefs: Prefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    /* ignore */
  }
}

// The disc this tab opened, so coming back from the player (a TV's Back button) stops it. Only that one:
// it never cuts off someone watching on another device.
const PLAYING = "streamisoPlaying";

/** session: the player session the disc plays in. */
export function markPlaying(session: string): void {
  try {
    sessionStorage.setItem(PLAYING, session);
  } catch {
    /* ignore */
  }
}

export function stopIfWeStartedIt(): void {
  try {
    const session = sessionStorage.getItem(PLAYING);
    if (session) {
      sessionStorage.removeItem(PLAYING);
      fetch(sessionPath(session) + "/stop", { method: "POST" });
    }
  } catch {
    /* sessionStorage unavailable: fine */
  }
}
