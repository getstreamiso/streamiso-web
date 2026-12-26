// The users' playlists (docs/API.md, Playlists): what an item is called, and the changes the pages make to them.
import type { Playlist, PlaylistItem, PlaylistItemRef } from "../shared/types";
import { api, json } from "../shared/api";
import { t } from "../shared/i18n";

/** An item's two lines: what it is (the episode, the track, the title; the disc for a whole one) and, under it,
 * its disc (nothing for a whole disc). */
export function itemLabel(it: PlaylistItem): { main: string; sub: string } {
  const disc = it.disc_title || t("pls.missingDisc");
  if (it.missing) return { main: disc, sub: t("pls.missing") };
  if (it.track) return { main: it.name || t("pls.track", { n: it.track }), sub: disc };
  if (it.title) {
    let main = it.episode
      ? t("dp.episode", { n: it.episode }) + (it.name ? " · " + it.name : "")
      : t("dp.title", { n: it.title });
    if (it.chapter) main += " · " + t("dp.chapter", { n: it.chapter });
    return { main, sub: disc };
  }
  return { main: disc, sub: "" };
}

/** The items with the one at i moved by one place up (-1) or down (+1); the same list at an edge. */
export function moved<T>(items: T[], i: number, by: -1 | 1): T[] {
  const j = i + by;
  if (i < 0 || i >= items.length || j < 0 || j >= items.length) return items;
  const out = items.slice();
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

/** What PUT /api/playlists/<id> takes back of the items. */
export function refs(items: PlaylistItem[]): PlaylistItemRef[] {
  return items.map((it) => ({ disc: it.disc, title: it.title, chapter: it.chapter, track: it.track }));
}

/** The seconds an item plays, added up; null when one is not known (a whole disc). */
export function totalTime(items: PlaylistItem[]): number | null {
  let sum = 0;
  for (const it of items) {
    if (it.missing) continue;
    if (!it.duration) return null;
    sum += it.duration;
  }
  return sum;
}

export const playlists = {
  list: () => api<{ playlists: Playlist[] }>("/api/playlists").then((r) => r.playlists),
  get: (id: number) => api<Playlist>("/api/playlists/" + id),
  create: (name: string, items: PlaylistItemRef[] = []) => api<Playlist>("/api/playlists", json("POST", { name, items })),
  add: (id: number, item: PlaylistItemRef) => api<Playlist>("/api/playlists/" + id + "/items", json("POST", item)),
  update: (id: number, change: { name?: string; items?: PlaylistItemRef[] }) =>
    api<Playlist>("/api/playlists/" + id, json("PUT", change)),
  remove: (id: number) => api("/api/playlists/" + id, { method: "DELETE" }),
};
