// The quality a user or a device asks for (docs/API.md, Quality): the most its discs play at.
import { t } from "./i18n";

export const QUALITIES = ["", "1080", "720", "480", "360"] as const;
export type Quality = (typeof QUALITIES)[number];

/** A choice's name: "" is the server's settings for a user, and the user's choice for a device. */
export function qualityLabel(q: string, forDevice = false): string {
  if (q === "") return t(forDevice ? "quality.user" : "quality.auto");
  return t("quality.lines", { n: q });
}
