// The library's Playlists tab (the user's playlists, as cards), and the page of one playlist over the library: its
// items in order, each played from, moved, or taken out; the playlist renamed, played, deleted.
import { here, placeOf, restorePlace } from "../shared/place";
import { useEffect, useRef, useState } from "preact/hooks";
import type { Playlist, PlaylistItem } from "../shared/types";
import { errorText } from "../shared/api";
import { fmtTime } from "../shared/format";
import { t, tn } from "../shared/i18n";
import { Icon } from "../shared/icons";
import { pageTitle } from "../shared/pageTitle";
import { itemLabel, moved, playlists, refs, totalTime } from "./playlists";

/** The covers of a playlist's card: four in a square, else the first alone, else the playlist's icon. */
function Collage({ covers }: { covers: string[] }) {
  if (covers.length >= 4) {
    return <span class="pl-collage four">{covers.slice(0, 4).map((c) => <img key={c} src={c} alt="" loading="lazy" />)}</span>;
  }
  if (covers.length) return <span class="pl-collage"><img src={covers[0]} alt="" loading="lazy" /></span>;
  return <span class="pl-collage none"><Icon name="playlist" size={56} /></span>;
}

export function PlaylistsTab({ onOpen }: { onOpen(id: number): void }) {
  const [list, setList] = useState<Playlist[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    playlists.list().then(setList, () => setFailed(true));
  }, []);

  return (
    <div id="playlists">
      {failed && <p class="muted">{t("pls.loadFailed")}</p>}
      {list && list.length === 0 && <p class="muted pl-none">{t("pls.none")}</p>}
      {list && list.length > 0 && (
        <div class="cards" role="list">
          {list.map((p) => (
            <div key={p.id} class="item pl-card" data-playlist={p.id} role="listitem">
              <button type="button" class="card" onClick={() => onOpen(p.id)}>
                <span class="cover fill"><Collage covers={p.covers} /></span>
                <span class="title">{p.name}</span>
                <span class="sub">{tn("pls.count", p.count)}</span>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

interface PageProps {
  id: number;
  onClose(): void;
  /** Plays the playlist from its item (from 0), the item's disc shown while it opens. */
  onPlay(id: number, from: number, item: PlaylistItem): void;
}

export function PlaylistPage({ id, onClose, onPlay }: PageProps) {
  const [p, setP] = useState<Playlist | null>(null);
  const [failed, setFailed] = useState(false);
  const pageRef = useRef<HTMLDivElement>(null);
  const playRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setP(null);
    playlists.get(id).then((x) => {
      kept.current = x;
      setP(x);
      pageTitle(x.name);
      setTimeout(() => {
        const place = placeOf(here());
        if (!place || !restorePlace(pageRef.current, place)) playRef.current?.focus();
      }, 0);
    }, () => setFailed(true));
  }, [id]);

  const items = (p && p.items) || [];

  // after a row moves, the focus follows it: the same button in its new place
  const refocus = useRef<{ row: number; label: string } | null>(null);
  useEffect(() => {
    const f = refocus.current;
    refocus.current = null;
    if (!f) return;
    const row = pageRef.current?.querySelectorAll<HTMLElement>(".pl-row")[f.row];
    const button = row?.querySelector<HTMLElement>('button[aria-label="' + f.label.replace(/["\\]/g, "\\$&") + '"]:not(:disabled)');
    (button || row?.querySelector<HTMLElement>(".pl-play"))?.focus();
  }, [p]);

  // A change shows at once, and goes back to what the server has if it refuses it. They are sent one at a time, in
  // order: with quick moves, an older list would else arrive last, or an older answer undo the newer on the screen.
  const kept = useRef<Playlist | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const waiting = useRef(0);
  function change(next: Partial<Playlist>, send: () => Promise<Playlist>) {
    setP((x) => x && { ...x, ...next });
    waiting.current++;
    queue.current = queue.current.then(send).then((x) => { kept.current = x; }, (err) => {
      alert(errorText(err, t("saveFailedRetry")));
    }).then(() => {
      if (--waiting.current === 0) setP(kept.current);
    });
  }
  function setItems(list: PlaylistItem[]) {
    change({ items: list, count: list.length }, () => playlists.update(id, { items: refs(list) }));
  }
  function rename() {
    if (!p) return;
    const name = prompt(t("pls.renamePrompt"), p.name);
    if (name === null || !name.trim() || name.trim() === p.name) return;
    change({ name: name.trim() }, () => playlists.update(id, { name }));
  }
  function remove() {
    if (!p || !confirm(t("pls.deleteConfirm", { name: p.name }))) return;
    playlists.remove(id).then(onClose, (err) => alert(errorText(err, t("saveFailedRetry"))));
  }
  const firstPlayable = items.findIndex((it) => !it.missing);

  // Escape closes; up and down go along the rows, left and right along a row's buttons (a TV remote).
  function onKey(e: KeyboardEvent) {
    if (e.key === "Escape" || (e.key === "Backspace" && !(e.target as HTMLElement).closest("input, textarea"))) {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }
    const here = document.activeElement as HTMLElement | null;
    const row = here?.closest(".pl-row, .pp-actions");
    if (!row || !here) return;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      const buttons = Array.from(row.querySelectorAll<HTMLElement>("button:not(:disabled)"));
      const next = buttons[buttons.indexOf(here) + (e.key === "ArrowRight" ? 1 : -1)];
      if (next) {
        e.preventDefault();
        next.focus();
      }
    } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      const rows = Array.from(pageRef.current?.querySelectorAll<HTMLElement>(".pp-actions, .pl-row") || []);
      const next = rows[rows.indexOf(row as HTMLElement) + (e.key === "ArrowDown" ? 1 : -1)];
      if (next) {
        e.preventDefault();
        next.querySelector<HTMLElement>("button")?.focus();
        next.scrollIntoView({ block: "nearest" });
      }
    }
  }

  const total = totalTime(items);
  return (
    <div id="playlist-page" class="dp pp" ref={pageRef} role="dialog" aria-labelledby="pp-title" onKeyDown={onKey}>
      <button type="button" class="dp-back icon" title={t("pls.back")} aria-label={t("pls.back")} onClick={onClose}>
        <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M20 11H7.8l5.6-5.6L12 4l-8 8 8 8 1.4-1.4L7.8 13H20z" /></svg>
      </button>
      <div class="pp-body">
        {failed && <p class="muted">{t("pls.loadFailed")}</p>}
        {p && (
          <>
            <div class="pp-head">
              <Collage covers={p.covers} />
              <div>
                <h1 id="pp-title">{p.name}</h1>
                <p class="dp-facts">
                  <span>{tn("pls.count", items.length)}</span>
                  {total ? <span>{fmtTime(total)}</span> : null}
                </p>
                <div class="dp-actions pp-actions">
                  <button type="button" ref={playRef} class="primary dp-play" disabled={firstPlayable < 0}
                    onClick={() => onPlay(id, firstPlayable, items[firstPlayable])}>
                    <Icon name="play" size={22} />{t("pls.play")}
                  </button>
                  <button type="button" class="pp-rename" onClick={rename}><Icon name="edit" />{t("pls.rename")}</button>
                  <button type="button" class="pp-delete" onClick={remove}><Icon name="trash" />{t("pls.delete")}</button>
                </div>
              </div>
            </div>
            {items.length === 0 && <p class="muted">{t("pls.empty")}</p>}
            <ol class="pl-items">
              {items.map((it, i) => {
                const { main, sub } = itemLabel(it);
                return (
                  <li key={i + ":" + it.disc + ":" + it.title + ":" + it.chapter + ":" + it.track}
                    class={"pl-row" + (it.missing ? " missing" : "") + (it.kind === "cd" ? " cd" : "")}>
                    <span class="n">{i + 1}</span>
                    <button type="button" class="pl-play" disabled={it.missing} onClick={() => onPlay(id, i, it)}
                      aria-label={t("pls.playFrom") + ": " + main} title={t("pls.playFrom")}>
                      <span class="pl-cover">{it.cover ? <img src={it.cover} alt="" loading="lazy" /> : <Icon name="disc" />}</span>
                      <span class="tt">{main}{sub && <span class="dp-sub muted">{sub}</span>}</span>
                      <span class="d">{it.duration ? fmtTime(it.duration) : ""}</span>
                    </button>
                    <button type="button" class="icon small" disabled={i === 0} title={t("pls.up")} aria-label={t("pls.up")}
                      onClick={() => { refocus.current = { row: i - 1, label: t("pls.up") }; setItems(moved(items, i, -1)); }}><Icon name="up" /></button>
                    <button type="button" class="icon small" disabled={i === items.length - 1} title={t("pls.down")} aria-label={t("pls.down")}
                      onClick={() => { refocus.current = { row: i + 1, label: t("pls.down") }; setItems(moved(items, i, 1)); }}><Icon name="down" /></button>
                    <button type="button" class="icon small" title={t("pls.removeItem")} aria-label={t("pls.removeItem")}
                      onClick={() => { refocus.current = { row: Math.min(i, items.length - 2), label: t("pls.removeItem") }; setItems(items.filter((_, k) => k !== i)); }}><Icon name="remove" /></button>
                  </li>
                );
              })}
            </ol>
          </>
        )}
      </div>
    </div>
  );
}
