// The page of a genre, of a person (as a disc's page: their photo, their facts, links to IMDb and TMDB and their
// biography, from TMDB), or of an artist (the same from MusicBrainz and Wikipedia): the discs of the library with it,
// or with them (an artist's CDs, by the name on them), below. It opens over the library (or a disc's page) as a step in the history, like a disc's page.
import { Fragment } from "preact";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import type { ArtistAnswer, Disc, PersonAnswer } from "../shared/types";
import { api } from "../shared/api";
import { here, placeOf, restorePlace } from "../shared/place";
import { pageTitle } from "../shared/pageTitle";
import { currentLang, has, t, tn } from "../shared/i18n";
import { DiscItem } from "./Cards";
import type { DiscActions } from "./Cards";
import { discTags } from "./catalog";
import { Face } from "./DiscPage";
import { albumsOf, decadeAlbums, decadeName, yearsText } from "./music";
import type { MixBy } from "../shared/types";
import { Icon } from "../shared/icons";

interface Props {
  genre?: string;
  person?: number;
  artist?: string;
  decade?: string;
  discs: Disc[];
  aliases: Record<string, string>;
  actions: DiscActions;
  onClose(): void;
}

/** "25 de abril de 1940" from "1940-04-25", in the page's language. */
export function dateText(iso: string | null | undefined): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || "";
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(currentLang(), { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

/** Whole years from one date to another (or today). */
export function yearsBetween(from: string, to?: string | null): number {
  const a = new Date(from + "T00:00:00Z");
  const b = to ? new Date(to + "T00:00:00Z") : new Date();
  let n = b.getUTCFullYear() - a.getUTCFullYear();
  if (b.getUTCMonth() < a.getUTCMonth() || (b.getUTCMonth() === a.getUTCMonth() && b.getUTCDate() < a.getUTCDate())) n--;
  return n;
}

/** The keys of a page of cards: Escape or Back closes; the arrows go along the cards (a TV remote), up from the first
 * row to the way back. */
export function pageKeys(e: KeyboardEvent, page: HTMLElement | null, back: HTMLElement | null, onClose: () => void): void {
  if (e.key === "Escape" || (e.key === "Backspace" && !(e.target as HTMLElement).closest("input, textarea, select"))) {
    e.preventDefault();
    e.stopPropagation();
    onClose();
    return;
  }
  const cards = Array.from(page?.querySelectorAll<HTMLElement>(".card") || []);
  const i = cards.indexOf(document.activeElement as HTMLElement);
  if (i === -1 || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
  e.preventDefault();
  e.stopPropagation();
  if (e.key === "ArrowLeft") cards[i - 1]?.focus();
  else if (e.key === "ArrowRight") cards[i + 1]?.focus();
  else {
    const here = cards[i].getBoundingClientRect();
    const row = cards.filter((c) => {
      const r = c.getBoundingClientRect();
      return e.key === "ArrowDown" ? r.top > here.top + 4 : r.top < here.top - 4;
    });
    if (!row.length) {
      if (e.key === "ArrowUp") back?.focus();
      return;
    }
    const top = e.key === "ArrowDown" ? Math.min(...row.map((c) => c.getBoundingClientRect().top)) : Math.max(...row.map((c) => c.getBoundingClientRect().top));
    const near = row.filter((c) => Math.abs(c.getBoundingClientRect().top - top) < 4)
      .sort((a, b) => Math.abs(a.getBoundingClientRect().left - here.left) - Math.abs(b.getBoundingClientRect().left - here.left));
    near[0]?.focus();
    near[0]?.scrollIntoView({ block: "nearest" });
  }
}

/** Mix (the tracks shuffled) and Radio (from there to the CDs alike) of an artist, a genre or a decade. */
function MixButtons({ by, value, actions }: { by: MixBy; value: string; actions: DiscActions }) {
  return (
    <p class="bp-mix">
      <button type="button" class="primary" title={t("mix.playTip")} onClick={() => actions.playMix(by, value, false)}>
        <Icon name="shuffle" />
        {t("mix.play")}
      </button>
      <button type="button" title={t("mix.radioTip")} onClick={() => actions.playMix(by, value, true)}>
        <Icon name="radio" />
        {t("mix.radio")}
      </button>
    </p>
  );
}

export function BrowsePage({ genre, person, artist, decade, discs, aliases, actions, onClose }: Props) {
  const [who, setWho] = useState<PersonAnswer | null>(null);
  const [art, setArt] = useState<ArtistAnswer | null>(null);
  const [failed, setFailed] = useState(false);
  const [wholeBio, setWholeBio] = useState(false);
  const pageRef = useRef<HTMLDivElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (person === undefined) return;
    api<PersonAnswer>("/api/person/" + person).then(setWho, () => setFailed(true));
  }, [person]);
  useEffect(() => {
    if (artist === undefined) return;
    api<ArtistAnswer>("/api/artist?name=" + encodeURIComponent(artist)).then(setArt, () => setFailed(true));
  }, [artist]);

  const list = genre !== undefined
    ? discs.filter((d) => discTags(aliases, d).includes(genre))
    : artist !== undefined ? albumsOf(discs, artist)
    : decade !== undefined ? decadeAlbums(discs, decade)
    : who ? who.discs.map((x) => discs.find((d) => d.id === x.id)).filter((d): d is Disc => !!d) : [];

  // the first disc once there is one (or the page where it was left), else the way back
  const focused = useRef(false);
  const place = useMemo(() => placeOf(here()), []);
  useLayoutEffect(() => { // before it shows, not to flash its top
    if (focused.current) return;
    const first = pageRef.current?.querySelector<HTMLElement>(".card");
    if (first) {
      focused.current = true;
      if (place && restorePlace(pageRef.current, place)) return;
      first.focus({ preventScroll: true }); // the person's details stay in sight
    } else if (genre !== undefined || artist !== undefined || decade !== undefined || who || failed) {
      backRef.current?.focus();
      focused.current = true;
    }
  }, [list.length, who, failed]);
  // an artist's details come after their albums and push them down
  useLayoutEffect(() => {
    if (art && place) restorePlace(pageRef.current, place);
  }, [art]);

  const onKey = (e: KeyboardEvent) => pageKeys(e, pageRef.current, backRef.current, onClose);

  const facts: [string, string][] = [];
  if (who?.birthday) {
    facts.push([t("bp.birth"), who.deathday ? dateText(who.birthday) : t("bp.age", { date: dateText(who.birthday), age: yearsBetween(who.birthday) })]);
  }
  if (who?.deathday) {
    facts.push([t("bp.death"), who.birthday ? t("bp.ageAtDeath", { date: dateText(who.deathday), age: yearsBetween(who.birthday, who.deathday) }) : dateText(who.deathday)]);
  }
  if (who?.place_of_birth) facts.push([t("bp.birthplace"), who.place_of_birth]);
  const dept = who?.department ? (has("bp.dept." + who.department) ? t(("bp.dept." + who.department) as "bp.dept.Acting") : who.department) : "";
  const bio = (who?.biography || "").split(/\n+/).filter(Boolean);
  const long = bio.join(" ").length > 700;
  const title = genre !== undefined ? genre : who ? who.name : "";
  useEffect(() => { if (who) pageTitle(who.name); }, [who]);
  const back = (
    <button type="button" ref={backRef} class="dp-back icon" title={t("dp.back")} aria-label={t("dp.back")} onClick={onClose}>
      <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M20 11H7.8l5.6-5.6L12 4l-8 8 8 8 1.4-1.4L7.8 13H20z" /></svg>
    </button>
  );
  const shelf = (genre !== undefined || who) && (
    <section class="group bp-discs">
      <h2>{t("bp.inLibrary")}<span class="count">{String(list.length)}</span></h2>
      {list.length > 0
        ? <div class="cards" role="list">{list.map((d) => <DiscItem key={d.id} d={d} aliases={aliases} actions={actions} />)}</div>
        : <p class="muted">{t("bp.none")}</p>}
    </section>
  );

  if (artist !== undefined) {
    const kind = art?.type && has("ar.type." + art.type) ? t(("ar.type." + art.type) as "ar.type.Group") : "";
    const person = art?.type === "Person" || art?.type === "Character";
    const lines: [string, string][] = [];
    if (art) {
      const full = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) ? dateText(s) : s.slice(0, 4);
      if (person && art.begin) lines.push([t("bp.birth"), full(art.begin) + (art.begin_area ? " · " + art.begin_area : "")]);
      if (person && art.end) lines.push([t("bp.death"), full(art.end)]);
      if (!person && art.begin) lines.push([t("ar.active"), yearsText(art.begin, art.end, art.ended)]);
      if (art.area) lines.push([t("ar.from"), art.area]);
      if (art.genres.length) lines.push([t("ed.genres"), art.genres.join(", ")]);
    }
    const about = (art?.about || "").split(/\n+/).filter(Boolean);
    const longAbout = about.join(" ").length > 700;
    return (
      <div class={"dp browse bp-person-page bp-artist-page" + (art?.photo ? " has-backdrop" : "")} ref={pageRef} role="dialog"
        aria-labelledby="bp-title" onKeyDown={onKey}>
        <div class="dp-hero">{art?.photo && <div class="dp-blur" style={{ backgroundImage: "url(" + JSON.stringify(art.photo) + ")" }} />}</div>
        {back}
        <div class="dp-body">
          <div class="dp-cover fill bp-photo">
            <Face photo={art?.photo || null} name={artist} lazy={false} />
          </div>
          <div class="dp-main">
            <h1 id="bp-title">{artist}</h1>
            {(kind || art?.disambiguation) && <p class="dp-facts">{kind && <span>{kind}</span>}{art?.disambiguation && <span>{art.disambiguation}</span>}</p>}
            {lines.length > 0 && <dl class="bp-facts">{lines.map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd>{v}</dd></Fragment>)}</dl>}
            {art?.mbid && (
              <p class="bp-links">
                <a href={"https://musicbrainz.org/artist/" + encodeURIComponent(art.mbid)} target="_blank" rel="noopener noreferrer">MusicBrainz</a>
                {art.about_url && <a href={art.about_url} target="_blank" rel="noopener noreferrer">Wikipedia</a>}
              </p>
            )}
            {list.length > 0 && <MixButtons by="artist" value={artist} actions={actions} />}
            {about.length > 0 && (
              <div class={"bp-bio" + (longAbout && !wholeBio ? " clamped" : "")}>
                {about.map((para, i) => <p key={i}>{para}</p>)}
              </div>
            )}
            {longAbout && <button type="button" class="bp-more" onClick={() => setWholeBio(!wholeBio)}>{t(wholeBio ? "bp.less" : "bp.more")}</button>}
          </div>
        </div>
        <div class="bp-below">
          <section class="group bp-discs">
            <h2>{t("ar.albums")}<span class="count">{String(list.length)}</span></h2>
            {list.length > 0
              ? <div class="cards" role="list">{list.map((d) => <DiscItem key={d.id} d={d} aliases={aliases} actions={actions} />)}</div>
              : <p class="muted">{t("bp.none")}</p>}
          </section>
          {art?.mbid && <p class="muted small bp-credit">{tn("ar.albumCount", list.length)} · MusicBrainz{art.about ? " · Wikipedia" : ""}</p>}
        </div>
      </div>
    );
  }

  if (decade !== undefined) {
    return (
      <div class="dp browse" ref={pageRef} role="dialog" aria-labelledby="bp-title" onKeyDown={onKey}>
        {back}
        <div class="bp-body">
          <h1 id="bp-title" class="bp-genre">{decadeName(decade)}</h1>
          {list.length > 0 && <MixButtons by="year" value={decade} actions={actions} />}
          <section class="group bp-discs">
            <h2>{t("ar.albums")}<span class="count">{String(list.length)}</span></h2>
            {list.length > 0
              ? <div class="cards" role="list">{list.map((d) => <DiscItem key={d.id} d={d} aliases={aliases} actions={actions} />)}</div>
              : <p class="muted">{t("bp.none")}</p>}
          </section>
        </div>
      </div>
    );
  }

  if (genre !== undefined) {
    return (
      <div class="dp browse" ref={pageRef} role="dialog" aria-labelledby="bp-title" onKeyDown={onKey}>
        {back}
        <div class="bp-body">
          <h1 id="bp-title" class="bp-genre">{genre}</h1>
          {list.some((d) => d.kind === "cd") && <MixButtons by="genre" value={genre} actions={actions} />}
          {shelf}
        </div>
      </div>
    );
  }

  return (
    <div class={"dp browse bp-person-page" + (who?.photo ? " has-backdrop" : "")} ref={pageRef} role="dialog"
      aria-labelledby="bp-title" onKeyDown={onKey}>
      <div class="dp-hero">{who?.photo && <div class="dp-blur" style={{ backgroundImage: "url(" + JSON.stringify(who.photo) + ")" }} />}</div>
      {back}
      <div class="dp-body">
        <div class="dp-cover fill bp-photo">
          {who && <Face photo={who.photo} name={who.name} lazy={false} />}
        </div>
        <div class="dp-main">
          <h1 id="bp-title">{title || (failed ? t("bp.personFailed") : t("loading"))}</h1>
          {dept && <p class="dp-facts"><span>{dept}</span></p>}
          {facts.length > 0 && <dl class="bp-facts">{facts.map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd>{v}</dd></Fragment>)}</dl>}
          {who && (
            <p class="bp-links">
              {who.imdb_id && <a href={"https://www.imdb.com/name/" + encodeURIComponent(who.imdb_id)} target="_blank" rel="noopener noreferrer">IMDb</a>}
              <a href={"https://www.themoviedb.org/person/" + who.id} target="_blank" rel="noopener noreferrer">TMDB</a>
            </p>
          )}
          {bio.length > 0 && (
            <div class={"bp-bio" + (long && !wholeBio ? " clamped" : "")}>
              {bio.map((para, i) => <p key={i}>{para}</p>)}
            </div>
          )}
          {long && <button type="button" class="bp-more" onClick={() => setWholeBio(!wholeBio)}>{t(wholeBio ? "bp.less" : "bp.more")}</button>}
        </div>
      </div>
      <div class="bp-below">
        {shelf}
        {who && <p class="muted small bp-credit">{tn("bp.discs", list.length)} · TMDB</p>}
      </div>
    </div>
  );
}
