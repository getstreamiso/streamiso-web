// The button that stops what a session plays, for everyone: the same icon, colour, words, question and error wherever
// it is (Watching now in the library and in the dashboard, the phone remote).
import { useState } from "preact/hooks";
import { api, errorText, json, sessionPath } from "./api";
import { t } from "./i18n";
import type { Me } from "./session";
import "./stop.css";

/** Whether the user surely may stop a session's disc: they opened it, administer the server, or nobody is known to
 *  have opened it (the server restarted). Others the opener lets control it stop it from the remote. */
export function mayStop(s: { opened_by: { user: { id: number } } | null }, me: Pick<Me, "id" | "admin">): boolean {
  return me.admin || !s.opened_by || s.opened_by.user.id === me.id;
}

/** compact: the icon alone, in a list. onDone runs after the answer, whether it stopped or not. */
export function StopButton({ session, title, compact, disabled, onDone, onError = (text) => alert(text) }: {
  session: string; title: string; compact?: boolean; disabled?: boolean; onDone(): void; onError?(text: string): void;
}) {
  const [busy, setBusy] = useState(false);
  const stop = () => {
    if (!confirm(title ? t("stop.confirm", { title }) : t("stop.label") + "?")) return;
    setBusy(true);
    api(sessionPath(session) + "/stop", json("POST", {})).catch((e) => onError(errorText(e, t("stop.failed")))).then(() => {
      setBusy(false);
      onDone();
    });
  };
  return (
    <button type="button" class={"stop-btn" + (compact ? " compact" : "")} disabled={disabled || busy} onClick={stop}
      title={compact ? t("stop.label") : undefined} aria-label={compact ? t("stop.of", { title }) : undefined}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6h12v12H6z" /></svg>
      {!compact && t("stop.label")}
    </button>
  );
}
