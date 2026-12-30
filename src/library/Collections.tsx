// The collections (several films of a story, or discs put together in the editor): a wide card each, over a picture
// of theirs, with the covers of the first films; the page of one, with its films; and the page of them all.
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { Disc } from "../shared/types";
import { api, errorText, json } from "../shared/api";
import { t, tn } from "../shared/i18n";
import { Icon } from "../shared/icons";
import { here, placeOf, restorePlace } from "../shared/place";
import { pageKeys } from "./BrowsePage";
import { DiscItem } from "./Cards";
import type { DiscActions } from "./Cards";
import type { Collection } from "./catalog";
import { collapse, collectionArt, collectionText, inOrder, isGroup, sorters } from "./catalog";
import { Modal } from "./Modal";
import { finder } from "./search";

const coverUrl = (d: { id: string; cover_v: number }) => "/api/cover/" + d.id + "?v=" + d.cover_v;

export function CollectionCard({ c, open }: { c: Collection; open(key: string): void }) {
  const { backdrop, covers } = collectionArt(c);
  const watched = c.discs.every((d) => d.watched);
  return (
    <div class={"item coll" + (watched ? " watched" : "")} data-group={"collection:" + c.key} role="listitem">
      <button type="button" class="card" onClick={() => open(c.key)}>
        <span class="cover">
          <img class={"coll-bg" + (backdrop ? "" : " blur")} src={backdrop || coverUrl(covers[0])} alt="" loading="lazy" />
          <span class="coll-shade" />
          <span class="coll-text">
            <span class="coll-name">{c.name}</span>
            <span class="coll-sub">{collectionText(c)}</span>
          </span>
          <span class={"coll-covers n" + covers.length} aria-hidden="true">
            {covers.map((d) => <img key={d.id} class={d.kind === "cd" ? "cd" : ""} src={coverUrl(d)} alt="" loading="lazy" />)}
          </span>
        </span>
      </button>
    </div>
  );
}

function Back({ to, onClose }: { to: { current: HTMLButtonElement | null }; onClose(): void }) {
  return (
    <button type="button" ref={to} class="dp-back icon" title={t("dp.back")} aria-label={t("dp.back")} onClick={onClose}>
      <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M20 11H7.8l5.6-5.6L12 4l-8 8 8 8 1.4-1.4L7.8 13H20z" /></svg>
    </button>
  );
}

/** The refs and the keys of a page of cards; its first card gets the focus, or the page goes back to where it was left. */
function usePage(onClose: () => void) {
  const pageRef = useRef<HTMLDivElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => { // before it shows, not to flash its top
    const place = placeOf(here());
    if (place && restorePlace(pageRef.current, place)) return;
    (pageRef.current?.querySelector<HTMLElement>(".card") || backRef.current)?.focus({ preventScroll: true });
  }, []);
  return { pageRef, backRef, onKey: (e: KeyboardEvent) => pageKeys(e, pageRef.current, backRef.current, onClose) };
}

/** The button that makes a collection. */
export function NewCollection({ onClick }: { onClick(): void }) {
  return <button type="button" class="coll-new" title={t("ce.new")} onClick={onClick}><Icon name="add" size={18} /><span>{t("ce.new")}</span></button>;
}

/** onNew: null for someone who may not make one. */
export function CollectionsPage({ collections, onNew, open, onClose }: {
  collections: Collection[]; onNew: (() => void) | null; open(key: string): void; onClose(): void;
}) {
  const { pageRef, backRef, onKey } = usePage(onClose);
  return (
    <div class="dp browse coll-page" ref={pageRef} role="dialog" aria-labelledby="bp-title" onKeyDown={onKey}>
      <Back to={backRef} onClose={onClose} />
      <h1 id="bp-title" class="bp-genre">{t("section.collections")}{onNew && <NewCollection onClick={onNew} />}</h1>
      {collections.length > 0
        ? <div class="coll-grid" role="list">{collections.map((c) => <CollectionCard key={c.key} c={c} open={open} />)}</div>
        : <p class="muted">{t("bp.none")}</p>}
    </div>
  );
}

const FOUND = 100; // the films a search in the editor lists

/** A disc's line in the editor: "Jurassic Park · 1993 · D1 · DVD". */
function discLine(d: Disc): string {
  return [d.title, d.kind === "cd" ? d.artist : "", d.year, d.season != null ? "S" + d.season : "", d.disc != null ? "D" + d.disc : "", d.kind === "cd" ? "CD" : d.format === "bluray" ? "Blu-ray" : "DVD"].filter(Boolean).join(" · ");
}

/** The editor of a collection (null: a new one): its name, and its films, to take out or to add. */
export function CollectionEditor({ c, all, onSaved, onClose }: {
  c: Collection | null; all: Disc[]; onSaved(key: string): Promise<void>; onClose(): void;
}) {
  const [name, setName] = useState(c ? c.name : "");
  const [films, setFilms] = useState<Disc[]>(c ? c.discs : []);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const queryRef = useRef<HTMLInputElement>(null);
  useEffect(() => nameRef.current?.select(), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  // one made by hand has nothing to go back to: it is deleted, in its page
  const fromTmdb = !!c && (c.key.indexOf("tmdb:") === 0 || c.discs.some((d) => d.auto.collection?.key === c.key));
  const words = query.trim();
  const found = words
    ? all.filter(finder(words)).sort(sorters.series).slice(0, FOUND)
    : [];
  const inside = (d: Disc) => films.some((x) => x.id === d.id);
  // what a search lists: a season (or a film on several discs) as a whole, then its discs one by one
  const rows: { key: string; discs: Disc[]; line: string; whole: boolean }[] = collapse(found).flatMap((it) => {
    const one = (d: Disc) => ({ key: d.id, discs: [d], line: discLine(d), whole: false });
    if (!isGroup(it)) return [one(it)];
    const line = [it.name, it.season === null ? "" : t("season", { n: it.season }), tn("discs", it.discs.length)].filter(Boolean).join(" · ");
    return [{ key: "g:" + it.key, discs: it.discs, line, whole: true }].concat(it.discs.map(one));
  });

  function add(discs: Disc[]) {
    setFilms(inOrder(films.concat(discs.filter((d) => !inside(d)))));
    queryRef.current?.focus();
  }

  async function send(body: unknown) {
    setSaving(true);
    setError("");
    try {
      const answer = await api<{ key: string }>("/api/collection" + (c ? "/" + encodeURIComponent(c.key) : ""), json(c ? "PUT" : "POST", body));
      onClose();
      await onSaved(answer.key);
    } catch (err) {
      setError(errorText(err, t("ed.saveFailed")));
      setSaving(false);
    }
  }

  return (
    <Modal id="coll-editor" labelledBy="ce-heading" open={true} onClose={onClose}>
      <form class="panel" autocomplete="off" onSubmit={(e) => { e.preventDefault(); send({ name, discs: films.map((d) => d.id) }); }}>
        <h2 id="ce-heading">{t(c ? "ce.heading" : "ce.new")}</h2>
        <label>{t("ce.name")}
          <input id="ce-name" ref={nameRef} type="text" maxLength={100} required value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
        </label>
        <h3>{t("ce.films")}</h3>
        {!c && films.length < 2 && <p class="muted small">{t("ce.two")}</p>}
        <ul class="ce-films">
          {films.map((d) => (
            <li key={d.id}>
              <img class={d.kind === "cd" ? "cd" : ""} src={coverUrl(d)} alt="" />
              <span>{discLine(d)}</span>
              <button type="button" class="icon" title={t("ce.remove")} aria-label={t("ce.remove") + ": " + d.title} onClick={() => setFilms(films.filter((x) => x.id !== d.id))}><Icon name="remove" size={18} /></button>
            </li>
          ))}
        </ul>
        <label>{t("ce.add")}
          <input id="ce-query" ref={queryRef} type="text" value={query} placeholder={t("ce.addHint")} onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault(); // adds the first found, rather than saving the form
              const next = rows.find((x) => !x.discs.every(inside));
              if (next) add(next.discs);
            }} />
        </label>
        {found.length > 0 && (
          <ul class="ce-films ce-found">
            {rows.map((x) => {
              const d = x.discs[0], done = x.discs.every(inside);
              return (
                <li key={x.key} class={x.whole ? "ce-whole" : ""}>
                  <button type="button" disabled={done} onClick={() => add(x.discs)}>
                    <img class={d.kind === "cd" ? "cd" : ""} src={coverUrl(d)} alt="" /><span>{x.line}</span>
                    {done ? <small>{t("ce.inside")}</small> : <b aria-hidden="true">+</b>}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {words && !found.length && <p class="muted small">{t("ce.noneFound")}</p>}
        <p class="error" hidden={!error}>{error}</p>
        <div class="actions">
          {fromTmdb && <button type="button" id="ce-reset" class="danger" disabled={saving}
            onClick={() => { if (window.confirm(t("ce.confirmReset"))) send({ reset: true }); }}>{t("ce.reset")}</button>}
          <div class="spacer" />
          <button type="button" onClick={onClose}>{t("cancel")}</button>
          <button type="submit" id="ce-save" class="primary" disabled={saving || !name.trim() || (!c && films.length < 2)}>{t("save")}</button>
        </div>
      </form>
    </Modal>
  );
}

/** Asks, then undoes the collection; false when the user did not want to. Its discs stay in the library. */
async function deleteCollection(c: Collection): Promise<boolean> {
  if (!window.confirm(t("ce.confirmDelete", { name: c.name }))) return false;
  await api("/api/collection/" + encodeURIComponent(c.key), { method: "DELETE" });
  return true;
}

/** onSaved: takes the collection's new key once it was edited ("" when it is no more); null for someone who may not edit. */
export function CollectionPage({ c, all, aliases, actions, onSaved, onClose }: {
  c: Collection; all: Disc[]; aliases: Record<string, string>; actions: DiscActions; onSaved: ((key: string) => Promise<void>) | null; onClose(): void;
}) {
  const [editing, setEditing] = useState(false);
  const editRef = useRef<HTMLButtonElement>(null);
  function closeEditor() {
    setEditing(false);
    setTimeout(() => editRef.current?.focus(), 0);
  }
  const { pageRef, backRef, onKey } = usePage(onClose);
  const { backdrop } = collectionArt(c);
  async function remove() {
    try {
      if (await deleteCollection(c)) await onSaved!("");
    } catch (err) {
      window.alert(errorText(err, t("ed.saveFailed")));
    }
  }
  return (<>
    <div class={"dp browse coll-page" + (backdrop ? " has-backdrop" : "")} ref={pageRef} role="dialog" aria-labelledby="bp-title" onKeyDown={onKey}>
      {backdrop && <div class="dp-hero" style={{ backgroundImage: "url(" + JSON.stringify(backdrop) + ")" }} />}
      <Back to={backRef} onClose={onClose} />
      <div class="bp-body">
        <h1 id="bp-title" class="bp-genre">{c.name}
          {onSaved && <button type="button" ref={editRef} class="icon coll-edit" title={t("ce.heading")} aria-label={t("ce.heading")} onClick={() => setEditing(true)}><Icon name="edit" size={20} /></button>}
          {onSaved && <button type="button" id="coll-delete" class="icon coll-edit" title={t("ce.delete")} aria-label={t("ce.delete")} onClick={remove}><Icon name="trash" size={20} /></button>}
        </h1>
        <p class="dp-facts"><span>{collectionText(c)}</span></p>
        <div class="cards" role="list">{c.discs.map((d) => <DiscItem key={d.id} d={d} aliases={aliases} actions={actions} />)}</div>
      </div>
    </div>
    {editing && onSaved && <CollectionEditor c={c} all={all} onSaved={onSaved} onClose={closeEditor} />}
  </>);
}
