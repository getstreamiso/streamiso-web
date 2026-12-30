// Who is watching now: the discs open in the player's sessions, with who watches them (or who opened them), above
// the library's tab. The server lists the sessions this user opened, and the others' while watching together is on in
// them. Only discs this user's libraries hold show; a click joins the session when watching together is
// on in it, else opens the disc's page. The buttons beside each open the session's phone remote and, for who may, stop
// the disc.
import { useEffect, useState } from "preact/hooks";
import { api } from "../shared/api";
import { returnHere } from "../shared/returnTo";
import { t } from "../shared/i18n";
import { remoteLink } from "../player/phoneRemote";
import type { Me } from "../shared/session";
import { mayStop, StopButton } from "../shared/StopButton";
import type { Disc } from "../shared/types";

interface Person { user: { id: number; name: string } }

/** GET /api/sessions: one session. */
export interface SessionView {
  id: string;
  disc: { id: string; title: string } | null;
  opened_by: Person | null;
  viewers: Person[];
  together: boolean;
}

/** The names shown under a session's disc: who watches it, else who opened it. */
export function watcherNames(s: SessionView): string[] {
  const names: string[] = [];
  for (const v of s.viewers) if (names.indexOf(v.user.name) === -1) names.push(v.user.name);
  if (!names.length && s.opened_by) names.push(s.opened_by.user.name);
  return names;
}

/** Joins a session: its player page, which leaves the disc playing for the others when it is left. */
function join(s: SessionView): void {
  returnHere();
  window.location.href = "/player?session=" + encodeURIComponent(s.id);
}

/** The player's sessions (GET /api/sessions), asked again every 10 seconds while the page shows, and by reload. */
export function useSessions(): { sessions: SessionView[]; reload(): void } {
  const [sessions, setSessions] = useState<SessionView[]>([]);
  const [asked, setAsked] = useState(0);
  useEffect(() => {
    let gone = false;
    const load = () => {
      if (document.hidden) return;
      api<{ sessions: SessionView[] }>("/api/sessions").then((r) => {
        if (!gone) setSessions(r.sessions);
      }, () => undefined);
    };
    load();
    const timer = setInterval(load, 10000);
    document.addEventListener("visibilitychange", load);
    return () => {
      gone = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [asked]);
  return { sessions, reload: () => setAsked((n) => n + 1) };
}

export function WatchingNow({ sessions, discs, me, onOpen, onStopped }: {
  sessions: SessionView[]; discs: Disc[]; me: Me; onOpen(d: Disc): void; onStopped(): void;
}) {
  const shown = sessions.flatMap((s) => {
    const d = s.disc ? discs.find((x) => x.id === s.disc!.id) : undefined;
    return d && s.disc ? [{ s, d, title: s.disc.title }] : [];
  });
  if (!shown.length) return null;
  return (
    <section class="now" aria-label={t("section.watchingNow")}>
      <h3>{t("section.watchingNow")}</h3>
      <div class="now-list" role="list">
        {shown.map(({ s, d, title }) => (
          <div key={s.id} role="listitem" class="now-entry">
            <button type="button" class="now-item" title={s.together ? t("now.join", { title }) : undefined} onClick={() => (s.together ? join(s) : onOpen(d))}>
              <img class="now-cover" src={"/api/cover/" + d.id + "?v=" + d.cover_v} alt="" loading="lazy" />
              <span class="now-text">
                <span class="now-title">{title}</span>
                <span class="muted small">{watcherNames(s).join(", ")}</span>
              </span>
            </button>
            <a class="now-remote" href={remoteLink(s.id)} title={t("now.remote", { title })} aria-label={t("now.remote", { title })}>
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M15 1H9a3 3 0 0 0-3 3v16a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3V4a3 3 0 0 0-3-3zm-3 2.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM10 13h1.5v1.5H10zm2.5 0H14v1.5h-1.5zM10 16h1.5v1.5H10zm2.5 0H14v1.5h-1.5zM10 19h4v1.5h-4z" /></svg>
            </a>
            {mayStop(s, me) && <StopButton compact session={s.id} title={title} onDone={onStopped} />}
          </div>
        ))}
      </div>
    </section>
  );
}
