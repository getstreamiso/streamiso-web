// The statistics (GET /api/stats): what was watched, when and by whom, over the last 7, 30 or 90 days, from the
// activity log's plays and finished DVDs. One series per chart, in the accent colour; hovering a column tells
// its numbers, and the days can be read as a table.
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { api, errorText } from "../shared/api";
import { currentLang, t, tn } from "../shared/i18n";

export interface StatsDay { day: string; plays: number; finished: number }
export interface StatsUser { user_id: number; user: string; plays: number; finished: number }
export interface StatsDisc { disc: string; title: string; plays: number; finished: number; viewers: number }
export interface Stats {
  days: number;
  kept: number;
  plays: number;
  finished: number;
  viewers: number;
  titles: number;
  by_day: StatsDay[];
  by_hour: number[];
  users: StatsUser[];
  discs: StatsDisc[];
}

/** Clean ticks from 0 up to at least max: 0, step, 2·step… with a 1, 2 or 5 step, three or four of them. */
export function ticks(max: number): number[] {
  if (max <= 0) return [0, 1];
  const raw = max / 3;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = Math.max(1, [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw) || 10 * pow);
  const out = [0];
  while (out[out.length - 1] < max) out.push(out[out.length - 1] + step);
  return out;
}

/** A day (YYYY-MM-DD) as the page's language writes it short ("20/12", "Dec 20"). */
export function dayLabel(day: string, long = false): string {
  const [y, m, d] = day.split("-").map(Number);
  const opts: Intl.DateTimeFormatOptions = long ? { weekday: "short", day: "numeric", month: "short" } : { day: "numeric", month: "short" };
  return new Date(y, m - 1, d).toLocaleDateString(currentLang(), opts);
}

const H = 168, TOP = 8, BOTTOM = 22, LEFT = 32;

/** Columns over a baseline, one series: 4px rounded tops, at most 24px wide, a hairline grid, a tooltip by column. */
function Columns({ values, label, step, tip, ariaLabel }: {
  values: number[];
  label(i: number): string; // the axis label under a column
  step: number; // labels every step columns at least (more apart when the chart is narrow: about 72px each)
  tip(i: number): string;
  ariaLabel: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  const [hover, setHover] = useState(-1);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setW(el.clientWidth || 600);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const ts = ticks(Math.max(...values, 0));
  const top = ts[ts.length - 1];
  const plotW = Math.max(w - LEFT, 50), plotH = H - TOP - BOTTOM;
  const band = plotW / values.length;
  const bar = Math.max(2, Math.min(24, band - 2));
  const fit = Math.max(1, Math.floor(plotW / 72));
  const every = Math.ceil(Math.max(step, values.length / fit) / step) * step;
  const y = (v: number) => TOP + plotH - (v / top) * plotH;
  const col = (v: number, i: number) => {
    const x = LEFT + i * band + (band - bar) / 2, h = (v / top) * plotH, base = TOP + plotH;
    if (h <= 0) return "";
    const r = Math.min(4, bar / 2, h);
    return `M${x},${base}V${base - h + r}Q${x},${base - h} ${x + r},${base - h}H${x + bar - r}Q${x + bar},${base - h} ${x + bar},${base - h + r}V${base}Z`;
  };
  return (
    <div class="chart" ref={box}>
      <svg width="100%" height={H} viewBox={"0 0 " + w + " " + H} role="img" aria-label={ariaLabel} onMouseLeave={() => setHover(-1)}>
        {ts.map((v) => (
          <g key={v}>
            <line x1={LEFT} x2={w} y1={y(v)} y2={y(v)} class="chart-grid" />
            <text x={LEFT - 6} y={y(v) + 4} class="chart-tick" text-anchor="end">{v}</text>
          </g>
        ))}
        {values.map((v, i) => <path key={i} d={col(v, i)} class={"chart-bar" + (hover === i ? " on" : "")} />)}
        {values.map((_, i) => i % every === 0 && (
          <text key={"l" + i} x={LEFT + i * band + band / 2} y={H - 6} class="chart-tick" text-anchor="middle">{label(i)}</text>
        ))}
        {/* the hit targets: the whole band of each column, taller than its bar */}
        {values.map((_, i) => (
          <rect key={"h" + i} x={LEFT + i * band} y={TOP} width={band} height={plotH} fill="transparent"
            onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={-1} />
        ))}
      </svg>
      {hover >= 0 && (
        <div class="chart-tip" style={{ left: Math.min(Math.max(LEFT + hover * band + band / 2, 70), w - 70) + "px" }}>{tip(hover)}</div>
      )}
    </div>
  );
}

/** Rows ranked by a number, each with a bar of its length and the number at its tip. */
function Ranking({ rows }: { rows: { key: string; name: string; value: number; note: string; href?: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul class="rank">
      {rows.map((r) => (
        <li key={r.key} title={r.note}>
          <span class="rank-name">{r.href ? <a href={r.href}>{r.name}</a> : r.name}</span>
          <span class="rank-bar"><span style={{ width: (r.value / max) * 100 + "%" }} /></span>
          <span class="rank-value">{r.value}</span>
        </li>
      ))}
    </ul>
  );
}

function Tile({ label, value }: { label: string; value: number }) {
  return <div class="stat-tile"><span class="stat-label">{label}</span><span class="stat-value">{value.toLocaleString(currentLang())}</span></div>;
}

export function StatsSection() {
  const [days, setDays] = useState(30);
  const [periods, setPeriods] = useState<number[]>([7, 30, 90]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [table, setTable] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => {
    let live = true;
    setNote("");
    api<{ stats: Stats; periods: number[] }>("/api/stats?days=" + days + "&tz=" + new Date().getTimezoneOffset())
      .then((r) => { if (live) { setStats(r.stats); setPeriods(r.periods); } }, (err) => { if (live) setNote(errorText(err, t("set.loadFailed"))); });
    return () => { live = false; };
  }, [days]);

  const s = stats;
  return (
    <section class="panel" id="stats">
      <h3>{t("stats.title")}</h3>
      <p class="muted small">{t("stats.intro")}</p>
      <div class="stats-periods" role="group" aria-label={t("stats.period")}>
        {periods.map((p) => (
          <button key={p} type="button" aria-pressed={p === days} onClick={() => setDays(p)}>
            {tn("stats.days", p)}
          </button>
        ))}
      </div>
      {!s ? <p class={note ? "error" : "muted"}>{note || t("loading")}</p> : (
        <>
          {s.kept < s.days && <p class="muted small">{tn("stats.kept", s.kept)}</p>}
          <div class="stat-tiles">
            <Tile label={t("stats.plays")} value={s.plays} />
            <Tile label={t("stats.finished")} value={s.finished} />
            <Tile label={t("stats.viewers")} value={s.viewers} />
            <Tile label={t("stats.titles")} value={s.titles} />
          </div>
          {s.plays + s.finished === 0 ? <p class="muted">{t("stats.none")}</p> : (
            <>
              <h4>{t("stats.byDay")}</h4>
              <Columns values={s.by_day.map((d) => d.plays)} ariaLabel={t("stats.byDay")}
                step={1} label={(i) => dayLabel(s.by_day[i].day)}
                tip={(i) => dayLabel(s.by_day[i].day, true) + " · " + tn("stats.nPlays", s.by_day[i].plays) +
                  (s.by_day[i].finished ? " · " + tn("stats.nFinished", s.by_day[i].finished) : "")} />
              <button type="button" class="link small" aria-expanded={table} onClick={() => setTable(!table)}>
                {t(table ? "stats.hideTable" : "stats.showTable")}
              </button>
              {table && (
                <table class="stats-table">
                  <thead><tr><th>{t("stats.day")}</th><th>{t("stats.plays")}</th><th>{t("stats.finished")}</th></tr></thead>
                  <tbody>
                    {s.by_day.slice().reverse().map((d) => (
                      <tr key={d.day}><td>{dayLabel(d.day, true)}</td><td>{d.plays}</td><td>{d.finished}</td></tr>
                    ))}
                  </tbody>
                </table>
              )}
              <h4>{t("stats.byHour")}</h4>
              <Columns values={s.by_hour} ariaLabel={t("stats.byHour")} step={6} label={(h) => h + "h"}
                tip={(h) => h + "h–" + (h + 1) + "h · " + tn("stats.nPlays", s.by_hour[h])} />
              <div class="stats-cols">
                <div>
                  <h4>{t("stats.topDiscs")}</h4>
                  <Ranking rows={s.discs.filter((d) => d.plays > 0).map((d) => ({
                    key: d.disc, name: d.title || d.disc, value: d.plays, href: "/disc/" + d.disc,
                    note: tn("stats.nViewers", d.viewers) + (d.finished ? " · " + tn("stats.nFinished", d.finished) : ""),
                  }))} />
                </div>
                <div>
                  <h4>{t("stats.byUser")}</h4>
                  <Ranking rows={s.users.filter((u) => u.plays > 0).map((u) => ({
                    key: String(u.user_id), name: u.user, value: u.plays,
                    note: u.finished ? tn("stats.nFinished", u.finished) : "",
                  }))} />
                </div>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
