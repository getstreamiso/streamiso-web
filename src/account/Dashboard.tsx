// The dashboard: the server at a glance (GET /api/dashboard, /api/sessions, /api/tasks, /api/activity and
// /api/stats): its version and how long it runs, the discs, the disks' room, who watches now, the tasks running or
// failed, the recent problems of the log, the last activity and the last week's plays. It refreshes by itself.
import { useEffect, useState } from "preact/hooks";
import { api } from "../shared/api";
import { currentLang, has, t, tn } from "../shared/i18n";
import { lineText, type ActivityLine } from "./Activity";
import type { Stats } from "./Stats";
import { detailsText, type Task } from "./Tasks";
import { whenShown } from "../shared/shown";
import { StopButton } from "../shared/StopButton";

interface Space { free: number; total: number }
export interface DashboardInfo {
  version: string;
  started: number;
  uptime: number;
  discs: { dvd: number; bluray: number; cd: number };
  libraries: number;
  missing_folders: string[];
  db_bytes: number;
  backups: { count: number; latest: number | null; file: string };
  disk: { data: Space | null; media: Space | null };
  problems: { at: number; level: "warning" | "error"; text: string }[];
  problems_total: number;
}
interface Session {
  id: string;
  disc: { id: string; title: string; kind: string } | null;
  viewers: { user: { id: number; name: string } }[];
}

const REFRESH = 10000;

const taskName = (id: string) => (has("task.name." + id) ? t(("task.name." + id) as "task.title") : id);

/** A size in the unit that fits it. */
export function size(n: number): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  return (i >= 3 ? n.toLocaleString(currentLang(), { maximumFractionDigits: 1 }) : Math.round(n)) + " " + units[i];
}

/** How long, in the largest units that matter ("3 d 4 h", "2 h 5 min", "40 min"). */
export function duration(s: number): string {
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  if (d) return t("dash.dh", { d, h });
  if (h) return t("dash.hm", { h, m });
  return t("dash.m", { m });
}

function when(unix: number): string {
  return new Date(unix * 1000).toLocaleString(currentLang(), { dateStyle: "short", timeStyle: "short" });
}

function Disk({ label, space }: { label: string; space: Space | null }) {
  if (!space) return null;
  const used = 1 - space.free / space.total;
  const low = space.free / space.total < 0.1;
  return (
    <div class="dash-disk">
      <span class="stat-label">{label}</span>
      <span class="dash-meter" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(used * 100)}>
        <span class={low ? "low" : ""} style={{ width: used * 100 + "%" }} />
      </span>
      <span class="small">{t("dash.free", { free: size(space.free), total: size(space.total) })}{low && <strong class="dash-warn"> · {t("dash.lowSpace")}</strong>}</span>
    </div>
  );
}

function Card({ title, href, children }: { title: string; href?: string; children: preact.ComponentChildren }) {
  return (
    <div class="dash-card">
      <h4>{title}{href && <a class="dash-more small" href={href}>{t("dash.more")}</a>}</h4>
      {children}
    </div>
  );
}

export function Dashboard() {
  const [info, setInfo] = useState<DashboardInfo | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [activity, setActivity] = useState<ActivityLine[]>([]);
  const [week, setWeek] = useState<Stats | null>(null);
  const [failed, setFailed] = useState(false);

  const [asked, setAsked] = useState(0);
  const reload = () => setAsked((n) => n + 1);

  useEffect(() => {
    let gone = false, timer = 0;
    const load = async () => {
      await whenShown();
      if (gone) return;
      const [i, s, k, a, w] = await Promise.allSettled([
        api<DashboardInfo>("/api/dashboard"),
        api<{ sessions: Session[] }>("/api/sessions?all=1"), // everyone's, not only the ones the library shows
        api<{ tasks: Task[] }>("/api/tasks"),
        api<{ lines: ActivityLine[] }>("/api/activity?limit=8"),
        api<{ stats: Stats }>("/api/stats?days=7&tz=" + new Date().getTimezoneOffset()),
      ]);
      if (gone) return;
      if (i.status === "fulfilled") { setInfo(i.value); setFailed(false); } else setFailed(true);
      if (s.status === "fulfilled") setSessions(s.value.sessions.filter((x) => x.disc));
      if (k.status === "fulfilled") setTasks(k.value.tasks);
      if (a.status === "fulfilled") setActivity(a.value.lines);
      if (w.status === "fulfilled") setWeek(w.value.stats);
      timer = window.setTimeout(load, REFRESH);
    };
    load();
    return () => { gone = true; clearTimeout(timer); };
  }, [asked]);

  if (!info) return <section class="panel"><h3>{t("dash.title")}</h3><p class={failed ? "error" : "muted"}>{failed ? t("set.loadFailed") : t("loading")}</p></section>;

  const update = tasks.find((x) => x.id === "updates")?.last?.details;
  const running = tasks.filter((x) => x.running);
  const broken = tasks.filter((x) => !x.running && x.last?.result === "failed");
  const scan = tasks.find((x) => x.id === "scan");
  const d = info.discs;
  return (
    <section class="panel" id="dashboard">
      <h3>{t("dash.title")}</h3>
      {failed && <p class="error small">{t("set.loadFailed")}</p>}
      <div class="stat-tiles">
        <div class="stat-tile">
          <span class="stat-label">{t("dash.version")}</span>
          <span class="stat-value">{info.version}</span>
          {update?.newer && typeof update.url === "string" && <a class="small" href={update.url} target="_blank" rel="noopener">{t("dash.update", { v: String(update.latest) })}</a>}
        </div>
        <div class="stat-tile">
          <span class="stat-label">{t("dash.uptime")}</span>
          <span class="stat-value">{duration(info.uptime)}</span>
          <span class="small muted">{t("dash.since", { when: when(info.started) })}</span>
        </div>
        <div class="stat-tile">
          <span class="stat-label">{t("dash.discs")}</span>
          <span class="stat-value">{(d.dvd + d.bluray + d.cd).toLocaleString(currentLang())}</span>
          <span class="small muted">{t("dash.discKinds", { dvd: d.dvd, bluray: d.bluray, cd: d.cd })}</span>
        </div>
        <div class="stat-tile">
          <span class="stat-label">{t("dash.week")}</span>
          <span class="stat-value">{week ? week.plays.toLocaleString(currentLang()) : "–"}</span>
          {week && <a class="small" href="#stats">{tn("stats.nFinished", week.finished)}</a>}
        </div>
      </div>

      {info.missing_folders.length > 0 && (
        <p class="dash-alert">{t("dash.missing")} <code>{info.missing_folders.join(", ")}</code></p>
      )}

      <div class="dash-grid">
        <Card title={t("dash.watching")}>
          {sessions.length === 0 ? <p class="muted small">{t("dash.nobody")}</p> : (
            <ul class="dash-list">
              {sessions.map((s) => (
                <li key={s.id} class="dash-playing"><span><strong>{s.disc!.title}</strong>
                  <span class="muted small"> · {s.viewers.map((v) => v.user.name).join(", ") || t("dash.noViewers")}</span></span>
                  <StopButton compact session={s.id} title={s.disc!.title} onDone={reload} /></li>
              ))}
            </ul>
          )}
        </Card>

        <Card title={t("task.title")} href="#tasks">
          <ul class="dash-list">
            {running.map((x) => <li key={x.id}>{taskName(x.id)} <span class="muted small">· {t("task.running", { n: x.progress || 0 })}</span></li>)}
            {broken.map((x) => <li key={x.id} class="dash-warn">{taskName(x.id)} <span class="small">· {detailsText(x.id, x.last!)}</span></li>)}
            {scan?.last && <li class="muted small">{t("dash.lastScan", { when: when(scan.last.end) })} · {detailsText("scan", scan.last)}</li>}
            {!running.length && !broken.length && <li class="muted small">{t("dash.tasksFine")}</li>}
          </ul>
        </Card>

        <Card title={t("dash.storage")}>
          <Disk label={t("dash.diskData")} space={info.disk.data} />
          <Disk label={t("dash.diskMedia")} space={info.disk.media} />
          <p class="small muted">
            {t("dash.db", { size: size(info.db_bytes) })} · {info.backups.latest
              ? tn("dash.backups", info.backups.count, { when: when(info.backups.latest) })
              : t("dash.noBackup")}
          </p>
        </Card>

        <Card title={t("dash.problems")} href="#logs">
          {info.problems.length === 0 ? <p class="muted small">{t("dash.noProblems")}</p> : (
            <ul class="dash-list dash-problems">
              {info.problems.map((p, i) => (
                <li key={i} class={p.level === "error" ? "dash-err" : ""}>
                  <span class="muted small">{when(p.at)}</span> <span class="small">{p.text}</span>
                </li>
              ))}
            </ul>
          )}
          {info.problems_total > info.problems.length && <p class="muted small">{tn("dash.moreProblems", info.problems_total - info.problems.length)}</p>}
        </Card>

        <Card title={t("act.title")} href="#activity">
          {activity.length === 0 ? <p class="muted small">{t("act.none")}</p> : (
            <ul class="dash-list">
              {activity.map((a) => <li key={a.id} class={a.kind === "login_failed" ? "dash-warn" : ""}><span class="muted small">{when(a.at)}</span> <span class="small">{lineText(a)}</span></li>)}
            </ul>
          )}
        </Card>
      </div>
    </section>
  );
}
