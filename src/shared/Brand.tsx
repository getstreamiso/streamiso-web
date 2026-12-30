// The logo in the bar on top, on every page: a link to the main page. /all is every library's discs, or the first
// library when there is only one (the plain address would open the tab chosen last).
import { t } from "./i18n";

/** onHome: the page shows it without loading again; a click that asks for another tab or window stays the link's. */
export function Brand({ onHome }: { onHome?(): void }) {
  return (
    <h1 class="brand">
      <a href="/all" title={t("home")} aria-label={"StreamISO: " + t("home")} onClick={(e) => {
        if (!onHome || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        onHome();
      }}><img src="/static/logo.svg" alt="StreamISO" class="logo" /></a>
    </h1>
  );
}
