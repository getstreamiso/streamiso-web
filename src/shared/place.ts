// Where each page was left: how far down it was and what had the focus, by its address, for this browser tab. A page
// opened over another is made again on the way back, and the player leaves the library altogether, so neither the
// browser nor the page itself remembers.
const PLACES = "streamisoPlaces";
const MOST = 40;

/** What had the focus: a card (of a disc, or of a group), or the nth row of a disc's page or a playlist. */
export interface Place {
  top: number;
  card?: string;
  /** which of the cards alike: a disc may be in Continue, in a genre's row and in the DVDs */
  nth: number;
  /** the season open in the library */
  open?: string;
  /** the address it was opened from */
  from?: string;
}

type Places = Record<string, Place>;

function read(): Places {
  try {
    const all = JSON.parse(sessionStorage.getItem(PLACES) || "{}");
    return all && typeof all === "object" ? all : {};
  } catch {
    return {};
  }
}

function write(all: Places): void {
  try {
    const keys = Object.keys(all);
    keys.slice(0, Math.max(0, keys.length - MOST)).forEach((k) => delete all[k]);
    sessionStorage.setItem(PLACES, JSON.stringify(all));
  } catch {
    /* no sessionStorage: the pages open at their top */
  }
}

export function here(): string {
  return window.location.pathname + window.location.search;
}

const ROWS = ".dp-item, .pl-play";

function cardSelector(el: HTMLElement): string {
  const [name, value] = el.dataset.id ? ["data-id", el.dataset.id] : ["data-group", el.dataset.group || ""];
  return ".item[" + name + '="' + value.replace(/["\\]/g, "\\$&") + '"]';
}

/** The page shown: the one over the library, or the library. */
function shownPage(): HTMLElement | null {
  const pages = document.querySelectorAll<HTMLElement>(".dp");
  return pages[pages.length - 1] || null;
}

/** Keeps where the page shown is. */
export function keepPlace(open?: string | null): void {
  const page = shownPage();
  const root: ParentNode = page || document;
  const all = read();
  const from = all[here()]?.from;
  const place: Place = { top: page ? page.scrollTop : window.scrollY, nth: 0, from };
  const active = document.activeElement as HTMLElement | null;
  const item = active?.closest<HTMLElement>(".item[data-id], .item[data-group]");
  if (item && root.contains(item)) {
    place.card = cardSelector(item);
    place.nth = Array.from(root.querySelectorAll(place.card)).indexOf(item);
  } else if (active && active.matches(ROWS)) {
    place.card = ROWS;
    place.nth = Array.from(root.querySelectorAll(ROWS)).indexOf(active);
  }
  if (open) place.open = open;
  delete all[here()]; // the last one kept goes last: the oldest are dropped first
  all[here()] = place;
  write(all);
}

/** A page about to open from the one shown starts at its top. */
export function freshPlace(path: string): void {
  const all = read();
  delete all[path];
  all[path] = { top: 0, nth: 0, from: here() };
  write(all);
}

/** Where a page was left; null for one just opened. */
export function placeOf(path: string): Place | null {
  const p = read()[path];
  return p && (p.top > 0 || p.card) ? p : null;
}

/** The address a page was opened from. */
export function openedFrom(path: string): string | null {
  const from = read()[path]?.from;
  return from && /^\/(?!\/)/.test(from) && from !== path ? from : null;
}

function inSight(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect();
  return r.bottom > 0 && r.top < window.innerHeight;
}

/** Puts a page (null: the library) back where it was, the focus too: true when something there has it. */
export function restorePlace(page: HTMLElement | null, place: Place): boolean {
  const root: ParentNode = page || document;
  const all = place.card ? Array.from(root.querySelectorAll<HTMLElement>(place.card)) : [];
  if (page) page.scrollTop = place.top;
  else window.scrollTo(0, place.top);
  const found = [all[place.nth], ...all].find((el) => el && inSight(el));
  let target = found && (found.matches(".item") ? found.querySelector<HTMLElement>(".card") : found);
  // it went elsewhere (a disc watched for a while is in Continue, at the top): the page stays, on a card in sight
  if (!target && place.card && place.card !== ROWS) target = Array.from(root.querySelectorAll<HTMLElement>(".item .card")).find(inSight);
  target?.focus({ preventScroll: true });
  return !!target;
}
