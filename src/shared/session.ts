// Who is logged in. Every page but the login and the setup asks first (loadMe), so its texts come in the
// user's language; a call answered "log in first" leads back to the login (see api.ts).
import { api } from "./api";
import { setLang } from "./i18n";
import type { Lang } from "./i18n";

export interface Me {
  id: number;
  /** What the account logs in with: a code of lowercase letters and digits. */
  username: string;
  /** The name shown. */
  name: string;
  admin: boolean;
  /** May edit the discs' details and covers (always, for an administrator). */
  can_edit: boolean;
  /** Sees every library, or those whose ids are in libraries. */
  all_libraries: boolean;
  libraries: string[];
  /** Sees only what is rated for children. */
  kids: boolean;
  /** "" for the browser's language. */
  lang: "" | Lang;
  /** The most one's discs play at ("" for the server's settings): "1080", "720", "480" or "360". */
  quality?: string;
  created: number;
  /** The account is a Jellyfin user's, who logs in with Jellyfin's password. */
  jellyfin?: boolean;
  /** The address of the picture of the avatar the user chose, or null for none. */
  avatar?: string | null;
}

/** The user, with the interface in their language. A page that gets no user is already on its way to the login. */
export async function loadMe(): Promise<Me> {
  const me = await api<Me>("/api/me");
  if (me.lang) setLang(me.lang);
  return me;
}

/** Where the login goes next: a path on this server only. */
export function nextPath(): string {
  return localPath(new URLSearchParams(window.location.search).get("next"));
}

/** The path if it is one of this server's, else "/". "//host" and "/\host" are other servers' addresses, and so is
 * either with a tab or a line break in it, which browsers take out of an address. */
export function localPath(path: string | null): string {
  return path && /^\/(?![/\\])[^\u0000-\u001f]*$/.test(path) ? path : "/";
}
