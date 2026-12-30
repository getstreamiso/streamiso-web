// A bar at the foot of the library while a disc the user opened plays on another device (a TV): a tap opens the
// phone remote for it, and the button beside stops it. Closing it hides it until another disc plays (for this browser tab).
import { useState } from "preact/hooks";
import { t } from "../shared/i18n";
import type { Me } from "../shared/session";
import type { Disc } from "../shared/types";
import { StopButton } from "../shared/StopButton";
import { remoteLink } from "../player/phoneRemote";
import type { SessionView } from "./WatchingNow";

const CLOSED = "streamisoRemoteBarClosed";

/** What a closed bar was showing: the session and its disc, so another disc shows the bar again. */
export function barKey(s: SessionView): string {
  return s.id + ":" + (s.disc ? s.disc.id : "");
}

/** The session the bar is for: one playing a disc the user opened, unless its bar was closed. */
export function mySession(sessions: SessionView[], me: number, closed: string): SessionView | null {
  return sessions.find((s) => s.disc && s.opened_by && s.opened_by.user.id === me && barKey(s) !== closed) || null;
}

function readClosed(): string {
  try {
    return sessionStorage.getItem(CLOSED) || "";
  } catch {
    return "";
  }
}

export function RemoteBar({ sessions, me, discs, onStopped }: { sessions: SessionView[]; me: Me; discs: Disc[]; onStopped(): void }) {
  const [closed, setClosed] = useState(readClosed);
  const s = mySession(sessions, me.id, closed);
  if (!s || !s.disc) return null;
  const d = discs.find((x) => x.id === s.disc!.id);
  const close = () => {
    const key = barKey(s);
    try {
      sessionStorage.setItem(CLOSED, key);
    } catch {
      /* closed until the page reloads */
    }
    setClosed(key);
  };
  return (
    <>
    <div class="rb-space" aria-hidden="true" />
    <div id="remote-bar" role="region" aria-label={t("rb.label")}>
      <a class="rb-open" href={remoteLink(s.id)}>
        {d && <img class="rb-cover" src={"/api/cover/" + d.id + "?v=" + d.cover_v} alt="" />}
        <span class="rb-text">
          <span class="rb-kicker">{t("rb.playing")}</span>
          <span class="rb-title">{s.disc.title}</span>
        </span>
        <span class="rb-action">
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M15 1H9a3 3 0 0 0-3 3v16a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3V4a3 3 0 0 0-3-3zm-3 2.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM10 13h1.5v1.5H10zm2.5 0H14v1.5h-1.5zM10 16h1.5v1.5H10zm2.5 0H14v1.5h-1.5zM10 19h4v1.5h-4z" /></svg>
          {t("rm.title")}
        </span>
      </a>
      <StopButton compact session={s.id} title={s.disc.title} onDone={onStopped} />
      <button type="button" class="rb-close" aria-label={t("rb.close")} title={t("rb.close")} onClick={close}>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M19 6.4 17.6 5 12 10.6 6.4 5 5 6.4l5.6 5.6L5 17.6 6.4 19l5.6-5.6 5.6 5.6 1.4-1.4-5.6-5.6z" /></svg>
      </button>
    </div>
    </>
  );
}
