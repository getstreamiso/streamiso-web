// Skip opening and Skip credits (docs/API.md, the status's "skip"): which of them the player offers now.
import type { PlayerStatus } from "../shared/types";

export type SkipPart = "intro" | "credits";

/** The part that can be skipped at this point of the title, or null. */
export function skipNow(st: PlayerStatus | null | undefined): SkipPart | null {
  if (!st || !st.skip || (st.state !== "playing" && st.state !== "paused")) return null;
  const time = st.time || 0;
  const intro = st.skip.intro;
  if (intro && time >= intro[0] && time < intro[1] - 2) return "intro";
  const credits = st.skip.credits;
  if (credits && time >= credits && (!st.length || time < st.length - 2)) return "credits";
  return null;
}
