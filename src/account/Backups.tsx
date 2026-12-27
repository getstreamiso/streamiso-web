// The database's backups (GET /api/backups): the daily task's copies, to download, delete or restore, a copy
// made now, and a restore from a file kept elsewhere. A restore starts the server again; the page waits for it
// and reloads.
import { useEffect, useRef, useState } from "preact/hooks";
import { api, errorText } from "../shared/api";
import { currentLang, t } from "../shared/i18n";
import { size } from "./Dashboard";

export interface Backup { name: string; size: number; at: number }

/** How long the page waits for the server to come back after a restore. */
const BACK_WITHIN = 90000;

function when(unix: number): string {
  return new Date(unix * 1000).toLocaleString(currentLang(), { dateStyle: "medium", timeStyle: "short" });
}

/**
 * Whether the server answering status (and, for 200, the start time of /api/dashboard) is the one started again
 * after the restore asked at `asked` (ms): a 401 means the session is not in the restored database.
 */
export function startedAgain(status: number, started: number | undefined, asked: number): boolean {
  if (status === 401) return true;
  return status === 200 && started !== undefined && started * 1000 >= asked - 1000;
}

/** Waits for the server to start again, then reloads the page (to the login when the session is gone). */
function waitAndReload(asked: number, onTimeout: () => void) {
  const tick = async () => {
    if (Date.now() - asked > BACK_WITHIN) return onTimeout();
    try {
      const r = await fetch("/api/dashboard", { cache: "no-store" });
      const body = r.status === 200 ? await r.json() : null;
      if (startedAgain(r.status, body?.started, asked)) {
        window.location.reload();
        return;
      }
    } catch {
      /* not answering yet */
    }
    setTimeout(tick, 1000);
  };
  setTimeout(tick, 1000);
}

export function Backups() {
  const [list, setList] = useState<Backup[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const load = () => api<{ backups: Backup[]; restoring: boolean }>("/api/backups").then(
    (res) => { setList(res.backups); if (res.restoring) setRestarting(true); },
    (err) => setError(errorText(err, t("bk.loadFailed"))));
  useEffect(() => { load(); }, []);

  async function backUpNow() {
    setBusy(true);
    setError("");
    try {
      await api("/api/tasks/backup/run", { method: "POST" });
      // the task runs in the background: a copy takes a moment
      for (let i = 0; i < 10; i++) {
        await new Promise((ok) => setTimeout(ok, 700));
        const res = await api<{ backups: Backup[] }>("/api/backups");
        if (!list || res.backups.length !== list.length || res.backups[0]?.name !== list[0]?.name) {
          setList(res.backups);
          break;
        }
      }
    } catch (err) {
      setError(errorText(err, t("ed.saveFailed")));
    } finally {
      setBusy(false);
    }
  }

  async function remove(b: Backup) {
    if (!window.confirm(t("bk.confirmDelete", { when: when(b.at) }))) return;
    try {
      const res = await api<{ backups: Backup[] }>("/api/backups/" + encodeURIComponent(b.name), { method: "DELETE" });
      setList(res.backups);
    } catch (err) {
      setError(errorText(err, t("ed.saveFailed")));
    }
  }

  async function restore(path: string, body: BodyInit | undefined, what: string) {
    if (!window.confirm(t("bk.confirmRestore", { what }))) return;
    setBusy(true);
    setError("");
    const asked = Date.now();
    try {
      await api(path, body ? { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body } : { method: "POST" });
      setRestarting(true);
      waitAndReload(asked, () => { setRestarting(false); setBusy(false); setError(t("bk.notBack")); });
    } catch (err) {
      setError(errorText(err, t("bk.restoreFailed")));
      setBusy(false);
    }
  }

  function restoreFile(e: Event) {
    const input = e.target as HTMLInputElement;
    const f = input.files && input.files[0];
    input.value = "";
    if (f) restore("/api/backups/restore", f, f.name);
  }

  if (restarting) {
    return (
      <section class="panel" id="backups" aria-live="polite">
        <h3>{t("bk.title")}</h3>
        <p class="bk-restarting">{t("bk.restarting")}</p>
      </section>
    );
  }

  return (
    <section class="panel" id="backups">
      <h3>{t("bk.title")}</h3>
      <p class="muted small">{t("bk.text")}</p>
      <div class="bk-actions">
        <button type="button" class="primary" disabled={busy} onClick={backUpNow}>{t("bk.now")}</button>
        <button type="button" disabled={busy} onClick={() => file.current?.click()}>{t("bk.fromFile")}</button>
        <input ref={file} type="file" accept=".db,application/vnd.sqlite3,application/x-sqlite3" hidden onChange={restoreFile} />
      </div>
      {list === null && !error && <p class="muted">{t("loading")}</p>}
      {list && list.length === 0 && <p class="muted">{t("bk.none")}</p>}
      {list && list.length > 0 && (
        <ul class="acc-users bk-list">
          {list.map((b) => (
            <li key={b.name}>
              <span class="dev-text">
                <span>{when(b.at)}</span>
                <span class="muted small">{size(b.size)} · {b.name}</span>
              </span>
              <div class="spacer" />
              <a class="button" href={"/api/backups/" + encodeURIComponent(b.name)} download={b.name}>{t("bk.download")}</a>
              <button type="button" disabled={busy}
                onClick={() => restore("/api/backups/" + encodeURIComponent(b.name) + "/restore", undefined, when(b.at))}>{t("bk.restore")}</button>
              <button type="button" class="danger" disabled={busy} onClick={() => remove(b)}>{t("bk.delete")}</button>
            </li>
          ))}
        </ul>
      )}
      <p class="error" hidden={!error}>{error}</p>
    </section>
  );
}
