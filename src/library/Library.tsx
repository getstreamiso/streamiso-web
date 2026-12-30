// The library page: a tab for the favorites and one for each library, the discs as cards with a menu each, and
// the windows (the editor). A season's card opens its discs right after it.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import type { Disc, LibraryAnswer, PlaylistItem, PlaylistItemRef } from "../shared/types";
import { api, errorText, json } from "../shared/api";
import { hideAppSplash } from "../shared/appSplash";
import type { SplashDisc } from "../shared/DiscSplash";
import { DiscSplash, handSplash } from "../shared/DiscSplash";
import { focusQuietly } from "../shared/format";
import { t, tParts } from "../shared/i18n";
import type { IconName } from "../shared/icons";
import { Icon, libraryIcon } from "../shared/icons";
import type { DiscActions } from "./Cards";
import { DiscItem, discMenu, GroupItem } from "./Cards";
import type { Item, Prefs, SortKey, Tab } from "./catalog";
import { collectionsOf, discCount, inOrder, isGroup, layout, LETTERS, letterTargets, shelfOf } from "./catalog";
import { DiscPage } from "./DiscPage";
import { BrowsePage } from "./BrowsePage";
import { CollectionCard, CollectionEditor, CollectionPage, CollectionsPage, NewCollection } from "./Collections";

/** What shows over the library, a step in the history each: a disc's page, a genre's, a person's, an artist's. */
type Layer = { disc: string } | { genre: string } | { person: number } | { artist: string } | { decade: string } | { playlist: number }
  | { collection: string } | { collections: true };
import { albumsOf, decadeName } from "./music";
import { Editor } from "./Editor";
import { Header } from "./Header";
import type { TabEntry } from "./Header";
import type { MenuEntry, OpenMenu } from "./Menu";
import { Shelf } from "./Shelf";
import { Menu } from "./Menu";
import { focusCard, focusGroup, move } from "./navigation";
import { loadPrefs, markPlaying, savePrefs, stopIfWeStartedIt } from "./prefs";
import type { Places } from "./unfold";
import { fold, places, settle } from "./unfold";
import { returnHere } from "../shared/returnTo";
import { freshPlace, here, keepPlace, openedFrom, placeOf, restorePlace } from "../shared/place";
import { pageTitle } from "../shared/pageTitle";
import type { Me } from "../shared/session";
import { useSessions, WatchingNow } from "./WatchingNow";
import { RemoteBar } from "./RemoteBar";
import { PlaylistPage, PlaylistsTab } from "./PlaylistPages";
import { playlists } from "./playlists";

interface Data {
  discs: Disc[];
  genres: string[];
  aliases: Record<string, string>;
  folders: string[];
  libraries: LibraryAnswer["libraries"];
  tmdb: boolean;
  musicbrainz: boolean;
  because: LibraryAnswer["because"];
}

const EVERYTHING = "all";
const FAVORITES = "favorites";
const PLAYLISTS = "playlists";
const LIBRARY = "library=";

const LAST_TAB = "streamisoTab";

/** What an address shows, each page having its own so it can be kept as a bookmark: /all, /favorites, /library/<name>,
 * /disc/<id>, /genre/<tag>, /person/<id>, /artist/<name>, /decade/<1990s>, /collections, /collection/<key>, and ?q= for
 * a search. */
interface Route {
  tab: string | null; // a tab's key, or null for the plain address (the tab chosen last)
  layer: Layer | null;
  q: string;
}

function parseRoute(address = here()): Route {
  const at = new URL(address, window.location.origin);
  const parts = at.pathname.split("/").filter(Boolean).map((p) => {
    try {
      return decodeURIComponent(p);
    } catch {
      return p;
    }
  });
  const q = at.searchParams.get("q") || "";
  const [kind, value] = parts;
  if (kind === "all") return { tab: EVERYTHING, layer: null, q };
  if (kind === "favorites") return { tab: FAVORITES, layer: null, q };
  if (kind === "playlists") return { tab: PLAYLISTS, layer: null, q };
  if (kind === "playlist" && Number(value) > 0) return { tab: PLAYLISTS, layer: { playlist: Number(value) }, q };
  if (kind === "library" && value) return { tab: LIBRARY + value, layer: null, q };
  if (kind === "disc" && value) return { tab: null, layer: { disc: value }, q };
  if (kind === "genre" && value) return { tab: null, layer: { genre: value }, q };
  if (kind === "person" && Number(value) > 0) return { tab: null, layer: { person: Number(value) }, q };
  if (kind === "artist" && value) return { tab: null, layer: { artist: value }, q };
  if (kind === "decade" && /^\d{3}0s$/.test(value || "")) return { tab: null, layer: { decade: value }, q };
  if (kind === "collections") return { tab: null, layer: { collections: true }, q };
  if (kind === "collection" && value) return { tab: null, layer: { collection: value }, q };
  return { tab: null, layer: null, q };
}

function tabPath(key: string): string {
  if (key === EVERYTHING) return "/all";
  if (key === PLAYLISTS) return "/playlists";
  return key === FAVORITES ? "/favorites" : "/library/" + encodeURIComponent(key.slice(LIBRARY.length));
}

function layerPath(l: Layer): string {
  if ("disc" in l) return "/disc/" + encodeURIComponent(l.disc);
  if ("genre" in l) return "/genre/" + encodeURIComponent(l.genre);
  if ("playlist" in l) return "/playlist/" + l.playlist;
  if ("artist" in l) return "/artist/" + encodeURIComponent(l.artist);
  if ("decade" in l) return "/decade/" + l.decade;
  if ("collections" in l) return "/collections";
  if ("collection" in l) return "/collection/" + encodeURIComponent(l.collection);
  return "/person/" + l.person;
}

function withQuery(path: string, q: string): string {
  return q.trim() ? path + "?q=" + encodeURIComponent(q) : path;
}

/** The tab chosen last, for the plain address (where the player goes back to). */
function lastTab(): string {
  try {
    return localStorage.getItem(LAST_TAB) || "";
  } catch {
    return "";
  }
}


/** What the splash of a disc that opens shows. */
function splashOf(d: Disc): SplashDisc {
  return {
    name: d.title, kind: d.kind, cover: "/api/cover/" + d.id + "?v=" + d.cover_v,
    year: d.year, season: d.season, disc: d.disc, coverFill: d.cover_fill, backdrop: d.backdrop, logo: d.logo,
  };
}

/** The fewest cards that bring the A to Z bar. */
const LETTER_BAR_MIN = 12;

function sectionKey(sec: { progress: boolean; next?: boolean; genre?: string; because?: string; items: Item[] }): string {
  if (sec.next) return "next";
  if (sec.because) return "because:" + sec.because;
  if (sec.genre) return "genre:" + sec.genre;
  return sec.progress ? "progress" : "kind:" + shelfOf(isGroup(sec.items[0]) ? sec.items[0].discs[0] : sec.items[0]);
}

function tabOf(key: string): Tab {
  if (key === EVERYTHING) return { everything: true };
  return key === FAVORITES ? { favorites: true } : { library: key.slice(LIBRARY.length) };
}

// The button that shows or hides the watched discs: an eye, struck through while they are hidden.
const EYE = "M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z";
const EYE_OFF = "M12 7c2.76 0 5 2.24 5 5 0 .65-.13 1.26-.36 1.83l2.92 2.92c1.51-1.26 2.7-2.89 3.43-4.75-1.73-4.39-6-7.5-11-7.5-1.4 0-2.74.25-3.98.7l2.16 2.16C10.74 7.13 11.35 7 12 7zM2 4.27l2.28 2.28.46.46C3.08 8.3 1.78 10.02 1 12c1.73 4.39 6 7.5 11 7.5 1.55 0 3.03-.3 4.38-.84l.42.42L19.73 22 21 20.73 3.27 3 2 4.27zM7.53 9.8l1.55 1.55c-.05.21-.08.43-.08.65 0 1.66 1.34 3 3 3 .22 0 .44-.03.65-.08l1.55 1.55c-.67.33-1.41.53-2.2.53-2.76 0-5-2.24-5-5 0-.79.2-1.53.53-2.2zm4.31-.78l3.15 3.15.02-.16c0-1.66-1.34-3-3-3l-.17.01z";

const SORTS: SortKey[] = ["title", "year-desc", "year-asc", "added", "series"];
const SORT_LABEL: Record<SortKey, "sort.title" | "sort.yearDesc" | "sort.yearAsc" | "sort.added" | "sort.series"> = {
  title: "sort.title", "year-desc": "sort.yearDesc", "year-asc": "sort.yearAsc", added: "sort.added", series: "sort.series",
};

declare global {
  interface Window {
    /** Added by the Android app to its WebView. */
    StreamIsoAndroid?: { changeServer?: () => void };
  }
}

export function Library({ me }: { me: Me }) {
  const { sessions, reload: reloadSessions } = useSessions();
  const [data, setData] = useState<Data | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [prefs, setPrefs] = useState<Prefs>(loadPrefs);
  const start = useMemo(() => parseRoute(), []);
  const [filter, setFilter] = useState(start.q);
  const [searchOpen, setSearchOpen] = useState(!!start.q);
  const [tabKey, setTabKey] = useState(() => start.tab || lastTab());
  const [creating, setCreating] = useState(false); // the editor of a new collection
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null); // the season whose discs show after its card
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [opening, setOpening] = useState<Disc | null>(null); // its splash screen shows
  const [layer, setLayer] = useState<Layer | null>(start.layer); // the page open over the library
  const [rescanning, setRescanning] = useState(false);
  const [toast, setToast] = useState("");
  const [tabVersion, setTabVersion] = useState(0); // the Playlists tab loads them again after a change

  const gridRef = useRef<HTMLDivElement>(null);
  const filterRef = useRef<HTMLInputElement>(null);
  const unfolding = useRef<{ before: Places; group: string | null } | null>(null);
  const folding = useRef(false);
  const renamed = useRef(""); // the key a collection had before its page renamed it: its page goes on with the new one
  const firstLoad = useRef(true);
  // after the next render: what gets the focus
  const focusNext = useRef<{ id?: string; group?: string; inGroup?: string } | null>(null);

  // the library goes back to where it was left: after a page over it closes, or on the way back from the player
  const comingBack = useRef(!start.layer);

  const discs = data ? data.discs : [];
  const aliases = data ? data.aliases : {};
  const editing = editingId ? discs.find((d) => d.id === editingId) || null : null;
  const page = layer && "disc" in layer ? discs.find((d) => d.id === layer.disc) || null : null;
  const collections = useMemo(() => collectionsOf(discs), [data]);
  const collectionPage = layer && "collection" in layer ? collections.find((c) => c.key === layer.collection) || null : null;
  // the other films of the open disc's collection, for its page
  const collectionOf = (d: Disc): Disc[] =>
    d.collection ? inOrder(discs.filter((o) => o.id !== d.id && o.collection && o.collection.key === d.collection!.key)) : [];

  async function load(): Promise<void> {
    try {
      const res = await api<LibraryAnswer>("/api/discs");
      setLoadFailed(false);
      setData({
        discs: res.discs, genres: res.genres, aliases: res.genre_aliases || {}, folders: res.folders || [],
        libraries: res.libraries || [], tmdb: !!res.tmdb, musicbrainz: !!res.musicbrainz, because: res.because || [],
      });
      hideAppSplash();
    } catch {
      setLoadFailed(true);
      hideAppSplash();
    }
  }

  useEffect(() => {
    stopIfWeStartedIt();
    load();
    // When returning through the browser's history the page can reappear without reloading.
    const onShow = () => {
      setOpening(null);
      stopIfWeStartedIt();
    };
    // A page over the library is a step in the history: Back (the browser's, a TV remote's) closes it.
    const onPop = () => {
      const route = parseRoute();
      if (route.tab) setTabKey(route.tab);
      setFilter(route.q);
      if (route.q) setSearchOpen(true);
      if (!route.layer) comingBack.current = true;
      setLayer((open) => {
        if (open && "disc" in open && !route.layer) focusNext.current = { id: open.disc };
        if (open && "collection" in open && !route.layer) focusNext.current = { group: "collection:" + open.collection };
        return route.layer;
      });
    };
    window.addEventListener("pageshow", onShow);
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("pageshow", onShow);
      window.removeEventListener("popstate", onPop);
    };
  }, []);

  // The tabs: everything (with more than one library), the favorites, then the libraries in the order of the
  // settings. One that is gone (renamed, removed) gives way to the first library.
  const everything: TabEntry[] = data && data.libraries.length > 1 ? [{ key: EVERYTHING, label: t("tabs.all"), icon: "apps" }] : [];
  const tabs: TabEntry[] = everything.concat([{ key: FAVORITES, label: t("tabs.favorites"), icon: "heart" as IconName },
    { key: PLAYLISTS, label: t("pls.tab"), icon: "playlist" as IconName }],
    (data ? data.libraries : []).map((l) => ({ key: LIBRARY + l.name, label: l.name, icon: libraryIcon(l) })));
  const fallback = (tabs.find((x) => x.key.indexOf(LIBRARY) === 0) || { key: FAVORITES }).key;
  const activeKey = tabs.some((x) => x.key === tabKey) ? tabKey : fallback;
  const onPlaylists = activeKey === PLAYLISTS;
  const tab = tabOf(onPlaylists ? FAVORITES : activeKey);
  const tabLabel = (tabs.find((x) => x.key === activeKey) || tabs[0]).label;

  // The plain address, or a tab that is gone, takes the address of the tab shown, once the tabs are known.
  useEffect(() => {
    if (data && !layer && window.location.pathname !== tabPath(activeKey)) {
      history.replaceState(null, "", withQuery(tabPath(activeKey), filter));
    }
  }, [data]);

  // The browser tab's title: the page open, else the tab (a person's page names its person once it has loaded it).
  useEffect(() => {
    if (layer && ("person" in layer || "playlist" in layer)) return;
    if (layer && "artist" in layer) pageTitle(layer.artist);
    else if (layer && "decade" in layer) pageTitle(decadeName(layer.decade));
    else if (layer && "genre" in layer) pageTitle(aliases[layer.genre] || layer.genre);
    else if (layer && "collections" in layer) pageTitle(t("section.collections"));
    else if (layer && "collection" in layer) pageTitle(collectionPage ? collectionPage.name : "");
    else if (layer && "disc" in layer) pageTitle(page ? page.title : "");
    else if (data) pageTitle(filter.trim() ? t("search.results", { text: filter.trim() }) : tabLabel);
  }, [layer, page, data, activeKey, filter]);

  function chooseTab(key: string) {
    setTabKey(key);
    comingBack.current = false;
    setLayer(null); // a page open under the bar gives way to the tab
    history.replaceState(null, "", withQuery(tabPath(key), filter));
    try {
      localStorage.setItem(LAST_TAB, key);
    } catch {
      /* the address keeps it anyway */
    }
    window.scrollTo(0, 0);
  }

  // A search typed while a page is open shows the library's results: the page gives way.
  function search(text: string) {
    if (text && layer) setLayer(null);
    if (text || !layer) history.replaceState(null, "", withQuery(tabPath(activeKey), text));
    setFilter(text);
  }

  function changePrefs(change: Partial<Prefs>) {
    setPrefs((p) => {
      const next = { ...p, ...change };
      savePrefs(next);
      return next;
    });
  }

  // ------------------------------------------------------------------ what is shown
  const searching = filter.trim() !== "";
  const view = useMemo(() => layout(discs, tab, prefs, filter, aliases, data ? data.because : []), [data, activeKey, prefs, filter, aliases]);
  const showPlaylists = onPlaylists && !searching;
  // The A to Z bar, sorted by title with enough cards to need it: each letter jumps to the first card of the
  // DVDs and CDs (not of Continue or Next up) that sorts under it.
  const kindSections = view.sections.filter((s) => !s.progress && !s.next && !s.genre && !s.because);
  const letters = useMemo(() => letterTargets(kindSections), [view]);
  const letterBar = !!data && !searching && !showPlaylists && prefs.sort === "title" &&
    kindSections.reduce((n, s) => n + s.items.length, 0) >= LETTER_BAR_MIN;
  function jumpTo(l: string) {
    const it = letters[l];
    if (!it) return;
    const sec = kindSections.find((s) => s.items.indexOf(it) !== -1);
    const box = sec && gridRef.current?.querySelector('[data-section="' + sectionKey(sec) + '"]');
    const sel = isGroup(it) ? '[data-group="' + it.key.replace(/["\\]/g, "\\$&") + '"]' : '[data-id="' + it.id + '"]';
    const card = box?.querySelector<HTMLElement>(sel + " .card");
    if (!card) return;
    card.scrollIntoView({ block: "center", behavior: "smooth" });
    focusQuietly(card);
  }
  const expandedShown = !!expanded && view.sections.some((sec) => sec.items.some((it) => isGroup(it) && it.key === expanded));

  // A season no longer shown (filtered out, its discs edited away, another tab) closes.
  useEffect(() => {
    if (expanded && !expandedShown) setExpanded(null);
  }, [expanded, expandedShown]);

  // Right after a season opens or closes, the cards slide from where they were.
  useLayoutEffect(() => {
    const u = unfolding.current;
    unfolding.current = null;
    if (u) settle(gridRef.current, u.before, u.group);
  }, [expanded]);

  // While a window is open, only it scrolls: the page behind would add a second scroll bar.
  useEffect(() => {
    document.documentElement.classList.toggle("modal-open", !!editing || pickerOpen || creating || !!layer);
    document.documentElement.classList.toggle("layer-open", !!layer);
  }, [editing, pickerOpen, creating, layer]);

  // A page whose disc (or collection) is gone (removed, renamed away) closes.
  useEffect(() => {
    if (data && layer && (("disc" in layer && !page) || ("collection" in layer && !collectionPage && renamed.current !== layer.collection))) closePage();
  }, [data, layer, page, collectionPage]);

  useEffect(() => {
    if (data && !layer && comingBack.current) {
      const place = placeOf(here());
      if (place?.open && place.open !== expanded && firstLoad.current && view.sections.some((sec) => sec.items.some((it) => isGroup(it) && it.key === place.open))) {
        setExpanded(place.open); // its discs show first: this runs again
        return;
      }
      comingBack.current = false;
      if (place) {
        if (restorePlace(null, place)) focusNext.current = null;
        firstLoad.current = false;
      }
    }
    const f = focusNext.current;
    if (f) {
      focusNext.current = null;
      if (f.inGroup) {
        const first = gridRef.current?.querySelector<HTMLElement>('.item[data-in-group="' + f.inGroup.replace(/["\\]/g, "\\$&") + '"] .card');
        if (first) {
          focusQuietly(first);
          // once they are out of its card, the season's discs come into view if they open below it
          setTimeout(() => first.scrollIntoView({ block: "nearest", behavior: "smooth" }), 450);
        }
      } else if (f.group) {
        focusGroup(gridRef.current, f.group);
      } else if (f.id) {
        focusCard(gridRef.current, f.id);
      }
    }
    if (data && firstLoad.current) {
      firstLoad.current = false;
      if (!editing && !layer) gridRef.current?.querySelector<HTMLElement>(".card")?.focus();
    }
  });

  // ------------------------------------------------------------------ actions
  function updateDisc(id: string, change: Partial<Disc>) {
    setData((dt) => dt && { ...dt, discs: dt.discs.map((d) => (d.id === id ? { ...d, ...change } : d)) });
  }

  const actions: DiscActions = {
    open(d) {
      push({ disc: d.id });
    },
    openGenre(tag) {
      push({ genre: tag });
    },
    openPerson(id) {
      push({ person: id });
    },
    openArtist(name) {
      push({ artist: name });
    },
    openDecade(decade) {
      push({ decade });
    },
    playMix(by, value, radio) {
      returnHere(expanded);
      api<{ player_url: string; session: string }>("/api/mix/play", json("POST", { by, value, radio })).then((res) => {
        markPlaying(res.session);
        window.location.href = res.player_url;
      }, (err) => alert(errorText(err, t("playFailed"))));
    },
    play(d, resume, start, together) {
      setOpening(d);
      returnHere(expanded);
      api<{ player_url: string; session: string }>("/api/play/" + d.id, json("POST", { resume: !!resume && !start, ...start, ...(together ? { together: true } : {}) })).then((res) => {
        markPlaying(res.session);
        handSplash(splashOf(d));
        // Give VLC a moment to start before opening the stream.
        setTimeout(() => { window.location.href = res.player_url; }, 1200);
      }, (err) => {
        setOpening(null);
        alert(errorText(err, t("playFailed")));
      });
    },
    toggleWatched(d) {
      const want = !d.watched;
      updateDisc(d.id, { watched: want });
      api("/api/disc/" + d.id + "/watched", json("POST", { watched: want })).then(null, () => {
        updateDisc(d.id, { watched: !want });
        alert(t("saveFailedRetry"));
      });
    },
    toggleFavorite(d) {
      const want = !d.favorite;
      updateDisc(d.id, { favorite: want });
      api("/api/disc/" + d.id + "/favorite", json("POST", { favorite: want })).then(null, () => {
        updateDisc(d.id, { favorite: !want });
        alert(t("saveFailedRetry"));
      });
    },
    edit: me.can_edit ? (d) => setEditingId(d.id) : null,
    menu(d, anchor, inProgress, back) {
      setMenu({ anchor, back, heading: d.title, entries: discMenu(d, actions, inProgress) });
    },
    addToPlaylist(item, anchor, name) {
      playlists.list().then((list) => {
        const add = (id: number, title: string) => () => {
          playlists.add(id, item).then(() => flash(t("pls.added", { name: title })), (err) => alert(errorText(err, t("pls.addFailed"))));
        };
        const entries: MenuEntry[] = list.map((p) => ({ label: p.name, icon: "playlist" as IconName, run: add(p.id, p.name) }));
        entries.push({
          label: t("pls.new"), icon: "playlistAdd", divided: list.length > 0, run: () => {
            newPlaylist([item]).then((id) => { if (id) flash(t("pls.added", { name: lastNamed.current })); });
          },
        });
        setMenu({ anchor, heading: name, entries });
      }, (err) => alert(errorText(err, t("pls.loadFailed"))));
    },
    // Forgets where the disc was left: it leaves "Continue watching" and next time starts over.
    forgetResume(d) {
      updateDisc(d.id, { resume: null });
      api("/api/disc/" + d.id + "/resume/clear", { method: "POST" }).then(load, load);
    },
  };

  // A new playlist, named by the user (with the items given): its id, or null when it was not made.
  const lastNamed = useRef("");
  async function newPlaylist(items: PlaylistItemRef[] = []): Promise<number | null> {
    const name = prompt(t("pls.newName"));
    if (name === null || !name.trim()) return null;
    try {
      const p = await playlists.create(name, items);
      lastNamed.current = p.name;
      setTabVersion((v) => v + 1);
      return p.id;
    } catch (err) {
      alert(errorText(err, t("pls.addFailed")));
      return null;
    }
  }

  const toastTimer = useRef(0);
  function flash(text: string) {
    setToast(text);
    clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 2500);
  }

  // Plays a playlist from its item from, as a disc plays: its disc's splash while it opens.
  function playPlaylist(id: number, from: number, item: PlaylistItem) {
    const d = discs.find((x) => x.id === item.disc);
    if (d) setOpening(d);
    returnHere();
    api<{ player_url: string; session: string }>("/api/playlists/" + id + "/play", json("POST", { from })).then((res) => {
      markPlaying(res.session);
      if (d) handSplash(splashOf(d));
      setTimeout(() => { window.location.href = res.player_url; }, 1200);
    }, (err) => {
      setOpening(null);
      alert(errorText(err, t("playFailed")));
    });
  }

  function push(next: Layer) {
    keepPlace(expanded);
    freshPlace(layerPath(next));
    history.pushState({ pushed: true }, "", layerPath(next));
    setLayer(next);
  }

  const openCollection = (key: string) => push({ collection: key });

  // A collection just made: its page opens.
  async function collectionMade(key: string) {
    renamed.current = key; // it is not among the discs yet: the page waits for them
    openCollection(key);
    await load();
  }

  // A collection edited in its page: the page goes on with its new key, or closes when it is no more.
  async function collectionSaved(old: string, key: string) {
    renamed.current = key && key !== old ? old : "";
    await load();
    if (!key || key === old) return;
    history.replaceState(history.state, "", layerPath({ collection: key }));
    setLayer({ collection: key });
  }

  // Back to what was under the page; a page opened from its address has nothing under it: its tab shows.
  function closePage() {
    if (history.state && history.state.pushed) {
      history.back(); // popstate closes it
    } else {
      // back from the player, the page it was opened from is no step of the history any more
      const to = openedFrom(here());
      const route = to ? parseRoute(to) : null;
      history.replaceState(null, "", to || withQuery(tabPath(activeKey), filter));
      if (route?.tab) setTabKey(route.tab);
      if (route) setFilter(route.q);
      comingBack.current = !route?.layer;
      setLayer(route ? route.layer : null);
    }
  }

  // A season's card opens its discs right after it, or closes them; another season open closes first.
  async function toggleSeason(key: string) {
    if (folding.current) return;
    const open = expanded;
    if (open) {
      folding.current = true;
      await fold(gridRef.current, open);
      folding.current = false;
    }
    const next = open === key ? null : key;
    unfolding.current = { before: places(gridRef.current), group: next };
    focusNext.current = next ? { inGroup: next } : { group: key };
    setExpanded(next);
  }

  async function closeEditor(saved: boolean) {
    const id = editingId;
    setEditingId(null);
    setPickerOpen(false);
    if (saved) await load();
    if (id && !layer) focusNext.current = { id }; // over the disc's page, its own buttons keep the focus
  }

  function rescan() {
    setRescanning(true);
    api("/api/rescan", { method: "POST" }).then(load).then(() => setRescanning(false), () => setRescanning(false));
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    window.location.replace("/login");
  }

  function userMenu(anchor: HTMLElement) {
    const go = (to: string) => () => { window.location.href = to; };
    const entries: MenuEntry[] = [
      { label: t("user.account"), icon: "person", run: go("/account") },
      { label: t("qc.title"), icon: "quickConnect", run: go("/account#quickconnect") },
    ];
    if (me.admin) {
      entries.push({ label: t("dash.title"), icon: "dashboard", run: go("/account#dashboard") });
      entries.push({ label: t("user.settings"), icon: "settings", run: go("/account#dashboard") }); // starts there too
    }
    entries.push({ label: rescanning ? t("user.refreshing") : t("refresh"), icon: "refresh", divided: true, run: () => { if (!rescanning) rescan(); } });
    if (onServer) entries.push({ label: t("server"), icon: "server", run: onServer });
    entries.push({ label: t("acc.logout"), icon: "logout", divided: true, run: logout });
    setMenu({ anchor, heading: me.name, entries });
  }

  function sortMenu(anchor: HTMLElement) {
    setMenu({
      anchor,
      heading: t("sortBy"),
      entries: SORTS.map((s) => ({ label: t(SORT_LABEL[s]), checked: prefs.sort === s, run: () => changePrefs({ sort: s }) } as MenuEntry))
        .concat([{ label: t("genreRows.toggle"), checked: prefs.genreRows, divided: true, run: () => changePrefs({ genreRows: !prefs.genreRows }) }]),
    });
  }

  // ------------------------------------------------------------------ keyboard (TV remote)
  const latest = useRef({ editing, expanded, discs, actions, toggleSeason, menu, page, layer });
  latest.current = { editing, expanded, discs, actions, toggleSeason, menu, page, layer };

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const st = latest.current;
      if (st.editing || st.menu || st.page || st.layer) return; // the editor, the menus and the pages handle their own keys
      if (st.expanded && e.key === "Escape") {
        e.preventDefault();
        st.toggleSeason(st.expanded);
        return;
      }
      const t = e.target as HTMLElement | null;
      const tag = t && t.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
        if (t === filterRef.current && e.key === "ArrowDown") {
          e.preventDefault();
          gridRef.current?.querySelector<HTMLElement>(".card")?.focus();
        }
        return;
      }
      // The bar on top: left and right through its tabs and buttons, down to the cards.
      const bar = t && t.closest ? t.closest(".topbar, .tab-head") : null;
      if (bar && e.key && e.key.indexOf("Arrow") === 0) {
        e.preventDefault();
        const navs = Array.from(document.querySelectorAll<HTMLElement>(".topbar .nav, .tab-head .nav"));
        const i = navs.indexOf(t as HTMLElement);
        if (e.key === "ArrowRight" && i < navs.length - 1) navs[i + 1].focus();
        else if (e.key === "ArrowLeft" && i > 0) navs[i - 1].focus();
        else if (e.key === "ArrowDown") (document.querySelector<HTMLElement>(".letters .letter:not(:disabled)") || gridRef.current?.querySelector<HTMLElement>(".card"))?.focus();
        return;
      }
      // the A to Z bar: left and right along its letters, down to the cards, up to the tab's buttons
      if (t && t.closest && t.closest(".letters") && e.key && e.key.indexOf("Arrow") === 0) {
        e.preventDefault();
        const all = Array.from(document.querySelectorAll<HTMLElement>(".letters .letter:not(:disabled)"));
        const i = all.indexOf(t as HTMLElement);
        if (e.key === "ArrowRight" && i < all.length - 1) all[i + 1].focus();
        else if (e.key === "ArrowLeft" && i > 0) all[i - 1].focus();
        else if (e.key === "ArrowDown") gridRef.current?.querySelector<HTMLElement>(".card")?.focus();
        else if (e.key === "ArrowUp") document.querySelector<HTMLElement>(".tab-head .nav")?.focus();
        return;
      }
      const itemEl = t && t.closest ? (t.closest(".item") as HTMLElement | null) : null;
      const disc = itemEl && itemEl.dataset.id ? st.discs.find((d) => d.id === itemEl.dataset.id) : undefined;
      if (itemEl && (e.key === "e" || e.key === "E")) {
        e.preventDefault();
        if (disc && st.actions.edit) st.actions.edit(disc);
        return;
      }
      if (itemEl && (e.key === "p" || e.key === "P")) {
        e.preventDefault();
        if (disc) st.actions.play(disc, !!disc.resume);
        return;
      }
      if (itemEl && (e.key === "w" || e.key === "W")) {
        e.preventDefault();
        if (disc) st.actions.toggleWatched(disc);
        return;
      }
      if (itemEl && (e.key === "f" || e.key === "F")) {
        e.preventDefault();
        if (disc) st.actions.toggleFavorite(disc);
        return;
      }
      // the menu key, or M: the focused disc's menu
      if (itemEl && (e.key === "ContextMenu" || e.key === "m" || e.key === "M")) {
        const more = itemEl.querySelector<HTMLElement>(".more");
        if (disc && more) {
          e.preventDefault();
          st.actions.menu(disc, more, !!itemEl.closest(".group.progress"), t as HTMLElement);
        }
        return;
      }
      if (e.key && e.key.indexOf("Arrow") === 0) {
        e.preventDefault();
        const key = e.key as "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight";
        if (gridRef.current) {
          // top of the grid: go up to the tab shown (or the search box)
          if (!move(gridRef.current, key) && key === "ArrowUp" && itemEl) {
            focusQuietly(filterRef.current || document.querySelector<HTMLElement>('.topbar .tab[aria-selected="true"]'));
          }
        }
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const android = window.StreamIsoAndroid;
  const onServer = android && typeof android.changeServer === "function" ? () => android.changeServer!() : null;

  // ------------------------------------------------------------------ page
  let emptyMessage: any = null;
  if (loadFailed) emptyMessage = t("empty.loadFailed");
  else if (data && !data.libraries.length) emptyMessage = t("empty.noLibrary");
  else if (view.empty === "no-favorites") emptyMessage = t("empty.noFavorites");
  else if (view.empty === "none" && data) {
    emptyMessage = tParts("empty.none", {
      iso: <code>.iso</code>,
      cue: <><code>.cue</code>/<code>.bin</code></>,
      refresh: <b>{t("refresh")}</b>,
      dirs: <>{data.folders.map((f, i) => <span key={f}>{i ? ", " : ""}<code>{f}</code></span>)}</>,
    });
  } else if (view.empty === "no-match") emptyMessage = t("empty.noMatch");
  else if (view.empty === "all-watched") emptyMessage = t("empty.allWatched");

  return (
    <>
      <Header
        tabs={tabs}
        active={activeKey}
        onTab={chooseTab}
        onHome={() => chooseTab(everything.length ? EVERYTHING : fallback)}
        searchOpen={searchOpen}
        filter={filter}
        filterRef={filterRef}
        onFilter={search}
        onSearch={(open) => {
          setSearchOpen(open);
          if (open) setTimeout(() => filterRef.current?.focus(), 0);
        }}
        onUser={userMenu}
        me={me}
      />

      <main>
        {data && data.libraries.length > 0 && showPlaylists && (
          <div class="tab-head">
            <h2>{tabLabel}</h2>
            <div class="spacer" />
            <button type="button" class="nav pl-new" onClick={() => newPlaylist().then((id) => { if (id) push({ playlist: id }); })}>
              <Icon name="playlistAdd" />{t("pls.new")}
            </button>
          </div>
        )}
        {showPlaylists && (
          <PlaylistsTab key={tabVersion} onOpen={(id) => push({ playlist: id })} />
        )}
        {data && data.libraries.length > 0 && !showPlaylists && (
          <div class="tab-head">
            <h2>{searching ? t("search.results", { text: filter.trim() }) : tabLabel}</h2>
            {view.count && <span class="count muted">{view.count}</span>}
            <div class="spacer" />
            <button
              id="show-watched"
              type="button"
              class="icon nav"
              aria-pressed={prefs.hideWatched ? "false" : "true"}
              title={t(prefs.hideWatched ? "watched.show" : "watched.hide")}
              aria-label={t("watched.toggle")}
              onClick={() => changePrefs({ hideWatched: !prefs.hideWatched })}
            >
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d={prefs.hideWatched ? EYE_OFF : EYE} /></svg>
            </button>
            <button
              id="sort"
              type="button"
              class="icon nav"
              aria-haspopup="menu"
              title={t("sortBy") + ": " + t(SORT_LABEL[prefs.sort] || "sort.title")}
              aria-label={t("sortBy")}
              onClick={(e) => sortMenu(e.currentTarget as HTMLElement)}
            >
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M3 18h6v-2H3v2zM3 6v2h18V6H3zm0 7h12v-2H3v2z" /></svg>
            </button>
          </div>
        )}
        {letterBar && (
          <nav class="letters" aria-label={t("letters.label")}>
            {LETTERS.map((l) => (
              <button key={l} type="button" class="letter" disabled={!letters[l]} aria-label={t("letters.jump", { l })}
                onClick={() => jumpTo(l)}>{l}</button>
            ))}
          </nav>
        )}
        {data && !searching && !showPlaylists && <WatchingNow sessions={sessions} discs={discs} me={me} onOpen={actions.open} onStopped={reloadSessions} />}
        <div id="grid" ref={gridRef} hidden={showPlaylists}>
          {view.collections.length > 0 && (
            <Shelf title={t("section.collections")} count={view.collections.length} class="collections-row"
              action={me.can_edit ? <NewCollection onClick={() => setCreating(true)} /> : undefined}
              more={view.collections.length > 1 ? { label: t("genreRows.all"), run: () => push({ collections: true }) } : undefined}>
              {view.collections.map((c) => <li key={c.key}><CollectionCard c={c} open={openCollection} /></li>)}
            </Shelf>
          )}
          {view.sections.map((sec) => (sec.because
            ? (
              <Shelf key={sectionKey(sec)} title={sec.title} class="genre-row because-row">
                {sec.items.map((it) => <li key={(it as Disc).id}><DiscItem d={it as Disc} aliases={aliases} actions={actions} /></li>)}
              </Shelf>
            )
            : sec.genre
            ? (
              <Shelf key={sectionKey(sec)} title={sec.title} class="genre-row"
                more={{ label: t("genreRows.all"), run: () => actions.openGenre(sec.genre as string) }}>
                {sec.items.map((it) => <li key={(it as Disc).id}><DiscItem d={it as Disc} aliases={aliases} actions={actions} /></li>)}
              </Shelf>
            )
            : <section key={sectionKey(sec)} data-section={sectionKey(sec)} class={"group" + (sec.progress ? " progress" : "")}>
              {sec.title && <h2>{sec.title}<span class="count">{String(discCount(sec.items))}</span></h2>}
              <div class="cards" role="list">
                {sec.items.flatMap((it) => (isGroup(it)
                  ? [
                    <GroupItem key={"g:" + it.key} g={it} aliases={aliases} open={toggleSeason} expanded={expanded === it.key} />,
                    ...(expanded === it.key
                      ? it.discs.map((d) => <DiscItem key={"in:" + d.id} d={d} aliases={aliases} actions={actions} inGroup={it.key} />)
                      : []),
                  ]
                  : [<DiscItem key={it.id} d={it} aliases={aliases} actions={actions} inProgress={sec.progress} />]))}
              </div>
            </section>
          ))}
        </div>
        <p id="empty" class="muted" hidden={!emptyMessage || showPlaylists}>{emptyMessage}</p>
      </main>

      <RemoteBar sessions={sessions} me={me} discs={discs} onStopped={reloadSessions} />

      {page && <DiscPage disc={page} collection={collectionOf(page)} byArtist={page.kind === "cd" && page.artist ? albumsOf(discs, page.artist, page.id) : []}
        aliases={aliases} actions={actions} onClose={closePage} />}
      {layer && "genre" in layer && (
        <BrowsePage key={"g:" + layer.genre} genre={layer.genre} discs={discs} aliases={aliases} actions={actions} onClose={closePage} />
      )}
      {layer && "playlist" in layer && (
        <PlaylistPage key={"pl:" + layer.playlist} id={layer.playlist} onPlay={playPlaylist}
          onClose={() => { setTabVersion((v) => v + 1); closePage(); }} />
      )}
      {layer && "collections" in layer && data && (
        <CollectionsPage collections={collections} onNew={me.can_edit ? () => setCreating(true) : null} open={openCollection} onClose={closePage} />
      )}
      {collectionPage && (
        <CollectionPage key={"c:" + collectionPage.key} c={collectionPage} aliases={aliases} actions={actions}
          all={discs} onSaved={me.can_edit ? (key) => collectionSaved(collectionPage.key, key) : null} onClose={closePage} />
      )}
      {layer && "decade" in layer && (
        <BrowsePage key={"y:" + layer.decade} decade={layer.decade} discs={discs} aliases={aliases} actions={actions} onClose={closePage} />
      )}
      {layer && "artist" in layer && (        <BrowsePage key={"a:" + layer.artist} artist={layer.artist} discs={discs} aliases={aliases} actions={actions} onClose={closePage} />
      )}
      {layer && "person" in layer && (        <BrowsePage key={"p:" + layer.person} person={layer.person} discs={discs} aliases={aliases} actions={actions} onClose={closePage} />
      )}

      {creating && <CollectionEditor c={null} all={discs} onSaved={collectionMade} onClose={() => setCreating(false)} />}

      {opening && (
        <DiscSplash step={0} disc={splashOf(opening)} />
      )}

      {editing && data && (
        <Editor
          key={editing.id}
          disc={editing}
          all={discs}
          knownGenres={data.genres}
          aliases={aliases}
          tmdbOn={data.tmdb}
          musicbrainzOn={data.musicbrainz}
          admin={me.admin}
          reload={load}
          onClose={closeEditor}
          onPicker={setPickerOpen}
        />
      )}

      <div id="lib-toast" role="status" class={toast ? "show" : ""}>{toast}</div>

      {menu && <Menu anchor={menu.anchor} back={menu.back} heading={menu.heading} entries={menu.entries} onClose={() => setMenu(null)} />}
    </>
  );
}
