// Invitations: the administrator's links for someone who has no account yet (in Users), and the sign-up a link
// opens (/invite/<token>), where the guest makes the password, and the username if the invitation has none. Also
// the rights of a new account (RightsFields), which the user form shares.
import { useEffect, useState } from "preact/hooks";
import { api, errorText, json } from "../shared/api";
import { currentLang, t } from "../shared/i18n";
import type { Library } from "./Libraries";

/** What an account may do. */
export interface Rights {
  admin: boolean;
  can_edit: boolean;
  all_libraries: boolean;
  libraries: string[]; // library ids
  kids: boolean;
}

export const DEFAULT_RIGHTS: Rights = { admin: false, can_edit: false, all_libraries: true, libraries: [], kids: false };

export interface Invite extends Rights {
  id: number;
  username: string; // "": the guest picks it
  name: string;
  by: string;
  created: number;
  expires: number;
}

/** The libraries, for the administrator's choices: their ids and names. */
export function useLibraries(): Library[] {
  const [list, setList] = useState<Library[]>([]);
  useEffect(() => {
    api<{ settings: { libraries: Library[] } }>("/api/settings").then((res) => setList(res.settings.libraries), () => {});
  }, []);
  return list;
}

/** What the rights let an account see and do, in a few words; the libraries named when they are known. */
export function rightsText(r: Rights, libraries?: Library[]): string {
  if (r.admin) return t("acc.admin");
  let sees: string;
  if (r.all_libraries) sees = t("acc.allLibraries");
  else if (libraries) {
    const names = libraries.filter((l) => l.id && r.libraries.indexOf(l.id) !== -1).map((l) => l.name);
    sees = names.length ? names.join(", ") : t("inv.seesNothing");
  } else sees = r.libraries.length ? t("acc.someLibraries", { n: r.libraries.length }) : t("inv.seesNothing");
  const parts = [sees];
  if (r.kids) parts.push(t("acc.kids"));
  if (r.can_edit) parts.push(t("inv.edits"));
  return parts.join(" · ");
}

function day(unix: number): string {
  return new Date(unix * 1000).toLocaleDateString(currentLang(), { day: "numeric", month: "short" });
}

/** The rights of an account: administrator, editor, Kids, and the libraries it sees. */
export function RightsFields({ rights, libraries, adminLocked, onChange }: {
  rights: Rights; libraries: Library[]; adminLocked?: boolean; onChange(r: Rights): void;
}) {
  const set = (c: Partial<Rights>) => onChange({ ...rights, ...c });
  const toggle = (id: string) => set({ libraries: rights.libraries.indexOf(id) === -1 ? rights.libraries.concat(id) : rights.libraries.filter((x) => x !== id) });
  const checked = (e: Event) => (e.target as HTMLInputElement).checked;
  return (
    <>
      <label class="check"><input type="checkbox" checked={rights.admin} disabled={adminLocked}
        onChange={(e) => set({ admin: checked(e) })} /> {t("acc.admin")}</label>
      <div hidden={rights.admin}>
        <label class="check"><input type="checkbox" checked={rights.can_edit}
          onChange={(e) => set({ can_edit: checked(e) })} /> {t("acc.canEdit")}</label>
        <label class="check"><input type="checkbox" checked={rights.kids}
          onChange={(e) => set({ kids: checked(e) })} /> {t("acc.kids")}</label>
        <p class="muted small acc-hint">{t("acc.kidsHelp")}</p>
        <label>{t("acc.libraries")}</label>
        <div class="acc-kinds">
          <label class="check"><input type="checkbox" checked={rights.all_libraries}
            onChange={(e) => set({ all_libraries: checked(e) })} /> {t("acc.allLibraries")}</label>
          {!rights.all_libraries && libraries.filter((l) => l.id).map((l) => (
            <label key={l.id} class="check"><input type="checkbox" checked={rights.libraries.indexOf(l.id!) !== -1}
              onChange={() => toggle(l.id!)} /> {l.name}</label>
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

export function Invites({ libraries }: { libraries: Library[] }) {
  const [list, setList] = useState<Invite[] | null>(null);
  const [form, setForm] = useState(false);
  const [username, setUsername] = useState("");
  const [name, setName] = useState("");
  const [rights, setRights] = useState<Rights>(DEFAULT_RIGHTS);
  const [made, setMade] = useState("");
  const [error, setError] = useState("");

  const load = () => api<{ invites: Invite[] }>("/api/invites").then((res) => setList(res.invites), (err) => setError(errorText(err, t("inv.loadFailed"))));
  useEffect(() => {
    load();
  }, []);

  function open() {
    setUsername("");
    setName("");
    setRights(DEFAULT_RIGHTS);
    setMade("");
    setError("");
    setForm(true);
  }

  async function create(e: Event) {
    e.preventDefault();
    try {
      const res = await api<Invite & { path: string; url?: string }>("/api/invites", json("POST", { username: username.trim(), name: name.trim(), ...rights }));
      setMade(res.url || window.location.origin + res.path);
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
                <span>{inv.username ? (inv.name || inv.username) + " (" + inv.username + ")" : <em>{t("inv.anyName")}</em>}</span>
                <span class="muted small">{rightsText(inv, libraries) + " · " + t("inv.until", { when: day(inv.expires) }) + " · " + t("inv.by", { name: inv.by })}</span>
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
          <label>{t("inv.username")}
            <input type="text" maxLength={32} pattern="[A-Za-z0-9]{3,32}" autocapitalize="off" spellcheck={false}
              placeholder={t("inv.usernamePlaceholder")} value={username}
              onInput={(e) => setUsername((e.target as HTMLInputElement).value)} />
          </label>
          <label>{t("inv.name")}
            <input type="text" maxLength={64} value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
          </label>
          <RightsFields rights={rights} libraries={libraries} onChange={setRights} />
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

/** The username field: a code, letters and digits only. */
export function UsernameInput({ id, value, readOnly, autofocus, onInput }: {
  id: string; value: string; readOnly?: boolean; autofocus?: boolean; onInput(v: string): void;
}) {
  return (
    <label>{t("acc.username")}
      <input id={id} type="text" autocomplete="username" required minLength={3} maxLength={32} pattern="[A-Za-z0-9]{3,32}"
        title={t("acc.usernameHelp")} autocapitalize="off" spellcheck={false} value={value} readOnly={readOnly}
        autofocus={autofocus} onInput={(e) => onInput((e.target as HTMLInputElement).value)} />
      {!readOnly && <span class="muted small acc-hint">{t("acc.usernameHelp")}</span>}
    </label>
  );
}

/** The sign-up an invitation's link opens. */
export function Join({ token }: { token: string }) {
  const [inv, setInv] = useState<Omit<Invite, "id"> | null>(null);
  const [bad, setBad] = useState("");
  const [username, setUsername] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const path = "/api/invite/" + encodeURIComponent(token);

  useEffect(() => {
    api<Omit<Invite, "id">>(path).then((res) => {
      setInv(res);
      setUsername(res.username);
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
      await api(path, json("POST", { username: username.trim(), name: name.trim(), password }));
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
          <p>{t(inv.username ? "join.text" : "join.textName", { name: inv.by })}</p>
          <UsernameInput id="join-username" value={username} readOnly={!!inv.username} autofocus={!inv.username} onInput={setUsername} />
          <label>{t("acc.displayName")}
            <input id="join-name" type="text" maxLength={64} value={name} placeholder={username}
              onInput={(e) => setName((e.target as HTMLInputElement).value)} />
          </label>
          <label>{t("acc.password")}
            <input id="join-password" type="password" autocomplete="new-password" required minLength={8} value={password}
              autofocus={!!inv.username} onInput={(e) => setPassword((e.target as HTMLInputElement).value)} />
          </label>
          <label>{t("acc.confirm")}
            <input id="join-confirm" type="password" autocomplete="new-password" required value={confirm}
              onInput={(e) => setConfirm((e.target as HTMLInputElement).value)} />
          </label>
          <p class="muted small">{t("join.rights", { rights: rightsText(inv) })}</p>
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
