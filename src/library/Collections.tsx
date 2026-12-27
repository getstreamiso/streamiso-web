// The collections (several films of a story, or discs put together in the editor): a wide card each, over a picture
// of theirs, with the covers of the first films; the page of one, with its films; and the page of them all.
import { useEffect, useRef } from "preact/hooks";
import { t } from "../shared/i18n";
import { pageKeys } from "./BrowsePage";
import { DiscItem } from "./Cards";
import type { DiscActions } from "./Cards";
import type { Collection } from "./catalog";
import { collectionArt, collectionText } from "./catalog";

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

export function CollectionPage({ c, aliases, actions, onClose }: {
  c: Collection; aliases: Record<string, string>; actions: DiscActions; onClose(): void;
}) {
  const { pageRef, backRef, onKey } = usePage(onClose);
  const { backdrop } = collectionArt(c);
  return (
    <div class={"dp browse coll-page" + (backdrop ? " has-backdrop" : "")} ref={pageRef} role="dialog" aria-labelledby="bp-title" onKeyDown={onKey}>
      {backdrop && <div class="dp-hero" style={{ backgroundImage: "url(" + JSON.stringify(backdrop) + ")" }} />}
      <Back to={backRef} onClose={onClose} />
      <div class="bp-body">
        <h1 id="bp-title" class="bp-genre">{c.name}</h1>
        <p class="dp-facts"><span>{collectionText(c)}</span></p>
        <div class="cards" role="list">{c.discs.map((d) => <DiscItem key={d.id} d={d} aliases={aliases} actions={actions} />)}</div>
      </div>
    </div>
  );
}
