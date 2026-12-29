// The activity log (GET /api/activity): who logged in, played, edited or changed what, newest first, with a
// filter by user and by kind, older lines on demand, and how many days the log keeps (the settings' activity_days).
import { useEffect, useState } from "preact/hooks";
import { api, errorText, json } from "../shared/api";
import { currentLang, has, t, type Key } from "../shared/i18n";

export interface ActivityLine {
  id: number;
  at: number;
  user_id: number;
  user: string;
  kind: string;
  disc: string;
  title: string;
  detail: string;
  device: string;
  addr: string;
}

interface Answer {
  lines: ActivityLine[];
  more: boolean;
  kinds: string[];
}

const PAGE = 100;

/** What a line says ("Ana played Heat", "Wrong password for bia"), without the time. */
export function lineText(a: ActivityLine): string {
  const vars = { user: a.user || "?", title: a.title || a.disc, detail: a.detail };
  if (a.kind === "play" && !a.disc) return t("act.text.playlist", vars);
  if (a.kind === "cover") return t(("act.text.cover." + (a.detail || "upload")) as Key, vars);
  if (a.kind === "login") return t(a.detail === "app" ? "act.text.loginApp" : "act.text.login", vars);
  if (a.kind === "backup_restored" && !a.detail) return t("act.text.backup_uploaded", vars);
  if (a.kind === "task_run") return t("act.text.task_run", { ...vars, detail: taskName(a.detail) });
  const key = "act.text." + a.kind;
  return has(key) ? t(key, vars) : a.user + " · " + a.kind; // a kind newer than this page
}

function taskName(id: string): string {
  const key = "task.name." + id;
  return has(key) ? t(key) : id;
}

function kindName(k: string): string {
  const key = "act.kind." + k;
  return has(key) ? t(key) : k;
}

function when(unix: number): string {
  return new Date(unix * 1000).toLocaleString(currentLang(), { dateStyle: "short", timeStyle: "short" });
}

/** How many days the log keeps, saved on its own. */
function Keep() {
  const [days, setDays] = useState<number | null>(null);
  const [saved, setSaved] = useState(0);
  const [note, setNote] = useState("");
  useEffect(() => {
    api<{ settings: { activity_days: number } }>("/api/settings").then((s) => { setDays(s.settings.activity_days); setSaved(s.settings.activity_days); }, () => {});
  }, []);
  if (days === null) return null;
  async function save() {
    setNote("");
    try {
      const s = await api<{ settings: { activity_days: number } }>("/api/settings", json("PUT", { activity_days: days }));
      setSaved(s.settings.activity_days);
    } catch (err) {
      setNote(errorText(err, t("ed.saveFailed")));
    }
  }
  return (
    <div class="act-keep">
      <label>{t("act.keep")}
        <input type="number" min={1} max={3650} value={days} onInput={(e) => setDays(Number((e.target as HTMLInputElement).value))} />
        {t("act.days")}
      </label>
      {days !== saved && <button type="button" class="primary" onClick={save}>{t("save")}</button>}
      {note && <p class="error small">{note}</p>}
    </div>
  );
}

export function Activity() {
  const [lines, setLines] = useState<ActivityLine[] | null>(null);
  const [more, setMore] = useState(false);
  const [kinds, setKinds] = useState<string[]>([]);
  const [users, setUsers] = useState<{ id: number; name: string }[]>([]);
  const [user, setUser] = useState("");
  const [kind, setKind] = useState("");
  const [note, setNote] = useState("");

  const query = (before: number) => {
    const q = new URLSearchParams({ limit: String(PAGE) });
    if (before) q.set("before", String(before));
    if (user) q.set("user", user);
    if (kind) q.set("kind", kind);
    return "/api/activity?" + q.toString();
  };

  useEffect(() => {
    api<{ users: { id: number; name: string }[] }>("/api/users").then((r) => setUsers(r.users), () => {});
  }, []);
  useEffect(() => {
    let live = true; // the answer of a filter changed since is dropped
    setLines(null);
    api<Answer>(query(0)).then((r) => { if (live) { setLines(r.lines); setMore(r.more); setKinds(r.kinds); setNote(""); } },
      (err) => { if (live) setNote(errorText(err, t("set.loadFailed"))); });
    return () => { live = false; };
  }, [user, kind]);

  async function older() {
    if (!lines || !lines.length) return;
    try {
      const r = await api<Answer>(query(lines[lines.length - 1].id));
      setLines(lines.concat(r.lines));
      setMore(r.more);
    } catch (err) {
      setNote(errorText(err, t("set.loadFailed")));
    }
  }

  return (
    <section class="panel" id="activity">
      <h3>{t("act.title")}</h3>
      <p class="muted small">{t("act.intro")}</p>
      <Keep />
      <div class="act-filters">
        <select aria-label={t("act.user")} value={user} onChange={(e) => setUser((e.target as HTMLSelectElement).value)}>
          <option value="">{t("act.everyone")}</option>
          {users.map((u) => <option key={u.id} value={String(u.id)}>{u.name}</option>)}
        </select>
        <select aria-label={t("act.kind")} value={kind} onChange={(e) => setKind((e.target as HTMLSelectElement).value)}>
          <option value="">{t("act.everything")}</option>
          {kinds.map((k) => <option key={k} value={k}>{kindName(k)}</option>)}
        </select>
      </div>
      {!lines ? <p class={note ? "error" : "muted"}>{note || t("loading")}</p> : (
        <>
          {lines.length === 0 && <p class="muted">{t("act.none")}</p>}
          <ul class="act-list">
            {lines.map((a) => (
              <li key={a.id} class={"act-line" + (a.kind === "login_failed" ? " act-warn" : "")}>
                <span class="act-when muted small">{when(a.at)}</span>
                <span class="act-what">{lineText(a)}</span>
                {(a.device || a.addr) && <span class="act-where muted small">{[a.device, a.addr].filter(Boolean).join(" · ")}</span>}
              </li>
            ))}
          </ul>
          {more && <button type="button" onClick={older}>{t("act.older")}</button>}
          {note && <p class="error small">{note}</p>}
        </>
      )}
    </section>
  );
}
