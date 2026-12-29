// The logs (GET /api/logs): the catalog's and the player's last lines, newest first, with only the warnings and
// errors if asked, a search, a refresh every few seconds and a download as text.
import { useEffect, useState } from "preact/hooks";
import { api, errorText } from "../shared/api";
import { currentLang, t } from "../shared/i18n";
import { whenShown } from "../shared/shown";

export interface LogLine { at: number; level: "info" | "warning" | "error"; text: string }
type Source = "catalog" | "player";

const REFRESH = 5000;

/** A line's time: the hour, and the day too when it is not today. */
export function lineTime(unix: number, now = new Date()): string {
  const d = new Date(unix * 1000);
  const time = d.toLocaleTimeString(currentLang(), { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  return d.toDateString() === now.toDateString() ? time : d.toLocaleDateString(currentLang(), { day: "2-digit", month: "2-digit" }) + " " + time;
}

/** The lines that hold the search's words (any case). */
export function search(lines: LogLine[], words: string): LogLine[] {
  const parts = words.toLowerCase().split(/\s+/).filter(Boolean);
  if (!parts.length) return lines;
  return lines.filter((l) => { const text = l.text.toLowerCase(); return parts.every((p) => text.includes(p)); });
}

/** The lines as a text file, oldest first, with the date and the level. */
export function logText(lines: LogLine[]): string {
  return lines.slice().reverse().map((l) => new Date(l.at * 1000).toISOString() + " " + l.level.toUpperCase().padEnd(7) + " " + l.text).join("\n") + "\n";
}

export function Logs() {
  const [source, setSource] = useState<Source>("catalog");
  const [problems, setProblems] = useState(false);
  const [follow, setFollow] = useState(true);
  const [words, setWords] = useState("");
  const [lines, setLines] = useState<LogLine[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    setLines(null);
    let timer = 0;
    // The next request only leaves after the answer to the last one, and while the page shows.
    const load = () => api<{ lines: LogLine[] }>("/api/logs?source=" + source + (problems ? "&min=warning" : "")).then(
      (res) => { if (live) { setLines(res.lines); setError(""); } },
      (err) => { if (live) { setError(errorText(err, t("logs.loadFailed"))); setLines([]); } },
    ).then(() => { if (live && follow) timer = window.setTimeout(next, REFRESH); });
    const next = () => whenShown().then(() => { if (live) load(); });
    load();
    return () => { live = false; clearTimeout(timer); };
  }, [source, problems, follow]);

  function download() {
    if (!lines) return;
    const url = URL.createObjectURL(new Blob([logText(lines)], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "streamiso-" + source + "-" + new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-") + ".log";
    a.click();
    URL.revokeObjectURL(url);
  }

  const shown = lines ? search(lines, words) : [];
  return (
    <section class="panel" id="logs">
      <h3>{t("logs.title")}</h3>
      <p class="muted small">{t("logs.text")}</p>
      <div class="stats-periods" role="group" aria-label={t("logs.source")}>
        {(["catalog", "player"] as const).map((s) => (
          <button key={s} type="button" aria-pressed={s === source} onClick={() => setSource(s)}>{t(s === "catalog" ? "logs.catalog" : "logs.player")}</button>
        ))}
      </div>
      <div class="logs-bar">
        <input type="search" placeholder={t("logs.search")} aria-label={t("logs.search")} value={words}
          onInput={(e) => setWords((e.target as HTMLInputElement).value)} />
        <label class="check"><input type="checkbox" checked={problems} onChange={(e) => setProblems((e.target as HTMLInputElement).checked)} /> {t("logs.problems")}</label>
        <label class="check"><input type="checkbox" checked={follow} onChange={(e) => setFollow((e.target as HTMLInputElement).checked)} /> {t("logs.follow")}</label>
        <button type="button" onClick={download} disabled={!lines || !lines.length}>{t("logs.download")}</button>
      </div>
      <p class="error" hidden={!error}>{error}</p>
      {lines === null && !error && <p class="muted">{t("loading")}</p>}
      {lines && !error && shown.length === 0 && <p class="muted">{t("logs.none")}</p>}
      {shown.length > 0 && (
        <ol class="logs-lines">
          {shown.map((l, i) => (
            <li key={i} class={"logs-" + l.level}>
              <time class="muted">{lineTime(l.at)}</time>
              <span>{l.text}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
