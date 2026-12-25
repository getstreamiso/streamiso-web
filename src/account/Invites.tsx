// Invitations: the administrator's links for someone who has no account yet (in Users), and the sign-up a link
// opens (/invite/<token>), where the guest makes the password, and the name if the invitation has none.
import { useEffect, useState } from "preact/hooks";
import { api, errorText, json } from "../shared/api";
import { currentLang, t } from "../shared/i18n";
import type { AccessKind } from "../shared/session";

const KINDS: AccessKind[] = ["dvd", "bluray", "cd"];

export interface Invite {
  id: number;
  name: string; // "": the guest picks it
  admin: boolean;
  can_edit: boolean;
  kinds: AccessKind[];
  by: string;
  created: number;
  expires: number;
}

/** What an invitation lets its account do, in a few words. */
export function inviteRights(inv: Pick<Invite, "admin" | "can_edit" | "kinds">): string {
  if (inv.admin) return t("acc.admin");
  const kinds = KINDS.filter((k) => inv.kinds.indexOf(k) !== -1).map((k) => t(("kind." + k) as "kind.dvd"));
  const sees = kinds.length ? kinds.join(", ") : t("inv.seesNothing");
  return inv.can_edit ? sees + " · " + t("inv.edits") : sees;
}

function day(unix: number): string {
  return new Date(unix * 1000).toLocaleDateString(currentLang(), { day: "numeric", month: "short" });
}

/** The rights of a new account: administrator, editor, and the kinds of disc it sees. */
export function RightsFields({ admin, canEdit, kinds, adminLocked, onChange }: {
  admin: boolean; canEdit: boolean; kinds: AccessKind[]; adminLocked?: boolean;
  onChange(change: { admin?: boolean; canEdit?: boolean; kinds?: AccessKind[] }): void;
}) {
  const toggle = (k: AccessKind) => onChange({ kinds: kinds.indexOf(k) === -1 ? kinds.concat(k) : kinds.filter((x) => x !== k) });
  return (
    <>
      <label class="check"><input type="checkbox" checked={admin} disabled={adminLocked}
        onChange={(e) => onChange({ admin: (e.target as HTMLInputElement).checked })} /> {t("acc.admin")}</label>
      <label class="check" hidden={admin}><input type="checkbox" checked={canEdit}
        onChange={(e) => onChange({ canEdit: (e.target as HTMLInputElement).checked })} /> {t("acc.canEdit")}</label>
      <div hidden={admin}>
        <label>{t("acc.kinds")}</label>
        <div class="acc-kinds">
          {KINDS.map((k) => (
            <label key={k} class="check"><input type="checkbox" checked={kinds.indexOf(k) !== -1} onChange={() => toggle(k)} /> {t(("kind." + k) as "kind.dvd")}</label>
          ))}
        </div>
      </div>
    </>
  );
}

/** The link just made, to copy: the server shows its token only once. */
function MadeLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  async function copy(e: Event) {
    const input = (e.currentTarget as HTMLElement).parentElement!.querySelector("input")!;
    input.select();
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      document.execCommand("copy"); // a page served over plain HTTP has no clipboard API
    }
    setCopied(true);
  }
  return (
    <div class="key-made">
      <p>{t("inv.made")}</p>
      <div class="inv-link">
        <input type="text" readOnly value={url} onFocus={(e) => (e.target as HTMLInputElement).select()} />
        <button type="button" class="primary" onClick={copy}>{copied ? t("inv.copied") : t("inv.copy")}</button>
      </div>
    </div>
  );
}

export function Invites() {
  const [list, setList] = useState<Invite[] | null>(null);
  const [form, setForm] = useState(false);
  const [name, setName] = useState("");
  const [admin, setAdmin] = useState(false);
  const [canEdit, setCanEdit] = useState(false);
  const [kinds, setKinds] = useState<AccessKind[]>(KINDS.slice());
  const [made, setMade] = useState("");
  const [error, setError] = useState("");

  const load = () => api<{ invites: Invite[] }>("/api/invites").then((res) => setList(res.invites), (err) => setError(errorText(err, t("inv.loadFailed"))));
  useEffect(() => {
    load();
  }, []);

  function open() {
    setName("");
    setAdmin(false);
    setCanEdit(false);
    setKinds(KINDS.slice());
    setMade("");
    setError("");
    setForm(true);
  }

  async function create(e: Event) {
    e.preventDefault();
    try {
      const res = await api<Invite & { path: string }>("/api/invites", json("POST", { name: name.trim(), admin, can_edit: canEdit, kinds }));
      setMade(window.location.origin + res.path);
      setForm(false);
      setError("");
      load();
    } catch (err) {
      setError(errorText(err, t("ed.saveFailed")));
    }
  }

  async function remove(inv: Invite) {
    if (!window.confirm(t("inv.confirmRemove"))) return;
    try {
      await api("/api/invites/" + inv.id, { method: "DELETE" });
      load();
    } catch (err) {
      setError(errorText(err, t("ed.saveFailed")));
    }
  }

  return (
    <section class="panel" id="invites">
      <h3>{t("inv.title")}</h3>
      <p class="muted small">{t("inv.text")}</p>
      {list && list.length > 0 && (
        <ul class="acc-users dev-list">
          {list.map((inv) => (
            <li key={inv.id}>
              <span class="dev-text">
                <span>{inv.name || <em>{t("inv.anyName")}</em>}</span>
                <span class="muted small">{inviteRights(inv) + " · " + t("inv.until", { when: day(inv.expires) }) + " · " + t("inv.by", { name: inv.by })}</span>
              </span>
              <div class="spacer" />
              <button type="button" onClick={() => remove(inv)}>{t("inv.remove")}</button>
            </li>
          ))}
        </ul>
      )}
      {made && <MadeLink url={made} />}
      {form ? (
        <form class="acc-user-form" onSubmit={create} autocomplete="off">
          <h3>{t("inv.new")}</h3>
          <label>{t("inv.name")}
            <input type="text" maxLength={64} placeholder={t("inv.namePlaceholder")} value={name}
              onInput={(e) => setName((e.target as HTMLInputElement).value)} />
          </label>
          <RightsFields admin={admin} canEdit={canEdit} kinds={kinds} onChange={(c) => {
            if (c.admin !== undefined) setAdmin(c.admin);
            if (c.canEdit !== undefined) setCanEdit(c.canEdit);
            if (c.kinds) setKinds(c.kinds);
          }} />
          <p class="error" hidden={!error}>{error}</p>
          <div class="actions">
            <div class="spacer" />
            <button type="button" onClick={() => setForm(false)}>{t("cancel")}</button>
            <button type="submit" class="primary">{t("inv.create")}</button>
          </div>
        </form>
      ) : (
        <>
          <p class="error" hidden={!error}>{error}</p>
          <div class="actions">
            <div class="spacer" />
            <button type="button" class="primary" onClick={open}>{t("inv.new")}</button>
          </div>
        </>
      )}
    </section>
  );
}

/** The sign-up an invitation's link opens. */
export function Join({ token }: { token: string }) {
  const [inv, setInv] = useState<Omit<Invite, "id"> | null>(null);
  const [bad, setBad] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const path = "/api/invite/" + encodeURIComponent(token);

  useEffect(() => {
    api<Omit<Invite, "id">>(path).then((res) => {
      setInv(res);
      setName(res.name);
    }, (err) => setBad(errorText(err, t("inv.loadFailed"))));
  }, []);

  async function submit(e: Event) {
    e.preventDefault();
    if (password !== confirm) {
      setError(t("acc.mismatch"));
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api(path, json("POST", { name: name.trim(), password }));
      window.location.replace("/");
    } catch (err) {
      setError(errorText(err, t("ed.saveFailed")));
      setBusy(false);
    }
  }

  return (
    <main class="acc-center">
      <img src="/static/logo.svg" alt="StreamISO" class="acc-logo" />
      {bad ? (
        <section class="panel acc-panel">
          <h2>{t("join.badTitle")}</h2>
          <p>{bad}</p>
          <div class="actions">
            <div class="spacer" />
            <a class="btn" href="/login">{t("join.login")}</a>
          </div>
        </section>
      ) : inv && (
        <form class="panel acc-panel" onSubmit={submit}>
          <h2>{t("join.title")}</h2>
          <p>{t(inv.name ? "join.text" : "join.textName", { name: inv.by })}</p>
          <label>{t("acc.name")}
            <input id="join-name" type="text" autocomplete="username" required maxLength={64} value={name}
              readOnly={!!inv.name} autofocus={!inv.name} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
          </label>
          <label>{t("acc.password")}
            <input id="join-password" type="password" autocomplete="new-password" required minLength={4} value={password}
              autofocus={!!inv.name} onInput={(e) => setPassword((e.target as HTMLInputElement).value)} />
          </label>
          <label>{t("acc.confirm")}
            <input id="join-confirm" type="password" autocomplete="new-password" required value={confirm}
              onInput={(e) => setConfirm((e.target as HTMLInputElement).value)} />
          </label>
          <p class="muted small">{t("join.rights", { rights: inviteRights(inv) })}</p>
          <p class="error" hidden={!error}>{error}</p>
          <div class="actions">
            <div class="spacer" />
            <button type="submit" class="primary" disabled={busy}>{busy ? t("join.creating") : t("join.create")}</button>
          </div>
        </form>
      )}
    </main>
  );
}
