import { currentLang, decimal } from "./i18n";

/** 75 -> "1:15", 3725 -> "1:02:05". */
export function fmtTime(sec: number | null | undefined): string {
  const s0 = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(s0 / 3600);
  const m = Math.floor((s0 % 3600) / 60);
  const s = s0 % 60;
  return (h ? h + ":" + (m < 10 ? "0" : "") + m : m) + ":" + (s < 10 ? "0" : "") + s;
}

/** The playback speeds offered, in percent of the normal one (docs/API.md: 50 to 200). */
export const SPEEDS = [50, 75, 100, 125, 150, 175, 200];

/** 150 -> "1.5×" ("1,5×" in Portuguese). */
export function speedText(percent: number): string {
  const x = percent / 100;
  let n: string;
  try {
    n = x.toLocaleString(currentLang(), { maximumFractionDigits: 2 });
  } catch {
    n = String(x);
  }
  return n + "×";
}

export function formatSize(bytes: number): string {
  return decimal(bytes / 1073741824) + " GB";
}

/** Focuses without scrolling, where the browser allows it. */
export function focusQuietly(el: HTMLElement | null | undefined): void {
  if (!el) return;
  try {
    el.focus({ preventScroll: true });
  } catch {
    el.focus();
  }
}
