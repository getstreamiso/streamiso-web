// One's avatar, on the profile: the picture shown instead of one's initial, picked from the gallery the server makes
// from the library (the main characters of films and series, some by the photo of who plays them).
import { useEffect, useState } from "preact/hooks";
import { api, errorText, json } from "../shared/api";
import { UserAvatar } from "../shared/Avatar";
import { t } from "../shared/i18n";
import type { Me } from "../shared/session";

export interface AvatarItem {
  id: string;
  /** The character's or the actor's name; "" for a picture with no name. */
  name: string;
  /** The character an actor plays, shown first; "" for a cartoon's character, or who is themselves. */
  role: string;
  title: string;
  image: string;
}

export interface AvatarGroup {
  title: string;
  items: AvatarItem[];
}

function fold(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/** The gallery by title, in the server's order, keeping what matches the search (name, role or title). */
export function groupAvatars(list: AvatarItem[], query: string): AvatarGroup[] {
  const q = fold(query.trim());
  const out: AvatarGroup[] = [];
  for (const a of list) {
    if (q && ![a.name, a.role, a.title].some((s) => fold(s).includes(q))) continue;
    const last = out[out.length - 1];
    if (last && last.title === a.title) last.items.push(a);
    else out.push({ title: a.title, items: [a] });
  }
  return out;
}

/** Where the gallery's pictures come from, each once, in this order: the id's prefix of each avatar shown. */
export const AVATAR_SOURCES = ["tmdb", "tvdb", "fanart", "anilist"] as const;
export type AvatarSource = (typeof AVATAR_SOURCES)[number];

export function avatarSources(list: AvatarItem[]): AvatarSource[] {
  const used = new Set(list.map((a) => a.id.slice(0, a.id.indexOf("-"))));
  return AVATAR_SOURCES.filter((s) => used.has(s));
}

/** The credit each source asks for, with a link to it. TheTVDB's is its own wording. */
function Credits({ sources }: { sources: AvatarSource[] }) {
  if (!sources.length) return null;
  const link = (href: string, text: string) => <a href={href} target="_blank" rel="noopener noreferrer">{text}</a>;
  return (
    <div class="av-credits muted small">
      {sources.includes("tmdb") && <p>{t("av.creditTmdb")} {link("https://www.themoviedb.org", "TMDB")}</p>}
      {sources.includes("tvdb") && (
        <p>{t("av.creditTvdb")} {link("https://thetvdb.com", "TheTVDB")}. {link("https://thetvdb.com/subscribe", t("av.creditTvdbMore"))}</p>
      )}
      {sources.includes("fanart") && <p>{t("av.creditFanart")} {link("https://fanart.tv", "fanart.tv")}</p>}
      {sources.includes("anilist") && <p>{t("av.creditAnilist")} {link("https://anilist.co", "AniList")}</p>}
    </div>
  );
}

/** What a picture is called: the name, with the role an actor plays. */
export function avatarLabel(a: AvatarItem): string {
  if (!a.name) return a.title;
  return a.role ? t("av.as", { name: a.name, role: a.role }) : a.name;
}

function Gallery({ me, onPick, onClose }: { me: Me; onPick(id: string): void; onClose(): void }) {
  const [list, setList] = useState<AvatarItem[] | null>(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    api<{ avatars: AvatarItem[] }>("/api/avatars").then((r) => setList(r.avatars), (err) => setError(errorText(err, t("av.loadFailed"))));
  }, []);

  const groups = list ? groupAvatars(list, query) : [];
  return (
    <div class="av-gallery">
      <div class="actions">
        <input type="search" placeholder={t("av.search")} aria-label={t("av.search")} value={query}
          onInput={(e) => setQuery((e.target as HTMLInputElement).value)} />
        <div class="spacer" />
        <button type="button" onClick={onClose}>{t("av.close")}</button>
      </div>
      <p class="error" hidden={!error}>{error}</p>
      {list && list.length === 0 && <p class="muted">{me.admin ? t("av.emptyAdmin") : t("av.empty")}</p>}
      {list && list.length > 0 && groups.length === 0 && <p class="muted">{t("av.noMatch")}</p>}
      {groups.map((g) => (
        <section key={g.title} class="av-group">
          <h4>{g.title}</h4>
          <div class="av-grid">
            {g.items.map((a) => (
              <button key={a.id} type="button" class="av-pick" title={avatarLabel(a)} aria-pressed={me.avatar === a.image}
                onClick={() => onPick(a.id)}>
                <img src={a.image} alt="" loading="lazy" draggable={false} />
                <span>{a.role || a.name || "\u00a0"}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
      {list && <Credits sources={avatarSources(list)} />}
    </div>
  );
}

export function AvatarSection({ me, onChange }: { me: Me; onChange(me: Me): void }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");

  async function choose(id: string) {
    setError("");
    try {
      onChange(await api<Me>("/api/me/avatar", json("PUT", { avatar: id })));
      setOpen(false);
    } catch (err) {
      setError(errorText(err, t("ed.saveFailed")));
    }
  }

  return (
    <section class="panel">
      <h3>{t("av.title")}</h3>
      <div class="av-current">
        <UserAvatar name={me.name} avatar={me.avatar} big />
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}>{t("av.choose")}</button>
        {me.avatar && <button type="button" onClick={() => choose("")}>{t("av.remove")}</button>}
      </div>
      <p class="error" hidden={!error}>{error}</p>
      {open && <Gallery me={me} onPick={choose} onClose={() => setOpen(false)} />}
    </section>
  );
}
