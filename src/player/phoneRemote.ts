// The phone remote: /player?session=<id>&remote=1 drives a session that plays elsewhere (a TV, a computer) with
// no picture of its own. It reads the player's status and the session's group with ?remote=1, so it is not listed
// among the viewers, and sends the same commands as the player page (docs/API.md). The view is Remote.tsx.
import { answerText, sessionPath } from "../shared/api";
import { t } from "../shared/i18n";
import type { PlayerInfo, PlayerStatus, TrackChoice } from "../shared/types";
import type { NavDirection } from "./controller";
import type { Group } from "./together";

/** Whether the page is a remote control: ?remote=1. */
export function isRemote(search = window.location.search): boolean {
  return new URLSearchParams(search).get("remote") === "1";
}

/** The address of a session's remote control. */
export function remoteLink(sessionId: string): string {
  return "/player?session=" + encodeURIComponent(sessionId) + "&remote=1";
}

export interface RemoteState {
  info: PlayerInfo | null;
  status: PlayerStatus | null;
  group: Group | null;
  /** The volume shown: the player's, or the one just chosen while the player catches up. */
  volume: number;
  toast: string;
  /** The status could not be read (the server is down, or the session is gone). */
  lost: boolean;
}

async function call<T>(path: string, body?: unknown): Promise<{ ok: boolean; status: number; body: T }> {
  const opts: RequestInit = { method: body === undefined ? "GET" : "POST", headers: {} };
  if (body !== undefined) {
    (opts.headers as Record<string, string>)["Content-Type"] = "application/json";
    opts.body = JSON.stringify(body);
  }
  const r = await fetch(path, opts);
  if (r.status === 401) {
    window.location.href = "/login?next=" + encodeURIComponent(window.location.pathname + window.location.search);
    return new Promise(() => {}); // the session ended: the page is leaving
  }
  let data: any = {};
  try {
    data = await r.json();
  } catch {
    /* no JSON body */
  }
  return { ok: r.ok, status: r.status, body: data as T };
}

export class RemoteController {
  s: RemoteState = { info: null, status: null, group: null, volume: 100, toast: "", lost: false };
  readonly session: string;
  private readonly path: string;
  private listeners: (() => void)[] = [];
  private toastTimer = 0;
  private volumeUntil = 0; // the chosen volume shows until then, instead of the player's
  private polling = false;
  private pollingGroup = false;
  private disc = "";

  constructor(sessionId: string) {
    this.session = sessionId;
    this.path = sessionPath(sessionId);
  }

  subscribe(fn: () => void): () => void {
    this.listeners.push(fn);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== fn);
    };
  }

  private set(change: Partial<RemoteState>): void {
    this.s = { ...this.s, ...change };
    for (const l of this.listeners) l();
  }

  start(): void {
    this.loadInfo();
    this.poll();
    this.pollGroup();
    setInterval(() => this.poll(), 1000);
    setInterval(() => this.pollGroup(), 3000);
    document.addEventListener("visibilitychange", () => {
      this.poll();
      this.pollGroup();
    });
  }

  private loadInfo(): void {
    call<{ player: PlayerInfo }>(this.path).then((r) => {
      const info = r.ok ? r.body.player ?? null : null;
      this.set({ info });
      if (info && info.title) document.title = info.title + " – " + t("rm.title") + " – StreamISO";
    }, () => undefined);
  }

  poll(): void {
    if (this.polling || document.hidden) return;
    this.polling = true;
    call<PlayerStatus>(this.path + "/status?remote=1").then((r) => {
      this.polling = false;
      if (!r.ok) {
        this.set({ lost: true });
        return;
      }
      const st = r.body;
      const change: Partial<RemoteState> = { status: st, lost: false };
      if (typeof st.volume === "number" && Date.now() > this.volumeUntil) change.volume = Math.round(st.volume);
      this.set(change);
      // another disc opened in the session (the next disc, or someone opened one): its title and tracks
      if (st.disc && st.disc !== this.disc) {
        if (this.disc) this.loadInfo();
        this.disc = st.disc;
      }
    }, () => {
      this.polling = false;
      this.set({ lost: true });
    });
  }

  private pollGroup(): void {
    if (this.pollingGroup || document.hidden) return;
    this.pollingGroup = true;
    call<Group>(this.path + "/group?after=0&remote=1").then((r) => {
      this.pollingGroup = false;
      if (r.ok) this.set({ group: r.body });
    }, () => { this.pollingGroup = false; });
  }

  /** Whether the user may drive the session: the server says so in the group (unknown yet: yes). */
  canControl(): boolean {
    return !this.s.group || this.s.group.can_control;
  }

  showToast(text: string): void {
    this.set({ toast: text });
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.set({ toast: "" }), 2500);
  }

  cmd(action: string, value?: unknown): Promise<boolean> {
    const body: Record<string, unknown> = { action };
    if (value !== undefined) body.value = value;
    return call<{ error?: string; code?: string }>(this.path + "/command", body).then((r) => {
      if (!r.ok) this.showToast(answerText(r.body) || t("rm.failed"));
      setTimeout(() => this.poll(), 250);
      return r.ok;
    }, () => {
      this.showToast(t("rm.failed"));
      return false;
    });
  }

  nav(direction: NavDirection): void {
    this.cmd("nav", direction);
  }

  togglePlay(): void {
    // a disc opened paused, never started (nobody pressed play on the player page): start it
    const st = this.s.status;
    this.cmd(st && st.state === "paused" && !st.time ? "start" : "toggle");
  }

  skip(delta: number): void {
    const st = this.s.status;
    if (!st || !st.length) return;
    this.seekTo(Math.max(0, Math.min(st.length - 1, (st.time || 0) + delta)));
  }

  seekTo(sec: number): void {
    this.cmd("seek", Math.floor(sec));
  }

  setVolume(v: number): void {
    this.volumeUntil = Date.now() + 2500;
    this.set({ volume: v });
    this.cmd("volume", v);
  }

  menu(id?: string): void {
    this.cmd("menu", id);
  }

  pick(kind: "audio" | "subtitle", tr: TrackChoice): void {
    this.cmd(kind, tr.id);
  }

  playTrack(i: number): void {
    this.cmd("track", i);
  }

  /** Stops the disc for everyone watching it. */
  stop(): void {
    call<{ error?: string; code?: string }>(this.path + "/stop", {}).then((r) => {
      if (!r.ok) this.showToast(answerText(r.body) || t("rm.failed"));
      this.poll();
    }, () => this.showToast(t("rm.failed")));
  }
}
