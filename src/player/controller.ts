// The player page's logic, apart from how it looks: it polls the player's status, sends the commands,
// talks to the stream page in the iframe (streamiso-player's www/index.html), and decides when the controls show.
// The view (Player.tsx) draws its state and calls its methods.

import { answerText, sessionPath } from "../shared/api";

// The session the page plays: /player?session=<id>, as POST /api/play/<disc> answers.
const SESSION_ID = new URLSearchParams(window.location.search).get("session") || "1";
const SESSION = sessionPath(SESSION_ID);

// Whether this tab opened the disc (the library marked it): else it joined someone's session through the invitation
// (its player page), and leaving or starting the page never stops or starts the disc for the others.
function openedHere(): boolean {
  try {
    return sessionStorage.getItem("streamisoPlaying") === SESSION_ID;
  } catch {
    return true; // no sessionStorage: as before there was joining, the page stops what it plays
  }
}
import { returnAddress } from "../shared/returnTo";
import { t } from "../shared/i18n";
import { speedText } from "../shared/format";
import type { SplashDisc } from "../shared/DiscSplash";
import { takeSplash } from "../shared/DiscSplash";
import type { PlayerInfo, PlayerStatus, Track, TrackChoice } from "../shared/types";
import type { Group, GroupMessage } from "./together";
import { inviteLink, mergeMessages, ownVolume } from "./together";

export interface State {
  title: string;
  /** What the splash screen shows while the disc opens (null until the server said what is open). */
  splash: SplashDisc | null;
  /** The splash came from the library, already on screen: it shows without coming in again. */
  splashStill: boolean;
  kind: "dvd" | "cd";
  /** A Blu-ray: its menu shows when it opens, so the bar has no menu buttons. */
  bluray: boolean;
  artist: string;
  cover: string;
  tracks: Track[];
  frameSrc: string;
  status: PlayerStatus | null;
  volume: number; // the volume shown (0-100): this device's own, or the session's (see ownVolume)
  dragging: boolean;
  dragPct: number;
  /** Keeps the bar steady right after a seek. */
  hold: { time: number; until: number } | null;
  uiOpen: boolean;
  pop: "audio" | "subs" | "menus" | "speed" | null;
  needStart: boolean;
  started: boolean;
  /**
   * A Blu-ray that was just started and has not played a frame yet: its menu program (Java) takes about
   * 20 seconds to start, on a still picture, so the loading cover stays up meanwhile.
   */
  bdOpening: boolean;
  resumeAt: number;
  loadingDone: boolean;
  toast: string;
  toastShown: boolean;
  fsSupported: boolean;
  fullscreen: boolean;
  /** CDs: the sound is blocked until the viewer clicks the stream page's play button. */
  unlock: boolean;
  /** The floating menu pad: the viewer's choice (null: none yet), and where it was dragged to (null: its corner). */
  /** The menu pad shows: every disc opens with it, and the viewer may hide it until the next one. */
  navPad: boolean;
  navPadPos: NavPadPos | null;
  /** Watching together: the session's group (null until it came), its messages, and the panel. */
  group: Group | null;
  messages: GroupMessage[];
  groupOpen: boolean;
  /** The viewer opened the panel (it did not open by itself): the message field takes the keyboard. */
  groupAsked: boolean;
  /** Messages that came while the panel was closed. */
  unread: number;
  /** Reactions floating up the picture, and the newest messages shown briefly while the panel is closed. */
  floats: Float[];
  notes: GroupMessage[];
}

export interface Float {
  key: number;
  emoji: string;
  /** Where it rises, in percent of the width. */
  left: number;
}

export interface NavPadPos {
  x: number;
  y: number;
}

export type NavDirection = "up" | "down" | "left" | "right" | "activate";

// The pad's settings are a convenience of this browser: nothing breaks when storage is blocked.
function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function writeStored(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}
function storedPadPos(): NavPadPos | null {
  try {
    const p = JSON.parse(readStored("streamisoNavPadPos") || "null");
    return p && typeof p.x === "number" && typeof p.y === "number" ? { x: p.x, y: p.y } : null;
  } catch {
    return null;
  }
}

interface Answer<T> {
  ok: boolean;
  status: number;
  body: T;
}

async function call<T>(path: string, body?: unknown, method?: string): Promise<Answer<T>> {
  const opts: RequestInit = { method: method || (body === undefined ? "GET" : "POST"), headers: {} };
  if (body !== undefined) {
    (opts.headers as Record<string, string>)["Content-Type"] = "application/json";
    opts.body = JSON.stringify(body);
  }
  const r = await fetch(path, opts);
  if (r.status === 401) {
    window.location.href = "/login?next=" + encodeURIComponent(window.location.pathname + window.location.search);
    return new Promise<Answer<T>>(() => {}); // the session ended: the page is leaving
  }
  return { ok: r.ok, status: r.status, body: await r.json() };
}

export class PlayerController {
  s: State = {
    title: "", splash: null, splashStill: false, kind: "dvd", bluray: false, artist: "", cover: "", tracks: [], frameSrc: "", status: null, volume: 100,
    dragging: false, dragPct: 0, hold: null, uiOpen: true, pop: null, needStart: false, started: false, bdOpening: false, resumeAt: 0,
    loadingDone: false, toast: "", toastShown: false, fsSupported: false, fullscreen: false, unlock: false,
    navPad: true,
    navPadPos: storedPadPos(),
    group: null, messages: [], groupOpen: false, groupAsked: false, unread: 0, floats: [], notes: [],
  };

  private listeners: (() => void)[] = [];
  private frame: HTMLIFrameElement | null = null;
  private premute = 100; // volume to restore when un-muting
  private hideTimer = 0;
  private toastTimer = 0;
  private volTimer = 0;
  private pointerOnUi = false;
  private ready = false; // the player answered the status call
  private videoReady = false; // the stream delivered its first frame
  private resumePending = false;
  private soundAllowed: boolean | null = null; // the stream page plays with sound (null: it has not said yet)
  private startWaited = false;
  private infoLoaded = false; // the session's info came (it says whether there is a position to jump to)
  private publicUrl = ""; // the address to share, from the settings
  private resumeBusy = false;
  private resumedCd = false;
  private bdOpened = false; // the Blu-ray opening cover was shown once already
  private lastState: string | undefined;
  private polling = false;
  private discId = ""; // the disc this page plays (see poll)
  private joined = !openedHere();
  private groupPolling = false;
  private floatKey = 0;
  private ownVol = false; // the volume is this device's own (see ownVolume)
  private volPicked = false; // the group came, so whose volume it is has been known since
  private groupShown = false; // the panel opened by itself since watching together is on
  private toldControl: boolean | null = null; // what the stream page was last told (see tellControl)

  subscribe(fn: () => void): () => void {
    this.listeners.push(fn);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== fn);
    };
  }

  private set(change: Partial<State>): void {
    this.s = { ...this.s, ...change };
    const b = document.body.classList;
    b.toggle("ui-open", this.s.uiOpen);
    b.toggle("started", this.s.started);
    b.toggle("audio", this.s.kind === "cd");
    b.toggle("bluray", this.s.bluray);
    b.toggle("unlock", this.s.unlock);
    b.toggle("nofs", !this.s.fsSupported);
    b.toggle("readonly", !!this.s.group && !this.s.group.can_control);
    b.toggle("group-open", this.s.groupOpen);
    for (const l of this.listeners) l();
  }

  setFrame(el: HTMLIFrameElement | null): void {
    this.frame = el;
  }

  // ------------------------------------------------------------------ start-up
  start(): void {
    const handed = takeSplash();
    if (handed) this.set({ splash: handed, splashStill: true });
    const keep = () => this.keepUi();
    document.addEventListener("mousemove", keep);
    document.addEventListener("touchstart", keep, { passive: true });
    document.addEventListener("keydown", keep);
    // A tap on the video reaches the iframe, not this page. All this page sees is that it lost the focus.
    window.addEventListener("blur", () => {
      if (this.s.pop) this.closePop();
    });
    window.addEventListener("message", (e) => this.onMessage(e));
    document.addEventListener("keydown", (e) => this.onKey(e));
    document.addEventListener("click", (e) => this.onDocumentClick(e));
    document.addEventListener("fullscreenchange", () => this.renderFs());
    document.addEventListener("webkitfullscreenchange", () => this.renderFs());
    document.addEventListener("visibilitychange", () => this.poll());

    // Where the page cannot go fullscreen (an Android WebView, iPhones), the button is left out.
    const root = document.documentElement as any;
    const enabled = document.fullscreenEnabled !== undefined ? document.fullscreenEnabled : (document as any).webkitFullscreenEnabled;
    this.set({ fsSupported: !!(root.requestFullscreen || root.webkitRequestFullscreen) && enabled !== false });
    this.renderFs();

    // The loading cover stays up until the player answers AND the stream has started, which also hides
    // the black page before the first picture. After a while it is lifted anyway, so a connection problem
    // shows a black picture instead of an endless spinner.
    setTimeout(() => {
      this.videoReady = true;
      this.revealIfReady();
    }, 25000);

    call<{ player: PlayerInfo }>(SESSION).then((r) => {
      const d = r.body.player ?? ({} as PlayerInfo);
      this.resumePending = !!d.resume;
      this.infoLoaded = true;
      this.publicUrl = d.public_url || "";
      const change: Partial<State> = { resumeAt: d.resume_at || 0, frameSrc: d.url, bluray: d.format === "bluray" };
      if (d.kind === "cd") {
        Object.assign(change, { kind: "cd", tracks: d.tracks || [], artist: d.artist || "", cover: d.cover || "" });
      }
      if (d.id && d.cover && !this.s.splash) {
        change.splash = { name: d.name || d.title || "", kind: d.kind, cover: d.cover, year: d.year, season: d.season,
          disc: d.disc, coverFill: d.cover_fill, backdrop: d.backdrop, logo: d.logo };
      }
      if (d.title) {
        change.title = d.title;
        document.title = d.title + " – StreamISO";
      }
      this.set(change);
      if (d.kind === "cd") this.showUi(); // a CD's bar never collapses (the status may have come before the kind)
    }, () => {
      this.infoLoaded = true;
    });
    this.poll();
    setInterval(() => this.poll(), 1000);
    this.pollGroup();
    setInterval(() => this.pollGroup(), 1000); // who controls the session shows on every device at once
  }

  // ------------------------------------------------------------------ watching together
  private pollGroup(): void {
    if (this.groupPolling || document.hidden) return;
    this.groupPolling = true;
    const first = !this.s.group;
    const after = this.s.group ? this.s.group.last : 0;
    call<Group>(SESSION + "/group" + (after ? "?after=" + after : "")).then((r) => {
      this.groupPolling = false;
      if (r.ok) this.applyGroup(r.body, first);
    }, () => {
      this.groupPolling = false;
    });
  }

  private applyGroup(g: Group, first: boolean): void {
    const fresh = first ? [] : g.messages.filter((m) => !this.s.messages.some((k) => k.id === m.id));
    // A group that started over (another disc, or stopped): its ids go on, so nothing kept is lost by mistake.
    const change: Partial<State> = { group: g, messages: mergeMessages(this.s.messages, g.messages) };
    const texts = fresh.filter((m) => m.text !== null);
    if (texts.length && !this.s.groupOpen) {
      change.unread = this.s.unread + texts.length;
      change.notes = this.s.notes.concat(texts).slice(-3);
      for (const m of texts) setTimeout(() => this.set({ notes: this.s.notes.filter((n) => n.id !== m.id) }), 6000);
    }
    this.set(change);
    for (const m of fresh) if (m.reaction) this.float(m.reaction);
    this.groupChanged();
  }

  /** What follows from the group: who the keys go to, whose volume it is, and the panel. */
  private groupChanged(): void {
    if (this.locked()) { // what was open to choose, or being dragged, is out of reach now
      if (this.s.pop) this.closePop();
      if (this.s.dragging) this.dragEnd(false);
    }
    this.tellControl();
    this.pickVolume();
    this.openGroupOnce();
  }

  /**
   * Watching together, the panel opens by itself, once, for whoever opened the disc and whoever joins. Not before
   * the disc plays here: on a phone it could cover the start button, or the one that turns a CD's sound on.
   */
  private openGroupOnce(): void {
    if (!this.s.group?.together) {
      this.groupShown = false;
      return;
    }
    const playing = this.s.kind === "cd" ? this.resumedCd && !this.s.unlock : this.s.started;
    if (this.groupShown || !playing) return;
    this.groupShown = true;
    if (!this.s.groupOpen) this.set({ groupOpen: true, groupAsked: false, unread: 0, notes: [] });
  }

  /** Changes between the session's volume and this device's own as watching together goes on and off. */
  private pickVolume(): void {
    if (!this.s.group) return;
    const own = ownVolume(this.s.group);
    if (own === this.ownVol) {
      this.volPicked = true;
      return;
    }
    this.ownVol = own;
    if (own) {
      // turned on while this page plays: as loud as it was; else as this device was left the last time
      const kept = this.volPicked ? this.s.volume : parseInt(readStored("streamisoVolume") || "", 10);
      this.set({ volume: kept >= 0 && kept <= 100 ? kept : 100 });
    } else if (!this.joined) {
      this.cmd("volume", this.s.volume); // the session goes on as loud as it was here
    } else {
      this.set({ volume: this.s.status?.volume || 100 });
    }
    this.volPicked = true;
    this.tellVolume();
  }

  /** The stream page plays at this device's own volume; the session's is already in the sound it receives. */
  private tellVolume(): void {
    try {
      this.frame?.contentWindow?.postMessage({ streamiso: true, type: "volume", value: this.ownVol ? this.s.volume : 100 }, "*");
    } catch {
      /* ignore */
    }
  }

  /** The stream page sends a disc menu's keys straight to the player only for a viewer who controls the session. */
  private tellControl(): void {
    const allowed = !this.s.group || this.s.group.can_control;
    if (allowed === this.toldControl) return;
    this.toldControl = allowed;
    try {
      this.frame?.contentWindow?.postMessage({ streamiso: true, type: "control", allowed }, "*");
    } catch {
      /* ignore */
    }
  }

  /** The stream page loaded (again): it starts out letting the keys through. */
  frameLoaded(): void {
    this.toldControl = null;
    this.tellControl();
    this.tellVolume();
    this.refocusVideo();
  }

  private float(emoji: string): void {
    const f: Float = { key: ++this.floatKey, emoji, left: 8 + Math.random() * 30 };
    this.set({ floats: this.s.floats.concat(f).slice(-24) });
    setTimeout(() => this.set({ floats: this.s.floats.filter((x) => x.key !== f.key) }), 3200);
  }

  toggleGroup(): void {
    const open = !this.s.groupOpen;
    this.set({ groupOpen: open, groupAsked: open, unread: open ? 0 : this.s.unread, notes: open ? [] : this.s.notes });
    this.keepUi();
    if (!open) this.refocusVideo();
  }

  /** A chat message: true once sent, so the field can be emptied. */
  say(text: string): Promise<boolean> {
    const clean = text.trim();
    if (!clean) return Promise.resolve(false);
    return this.sendChat({ text: clean });
  }

  react(emoji: string): void {
    this.sendChat({ reaction: emoji });
  }

  private sendChat(body: { text?: string; reaction?: string }): Promise<boolean> {
    return call<{ error?: string; code?: string }>(SESSION + "/chat", body).then((r) => {
      if (!r.ok) this.showToast(answerText(r.body) || t("toast.commandFailed"));
      this.pollGroup();
      return r.ok;
    }, () => {
      this.showToast(t("toast.connectionLost"));
      return false;
    });
  }

  /** Who may control the session: everyone watching, or the opener and the users named. */
  setControl(everyone: boolean, users: number[]): void {
    call<Group & { error?: string; code?: string }>(SESSION + "/control", { everyone, users }, "PUT").then((r) => {
      if (!r.ok) {
        this.showToast(answerText(r.body) || t("toast.commandFailed"));
        return;
      }
      this.set({ group: { ...r.body, messages: [], last: this.s.group ? this.s.group.last : r.body.last } });
      this.groupChanged();
    }, () => this.showToast(t("toast.connectionLost")));
  }

  /** Turns watching together on or off (the opener, an administrator). */
  setTogether(on: boolean): void {
    call<Group & { error?: string; code?: string }>(SESSION + "/together", { on }, "PUT").then((r) => {
      if (!r.ok) {
        this.showToast(answerText(r.body) || t("toast.commandFailed"));
        return;
      }
      this.set({ group: { ...r.body, messages: [], last: this.s.group ? this.s.group.last : r.body.last } });
      this.showToast(t(on ? "grp.turnedOn" : "grp.turnedOff"));
      this.groupChanged();
    }, () => this.showToast(t("toast.connectionLost")));
  }

  inviteLink(): string {
    return inviteLink(this.publicUrl || window.location.origin, SESSION_ID);
  }

  copyInvite(): void {
    const link = this.inviteLink();
    const done = () => this.showToast(t("grp.inviteCopied"));
    try {
      navigator.clipboard.writeText(link).then(done, () => this.showToast(link));
    } catch {
      this.showToast(link); // no clipboard (a page over plain http): the link to copy by hand
    }
  }

  // ------------------------------------------------------------------ show / hide the controls
  // Once a DVD plays, the bar stays collapsed: many discs show their own menu, and the bar would cover its
  // buttons. Only the handle at the bottom (or a playback shortcut) opens it. Moving the mouse or touching
  // the video only keeps an open bar from collapsing; it never brings the bar back over the disc's menu.
  private scheduleHide(): void {
    clearTimeout(this.hideTimer);
    const paused = this.s.status && this.s.status.state === "paused";
    if (!paused && !this.pointerOnUi && !this.s.pop && !this.s.dragging) {
      this.hideTimer = window.setTimeout(() => this.hideUi(), 5000);
    }
  }

  showUi(): void {
    this.set({ uiOpen: true });
    this.scheduleHide();
  }

  keepUi(): void {
    if (this.s.uiOpen) this.scheduleHide();
  }

  private hideUi(): void {
    if (this.s.kind === "cd") return; // nothing to look at behind the bar
    if (this.pointerOnUi || this.s.pop || this.s.dragging) return;
    if (this.s.status && this.s.status.state === "paused") return;
    this.set({ uiOpen: false });
  }

  /** The viewer asked for it, so this one also applies to a paused disc. The handle brings it back. */
  hideUiNow(): void {
    if (this.s.kind === "cd") return;
    this.closePop();
    clearTimeout(this.hideTimer);
    this.set({ uiOpen: false });
  }

  /** A real mouse over a bar (a tap also fires pointerenter, but the pointerleave never comes). */
  pointerOverUi(over: boolean, pointerType: string): void {
    if (pointerType !== "mouse") return;
    this.pointerOnUi = over;
    this.keepUi();
  }

  handle(): void {
    if (this.s.uiOpen) {
      this.hideUiNow();
      this.refocusVideo();
    } else this.showUi();
  }

  // ------------------------------------------------------------------ commands
  showToast(text: string): void {
    this.set({ toast: text, toastShown: true });
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.set({ toastShown: false }), text.length > 40 ? 3500 : 1600);
  }

  /** The viewer does not control the session: the buttons are off (player.css), and so are the keys. */
  private locked(): boolean {
    return !!this.s.group && !this.s.group.can_control;
  }

  /** Whether a command is refused here, saying why. */
  private refused(): boolean {
    if (!this.locked()) return false;
    this.showToast(t("err.not_in_control"));
    return true;
  }

  cmd(action: string, value?: unknown): Promise<unknown> {
    // starting a disc opened paused is every page's to do
    if (action !== "start" && action !== "resume_apply" && this.refused()) return Promise.resolve();
    const body: Record<string, unknown> = { action };
    if (value !== undefined) body.value = value;
    return call<{ error?: string; code?: string; params?: Record<string, string | number> }>(SESSION + "/command", body).then((r) => {
      if (!r.ok) this.showToast(answerText(r.body) || t("toast.commandFailed"));
      setTimeout(() => this.poll(), 250);
      return r;
    }, () => this.showToast(t("toast.connectionLost")));
  }

  seekTo(sec: number): void {
    const st = this.s.status;
    if (!st || !st.length || this.refused()) return;
    const to = Math.max(0, Math.min(st.length - 1, Math.round(sec)));
    this.set({ hold: { time: to, until: Date.now() + 1800 } });
    this.cmd("seek", to);
  }

  skip(delta: number): void {
    const st = this.s.status;
    if (!st || !st.length) return;
    const cur = this.s.hold && Date.now() < this.s.hold.until ? this.s.hold.time : st.time || 0;
    this.seekTo(cur + delta);
  }

  togglePlay(): void {
    if (this.s.needStart) {
      this.startDisc();
      return;
    }
    if (this.refused()) return;
    const st = this.s.status;
    if (st) this.applyStatus({ ...st, state: st.state === "paused" ? "playing" : "paused" });
    this.cmd("toggle");
  }

  setVolume(v: number, silent?: boolean): void {
    const vol = Math.max(0, Math.min(100, Math.round(v)));
    this.set({ volume: vol });
    if (!silent) this.showToast(t("toast.volume", { n: vol }));
    if (this.ownVol) {
      this.tellVolume();
      writeStored("streamisoVolume", String(vol));
      return;
    }
    clearTimeout(this.volTimer);
    this.volTimer = window.setTimeout(() => this.cmd("volume", this.s.volume), 120);
  }

  toggleMute(): void {
    if (this.s.volume > 0) {
      this.premute = this.s.volume;
      this.setVolume(0, true);
      this.showToast(t("toast.muted"));
    } else {
      this.setVolume(this.premute || 100, true);
      this.showToast(t("toast.volume", { n: this.s.volume }));
    }
  }

  /** A menu by its id from the status (see docs/API.md), or the disc's default one (a Blu-ray's pop-up menu). */
  menu(id?: string): void {
    if (id) this.cmd("menu", id);
    else this.cmd("menu");
    this.closePop();
    this.refocusVideo();
  }

  // ------------------------------------------------------------------ menu pad
  /**
   * The floating pad that moves in a disc's menu: shown with every disc that opens, until hidden. A
   * Blu-ray's menus are Java programs that ignore the mouse and touch; a DVD's take them, but their buttons are
   * small on a phone.
   */
  navPadOn(): boolean {
    return this.s.navPad;
  }

  /** Whether the disc plays without its menus: a Blu-ray opened at a title, which lists none. */
  noMenus(): boolean {
    const menus = this.s.status?.menus;
    return !!menus && menus.length === 0;
  }

  toggleNavPad(): void {
    this.set({ navPad: !this.s.navPad });
    this.refocusVideo();
  }

  /** A pad key: goes to the disc through the player, as the arrows and OK of a remote. */
  nav(direction: NavDirection): void {
    this.cmd("nav", direction);
    this.refocusVideo(); // the keyboard keeps going to the video
  }

  moveNavPad(pos: NavPadPos | null): void {
    this.set({ navPadPos: pos });
    writeStored("streamisoNavPadPos", JSON.stringify(pos));
  }

  returnToMenu(): void {
    this.cmd("return");
    this.refocusVideo();
  }

  playTrack(i: number): void {
    this.cmd("track", i);
  }

  pickAudio(tr: TrackChoice): void {
    this.cmd("audio", tr.id);
    this.showToast(t("toast.audio", { name: tr.name }));
    this.closePop();
  }

  pickSubtitle(tr: TrackChoice): void {
    this.cmd("subtitle", tr.id);
    this.showToast(tr.id === -1 ? t("toast.subtitlesOff") : t("toast.subtitles", { name: tr.name }));
    this.closePop();
  }

  /** The playback speed, in percent of the normal one. */
  pickRate(rate: number): void {
    this.cmd("rate", rate);
    this.showToast(t("toast.speed", { speed: speedText(rate) }));
    this.closePop();
  }

  closePop(): void {
    if (this.s.pop) this.set({ pop: null });
    this.keepUi();
  }

  togglePop(which: "audio" | "subs" | "menus" | "speed"): void {
    const open = this.s.pop === which;
    this.closePop();
    if (!open) {
      this.set({ pop: which });
      clearTimeout(this.hideTimer);
    }
  }

  private onDocumentClick(e: MouseEvent): void {
    if (!this.s.pop) return;
    const t = e.target as HTMLElement;
    if (t.closest && (t.closest(".pop") || t.closest("#audio") || t.closest("#subs") || t.closest("#dvdmenu") || t.closest("#speed"))) return;
    this.closePop();
  }

  // ------------------------------------------------------------------ status
  private applyStatus(st: PlayerStatus): void {
    const playing = st.state === "playing";
    const change: Partial<State> = { status: st };
    if (this.s.hold && Date.now() >= this.s.hold.until) change.hold = null;
    // A Blu-ray has really started once its time moves (the first studio logo).
    if (this.s.bdOpening && playing && (st.time || 0) > 0) change.bdOpening = false;
    this.set(change);
    if (playing && this.s.needStart) this.discStarted();
    // A paused disc keeps an open bar up: start counting once it plays again.
    if (st.state !== this.lastState) {
      this.lastState = st.state;
      if (playing) this.keepUi();
    }
  }

  poll(): void {
    if (this.polling || document.hidden) return;
    this.polling = true;
    call<PlayerStatus>(SESSION + "/status").then((r) => {
      this.polling = false;
      const st = r.body;
      if (st.state === "idle") {
        location.replace(returnAddress());
        return;
      }
      if (st.state === "offline") return;
      // the next disc, opened by itself when this one ended: the page starts again for it
      if (st.disc && this.discId && st.disc !== this.discId) {
        location.reload();
        return;
      }
      if (st.disc) this.discId = st.disc;
      if (!this.ready && !this.infoLoaded) { // not ready before knowing whether to jump first
        this.applyStatus(st);
        return;
      }
      if (!this.ready) {
        this.ready = true;
        if (this.resumePending) {
          // jump to the saved position while the disc is still paused, then reveal
          this.resumePending = false;
          this.resumeBusy = true;
          this.cmd("resume_apply").then(() => {
            this.resumeBusy = false;
            this.revealIfReady();
          }, () => {
            this.resumeBusy = false;
            this.revealIfReady();
          });
        }
        // Already running (page reopened): no start screen, and the bar starts collapsed.
        // Otherwise the bar shows with the start screen, which covers the video anyway.
        this.set({ status: st });
        if (st.state === "playing") this.discStarted();
        else this.showUi();
        this.revealIfReady();
        // The player may report 0 before its audio output exists, so only trust a real value
        if (st.volume && !this.ownVol) this.set({ volume: st.volume });
      }
      this.applyStatus(st);
    }, () => {
      this.polling = false;
    });
  }

  // ------------------------------------------------------------------ starting
  // Audio CDs open paused, so their first seconds are not played before the browser's audio is connected.
  // Called when the bridge reports audible sound, or as a fallback if it never does.
  private resumeCd(): void {
    if (this.s.kind !== "cd" || this.resumedCd) return;
    this.resumedCd = true;
    setTimeout(() => this.cmd("start"), 250);
  }

  // DVDs open paused. Where the browser lets the stream play with sound, the disc starts by itself; where it
  // blocks it, the big button waits for a click, a real user gesture that allows sound (and gives the video the
  // keyboard focus, and through the bridge, control). The stream page says which within a second or so.
  private showStart(): void {
    if (this.s.kind !== "dvd" || this.s.needStart || this.s.started) return;
    if (this.soundAllowed === null && !this.startWaited) {
      this.startWaited = true;
      setTimeout(() => this.showStart(), 2000);
      return;
    }
    this.set({ needStart: true });
    if (this.soundAllowed) this.startDisc();
  }

  /** The disc is running: the start screen goes, and so does the bar, leaving the disc's menu uncovered. */
  private discStarted(): void {
    const opening = this.s.bluray && !this.s.started && !this.bdOpened;
    this.set({ needStart: false, started: true, bdOpening: opening });
    if (opening) {
      this.bdOpened = true;
      // Never keep the cover up for good: a disc that does not start shows what VLC shows.
      setTimeout(() => this.set({ bdOpening: false }), 60000);
    }
    this.hideUiNow();
    this.openGroupOnce();
  }

  startDisc(): void {
    if (!this.s.needStart) return;
    this.discStarted();
    try {
      this.frame?.focus();
      this.frame?.contentWindow?.postMessage({ streamiso: true, type: "start" }, "*");
    } catch {
      /* ignore */
    }
    // Someone who joined only turns the sound on for themselves: whoever opened the disc started it (or paused it).
    if (!this.joined) this.cmd("start");
  }

  private revealIfReady(): void {
    if (this.ready && this.videoReady && !this.resumeBusy) {
      this.set({ loadingDone: true });
      this.showStart();
      this.refocusVideo(); // keys and the remote go straight to the disc menu
      if (this.s.kind === "cd") setTimeout(() => this.resumeCd(), 8000); // the bridge never reported sound
    }
  }

  refocusVideo(): void {
    try {
      this.frame?.focus();
    } catch {
      /* ignore */
    }
  }

  // ------------------------------------------------------------------ seek bar
  dragStart(pct: number): void {
    if (!this.s.status || !this.s.status.length) return;
    this.set({ dragging: true, dragPct: pct });
  }

  dragMove(pct: number): void {
    if (this.s.dragging) this.set({ dragPct: pct });
  }

  dragEnd(commit: boolean): void {
    if (!this.s.dragging) return;
    this.set({ dragging: false });
    if (commit && this.s.status && this.s.status.length) this.seekTo((this.s.dragPct / 100) * this.s.status.length);
    this.showUi();
  }

  // ------------------------------------------------------------------ fullscreen
  // The whole page goes fullscreen, so the bar stays on top of the video.
  private inFullscreen(): boolean {
    return !!(document.fullscreenElement || (document as any).webkitFullscreenElement);
  }

  private renderFs(): void {
    this.set({ fullscreen: this.inFullscreen() });
  }

  toggleFullscreen(): void {
    if (!this.s.fsSupported) return;
    const root = document.documentElement as any;
    const doc = document as any;
    try {
      if (this.inFullscreen()) (doc.exitFullscreen || doc.webkitExitFullscreen).call(doc);
      else {
        const request = (root.requestFullscreen || root.webkitRequestFullscreen).call(root);
        if (request && request.catch) request.catch(() => this.set({ fsSupported: false }));
      }
    } catch {
      /* ignore */
    }
  }

  // ------------------------------------------------------------------ leaving
  /** Back: stops the disc this tab opened and returns to the library. Someone who joined leaves it playing. */
  goBack(): void {
    const go = () => location.replace(returnAddress());
    if (this.joined) {
      go();
      return;
    }
    try {
      sessionStorage.removeItem("streamisoPlaying");
    } catch {
      /* ignore */
    }
    fetch(SESSION + "/stop", { method: "POST" }).then(go, go);
  }

  // ------------------------------------------------------------------ keys
  // Playback keys open the bar, which shows what they did. Menu navigation keys leave it collapsed.
  private action(name: string): void {
    switch (name) {
      case "toggle": this.showUi(); this.togglePlay(); break;
      case "forward": this.showUi(); this.skip(10); break;
      case "rewind": this.showUi(); this.skip(-10); break;
      case "nav-up": case "nav-down": case "nav-left": case "nav-right": case "nav-activate":
        if (this.s.kind === "dvd") this.cmd("nav", name.slice(4));
        break;
      case "next": this.showUi(); this.cmd("chapter_next"); break;
      case "prev": this.showUi(); this.cmd("chapter_prev"); break;
      case "stop":
      case "back": this.goBack(); break;
    }
  }

  // Keys pressed while the video (the iframe) has the focus are reported by the stream page.
  private onMessage(e: MessageEvent): void {
    if (!this.frame || e.source !== this.frame.contentWindow) return;
    const d = e.data;
    if (!d || d.streamiso !== true) return;
    if (d.type === "video-ready") {
      this.videoReady = true;
      this.revealIfReady();
    } else if (d.type === "audio-state" && this.s.kind === "cd") {
      // Sound is blocked until the viewer clicks the stream page's play button: show it.
      this.set({ unlock: !d.ok });
      // The CD opens paused; start it once sound can really be heard.
      if (d.ok) this.resumeCd();
    } else if (d.type === "audio-state") {
      if (!d.ok && !this.videoReady) return; // no picture yet, so no sound either: not an answer
      const first = this.soundAllowed === null;
      this.soundAllowed = !!d.ok;
      if (d.ok && this.s.needStart) this.startDisc(); // the button needs no click after all
      else if (first && this.startWaited) this.showStart(); // the answer the start screen waits for
    } else if (d.type === "activity") this.keepUi();
    else if (d.type === "key" && typeof d.action === "string") {
      this.keepUi();
      this.action(d.action);
    }
  }

  // Shortcuts when the page itself has the focus (outside the iframe).
  private onKey(e: KeyboardEvent): void {
    const t = e.target as HTMLElement | null;
    const tag = t && t.tagName;
    if (tag === "INPUT" || tag === "BUTTON" || (t && t.id === "seek")) {
      if (e.key === "Escape") this.closePop();
      return;
    }
    switch (e.key) {
      case " ": case "k": this.showUi(); this.togglePlay(); break;
      case "c": this.toggleGroup(); break;
      case "ArrowLeft": this.showUi(); this.skip(-10); break;
      case "ArrowRight": this.showUi(); this.skip(10); break;
      case "ArrowUp": this.setVolume(this.s.volume + 5); break;
      case "ArrowDown": this.setVolume(this.s.volume - 5); break;
      case "m": this.toggleMute(); break;
      case "f": this.toggleFullscreen(); break;
      case "Escape": this.closePop(); break;
      default: return;
    }
    e.preventDefault();
  }
}
