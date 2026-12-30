// The phone remote as it looks (the logic is in phoneRemote.ts): what plays and where it is, play / pause, chapters and
// seeking, the arrows and OK of a disc's menu, the volume, the audio and subtitle tracks, a CD's tracks, and Stop.
import { useEffect, useState } from "preact/hooks";
import { fmtTime } from "../shared/format";
import type { Key } from "../shared/i18n";
import { t } from "../shared/i18n";
import { StopButton } from "../shared/StopButton";
import type { DVDMenuId, TrackChoice } from "../shared/types";
import type { NavDirection } from "./controller";
import type { RemoteController } from "./phoneRemote";
import { controllerNames } from "./together";

const PATH = {
  play: "M8 5v14l11-7z",
  pause: "M6 5h4v14H6zm8 0h4v14h-4z",
  prev: "M6 6h2v12H6zM9.5 12l8.5 6V6z",
  next: "M16 6h2v12h-2zM6 18l8.5-6L6 6z",
  back: "M20 11H7.8l5.6-5.6L12 4l-8 8 8 8 1.4-1.4L7.8 13H20z",
  up: "M7.4 15.4 12 10.8l4.6 4.6L18 14l-6-6-6 6z",
  down: "M7.4 8.6 12 13.2l4.6-4.6L18 10l-6 6-6-6z",
  left: "M15.4 16.6 10.8 12l4.6-4.6L14 6l-6 6 6 6z",
  right: "M8.6 16.6 13.2 12 8.6 7.4 10 6l6 6-6 6z",
  menu: "M3 6h18v2H3zm0 5h18v2H3zm0 5h18v2H3z",
  ret: "M10 9V5l-7 7 7 7v-4.1c5 0 8.5 1.6 11 5.1-1-5-4-10-11-11z",
  vol: "M3 9v6h4l5 5V4L7 9zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z",
  mute: "M16.5 12A4.5 4.5 0 0 0 14 8v2.2l2.4 2.4c.1-.2.1-.4.1-.6zM19 12c0 .9-.2 1.8-.5 2.6l1.5 1.5A9 9 0 0 0 21 12a9 9 0 0 0-7-8.8v2.1c2.9.9 5 3.5 5 6.7zM4.3 3L3 4.3 7.7 9H3v6h4l5 5v-6.7l4.3 4.3c-.7.5-1.4.9-2.3 1.2v2.1a9 9 0 0 0 3.7-1.8l2 2L21 19.7l-9-9zM12 4L9.9 6.1 12 8.2z",
};

function Icon({ d }: { d: string }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;
}

function Skip({ forward }: { forward: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={forward ? "M12 5V1l5 5-5 5V7a6 6 0 1 0 6 6h2a8 8 0 1 1-8-8z" : "M12 5V1L7 6l5 5V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8z"} />
      <text x="12" y="16.2" text-anchor="middle" font-size="7.5" font-weight="700" font-family="system-ui,sans-serif">10</text>
    </svg>
  );
}

const PAD_LABEL: Record<NavDirection, Key> = { up: "pad.up", down: "pad.down", left: "pad.left", right: "pad.right", activate: "pad.ok" };
const MENU_NAME: Record<DVDMenuId, Key> = { title: "menu.title", popup: "menu.popup" };

function Tracks({ label, list, onPick }: { label: string; list: TrackChoice[]; onPick(tr: TrackChoice): void }) {
  const sel = list.find((x) => x.selected);
  return (
    <label class="rm-select">
      <span>{label}</span>
      <select value={sel ? String(sel.id) : ""} disabled={list.length < 2}
        onChange={(e) => {
          const tr = list.find((x) => String(x.id) === (e.target as HTMLSelectElement).value);
          if (tr) onPick(tr);
        }}>
        {!sel && <option value="">{t("pl.notAvailable")}</option>}
        {list.map((tr) => <option key={tr.id} value={String(tr.id)}>{tr.id === -1 ? t("pl.off") : tr.name}</option>)}
      </select>
    </label>
  );
}

export function Remote({ ctl }: { ctl: RemoteController }) {
  const [, redraw] = useState(0);
  const [drag, setDrag] = useState<number | null>(null); // the seek bar while a finger moves it
  useEffect(() => {
    const unsubscribe = ctl.subscribe(() => redraw((n) => n + 1));
    redraw((n) => n + 1);
    return unsubscribe;
  }, []);

  const s = ctl.s;
  const st = s.status;
  const info = s.info;
  const cd = (info && info.kind === "cd") || (st && st.kind === "cd");
  const bluray = !!info && info.format === "bluray";
  const idle = !!st && st.state === "idle";
  const starting = !st || st.state === "offline";
  const playing = !!st && st.state === "playing";
  const length = (st && st.length) || 0;
  const now = drag !== null ? drag : (st && st.time) || 0;
  const allowed = ctl.canControl();
  const viewers = s.group ? s.group.viewers.map((v) => v.user.name).filter((n, i, all) => all.indexOf(n) === i) : [];
  const menus = st && st.menus && st.menus.length > 1 ? st.menus : null;
  const currentTrack = st && typeof st.track === "number" ? st.track : -1;

  const pad = (d: NavDirection) => (
    <button type="button" class={"rm-key rm-" + d} aria-label={t(PAD_LABEL[d])} disabled={!allowed} onClick={() => ctl.nav(d)}>
      {d === "activate" ? t("pad.ok") : <Icon d={PATH[d]} />}
    </button>
  );

  return (
    <div id="remote">
      <header class="rm-head">
        <a class="rm-back" href="/" aria-label={t("pl.back")} title={t("pl.back")}><Icon d={PATH.back} /></a>
        <div class="rm-heading">
          <div class="rm-kicker">{t("rm.title")}</div>
          <div class="rm-title">{(info && info.title) || (idle ? "" : "…")}</div>
          {cd && info && info.artist && <div class="rm-sub">{info.artist}</div>}
        </div>
        {info && info.cover && !idle && <img class="rm-cover" src={info.cover} alt="" />}
      </header>

      {viewers.length > 0 && <p class="rm-note">{t("rm.watching", { names: viewers.join(", ") })}</p>}
      {s.group && !allowed && <p class="rm-note rm-warn">{t("grp.controlledBy", { names: controllerNames(s.group).join(", ") })}</p>}
      {s.lost && <p class="rm-note rm-warn">{t("rm.lost")}</p>}

      {idle ? (
        <div class="rm-empty">
          <p>{t("rm.nothing")}</p>
          <a class="rm-button" href="/">{t("pl.back")}</a>
        </div>
      ) : (
        <>
          <div class="rm-seek">
            <span>{length ? fmtTime(now) : ""}</span>
            <input type="range" min="0" max={String(Math.max(1, Math.floor(length)))} step="1" value={String(Math.floor(now))}
              aria-label={t("pl.seek")} disabled={!length || !allowed}
              onInput={(e) => setDrag(parseInt((e.target as HTMLInputElement).value, 10))}
              onChange={(e) => {
                ctl.seekTo(parseInt((e.target as HTMLInputElement).value, 10));
                setTimeout(() => setDrag(null), 1500);
              }} />
            <span>{length ? "-" + fmtTime(Math.max(0, length - now)) : ""}</span>
          </div>

          <div class="rm-transport">
            <button type="button" aria-label={t(cd ? "pl.prevTrack" : "pl.prevChapter")} disabled={!allowed || starting} onClick={() => ctl.cmd("chapter_prev")}><Icon d={PATH.prev} /></button>
            <button type="button" aria-label={t("pl.back10")} disabled={!allowed || !length} onClick={() => ctl.skip(-10)}><Skip forward={false} /></button>
            <button type="button" class="rm-big" aria-label={t(playing ? "pl.pause" : "pl.play")} disabled={!allowed || starting} onClick={() => ctl.togglePlay()}>
              <Icon d={playing ? PATH.pause : PATH.play} />
            </button>
            <button type="button" aria-label={t("pl.fwd10")} disabled={!allowed || !length} onClick={() => ctl.skip(10)}><Skip forward={true} /></button>
            <button type="button" aria-label={t(cd ? "pl.nextTrack" : "pl.nextChapter")} disabled={!allowed || starting} onClick={() => ctl.cmd("chapter_next")}><Icon d={PATH.next} /></button>
          </div>

          {!cd && !(st && st.menus && st.menus.length === 0) && (
            <div class="rm-pad" role="group" aria-label={t("pad.group")}>
              <div class="rm-cross">
                {pad("up")}
                {pad("left")}
                {pad("activate")}
                {pad("right")}
                {pad("down")}
              </div>
              <div class="rm-menus">
                {menus ? menus.map((id) => (
                  <button key={id} type="button" disabled={!allowed} onClick={() => ctl.menu(id)}><Icon d={PATH.menu} />{t(MENU_NAME[id])}</button>
                )) : (
                  <button type="button" disabled={!allowed} onClick={() => ctl.menu()}><Icon d={PATH.menu} />{t("pl.discMenu")}</button>
                )}
                {!bluray && <button type="button" disabled={!allowed} onClick={() => ctl.cmd("return")}><Icon d={PATH.ret} />{t("pl.return")}</button>}
              </div>
            </div>
          )}

          {/* watching together, each device has its own volume */}
          {!s.group?.together && <div class="rm-volume">
            <button type="button" aria-label={t(s.volume === 0 ? "pl.unmute" : "pl.mute")} disabled={!allowed}
              onClick={() => ctl.setVolume(s.volume === 0 ? 100 : 0)}>
              <Icon d={s.volume === 0 ? PATH.mute : PATH.vol} />
            </button>
            <input type="range" min="0" max="100" step="5" value={String(s.volume)} aria-label={t("pl.volume")} disabled={!allowed}
              onChange={(e) => ctl.setVolume(parseInt((e.target as HTMLInputElement).value, 10))} />
            <span class="rm-vol-n">{s.volume}</span>
          </div>}

          {!cd && st && (
            <div class="rm-tracks">
              <Tracks label={t("pl.audio")} list={st.audio || []} onPick={(tr) => ctl.pick("audio", tr)} />
              <Tracks label={t("pl.subtitles")} list={st.subtitles || []} onPick={(tr) => ctl.pick("subtitle", tr)} />
            </div>
          )}

          {/* above a CD's tracks: under a long list nobody finds it */}
          <StopButton session={ctl.session} title={(info && info.title) || ""} disabled={!allowed} onDone={() => ctl.poll()} onError={(text) => ctl.showToast(text)} />

          {cd && info && info.tracks && (
            <ol class="rm-cd">
              {info.tracks.map((tr, i) => (
                <li key={i}>
                  <button type="button" class={i === currentTrack ? "cur" : ""} disabled={!allowed} onClick={() => ctl.playTrack(i)}>
                    <span class="n">{String(tr.n)}</span>
                    <span class="t">{tr.title}</span>
                    <span class="d">{tr.length ? fmtTime(tr.length) : ""}</span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </>
      )}

      <div class="rm-toast" role="status" hidden={!s.toast}>{s.toast}</div>
    </div>
  );
}
