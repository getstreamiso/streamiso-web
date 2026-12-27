// The collections (several films of a story, or discs put together in the editor): a wide card each, over a picture
// of theirs, with the covers of the first films; the page of one, with its films; and the page of them all.
import { useEffect, useRef, useState } from "preact/hooks";
import type { Disc } from "../shared/types";
import { api, errorText, json } from "../shared/api";
import { t } from "../shared/i18n";
import { Icon } from "../shared/icons";
import { pageKeys } from "./BrowsePage";
import { DiscItem } from "./Cards";
import type { DiscActions } from "./Cards";
import type { Collection } from "./catalog";
import { byYear, collectionArt, collectionText, sorters } from "./catalog";
import { Modal } from "./Modal";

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

/** The refs and the keys of a page of cards; its first card gets the focus. */
function usePage(onClose: () => void) {
  const pageRef = useRef<HTMLDivElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    (pageRef.current?.querySelector<HTMLElement>(".card") || backRef.current)?.focus({ preventScroll: true });
  }, []);
  return { pageRef, backRef, onKey: (e: KeyboardEvent) => pageKeys(e, pageRef.current, backRef.current, onClose) };
}

export function CollectionsPage({ collections, open, onClose }: { collections: Collection[]; open(key: string): void; onClose(): void }) {
  const { pageRef, backRef, onKey } = usePage(onClose);
  return (
    <div class="dp browse coll-page" ref={pageRef} role="dialog" aria-labelledby="bp-title" onKeyDown={onKey}>
      <Back to={backRef} onClose={onClose} />
      <h1 id="bp-title" class="bp-genre">{t("section.collections")}</h1>
      {collections.length > 0
        ? <div class="coll-grid" role="list">{collections.map((c) => <CollectionCard key={c.key} c={c} open={open} />)}</div>
        : <p class="muted">{t("bp.none")}</p>}
    </div>
  );
}

const FOUND = 8; // the films a search in the editor lists

/** Lowered and without accents, so "familia" finds "Família". */
function plain(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/** A disc's line in the editor: "Jurassic Park · 1993 · D1 · DVD". */
function discLine(d: Disc): string {
  return [d.title, d.kind === "cd" ? d.artist : "", d.year, d.season != null ? "S" + d.season : "", d.disc != null ? "D" + d.disc : "", d.kind === "cd" ? "CD" : d.format === "bluray" ? "Blu-ray" : "DVD"].filter(Boolean).join(" · ");
}

/** The editor of a collection: its name, and its films, to take out or to add. */
function CollectionEditor({ c, all, onSaved, onClose }: {
  c: Collection; all: Disc[]; onSaved(key: string): Promise<void>; onClose(): void;
}) {
  const [name, setName] = useState(c.name);
  const [films, setFilms] = useState(c.discs);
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

  const words = plain(query.trim());
  const found = words
    ? all.filter((d) => !films.some((x) => x.id === d.id) &&
        plain(d.title + " " + (d.artist || "") + " " + (d.sort_title || "") + " " + d.rel).indexOf(words) !== -1).sort(sorters.title).slice(0, FOUND)
    : [];

  function add(d: Disc) {
    setFilms(films.concat(d).sort(byYear));
    queryRef.current?.focus();
  }

  async function send(body: unknown) {
    setSaving(true);
    setError("");
    try {
      const answer = await api<{ key: string }>("/api/collection/" + encodeURIComponent(c.key), json("PUT", body));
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
        <h2 id="ce-heading">{t("ce.heading")}</h2>
        <label>{t("ce.name")}
          <input id="ce-name" ref={nameRef} type="text" maxLength={100} required value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
        </label>
        <h3>{t("ce.films")}</h3>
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
              if (found[0]) add(found[0]);
            }} />
        </label>
        {found.length > 0 && (
          <ul class="ce-films ce-found">
            {found.map((d) => (
              <li key={d.id}><button type="button" onClick={() => add(d)}><img class={d.kind === "cd" ? "cd" : ""} src={coverUrl(d)} alt="" /><span>{discLine(d)}</span><b aria-hidden="true">+</b></button></li>
            ))}
          </ul>
        )}
        {words && !found.length && <p class="muted small">{t("ce.noneFound")}</p>}
        <p class="error" hidden={!error}>{error}</p>
        <div class="actions">
          <button type="button" id="ce-reset" class="danger" disabled={saving}
            onClick={() => { if (window.confirm(t("ce.confirmReset"))) send({ reset: true }); }}>{t("ce.reset")}</button>
          <div class="spacer" />
          <button type="button" onClick={onClose}>{t("cancel")}</button>
          <button type="submit" id="ce-save" class="primary" disabled={saving || !name.trim()}>{t("save")}</button>
        </div>
      </form>
    </Modal>
  );
}

/** onSaved: takes the collection's new key once it was edited; null for someone who may not edit. */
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
  return (<>
    <div class={"dp browse coll-page" + (backdrop ? " has-backdrop" : "")} ref={pageRef} role="dialog" aria-labelledby="bp-title" onKeyDown={onKey}>
      {backdrop && <div class="dp-hero" style={{ backgroundImage: "url(" + JSON.stringify(backdrop) + ")" }} />}
      <Back to={backRef} onClose={onClose} />
      <div class="bp-body">
        <h1 id="bp-title" class="bp-genre">{c.name}
          {onSaved && <button type="button" ref={editRef} class="icon coll-edit" title={t("ce.heading")} aria-label={t("ce.heading")} onClick={() => setEditing(true)}><Icon name="edit" size={20} /></button>}
        </h1>
        <p class="dp-facts"><span>{collectionText(c)}</span></p>
        <div class="cards" role="list">{c.discs.map((d) => <DiscItem key={d.id} d={d} aliases={aliases} actions={actions} />)}</div>
      </div>
    </div>
    {editing && onSaved && <CollectionEditor c={c} all={all} onSaved={onSaved} onClose={closeEditor} />}
  </>);
}
