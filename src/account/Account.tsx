// The account page: one's profile (name, language), password, logged-in devices and logout; for an
// administrator, the users, everyone's devices, the API keys and the settings.
import { useEffect, useState } from "preact/hooks";
import { api, errorText, json } from "../shared/api";
import { pickLang, setLang, t } from "../shared/i18n";
import type { IconName } from "../shared/icons";
import { Icon } from "../shared/icons";
import { SaveButton, useSave } from "../shared/SaveButton";
import type { Lang } from "../shared/i18n";
import type { Me } from "../shared/session";
import { UserAvatar } from "../shared/Avatar";
import { AvatarSection } from "./Avatars";
import { DEFAULT_RIGHTS, Invites, RightsFields, rightsText, UsernameInput, useLibraries } from "./Invites";
import type { Rights } from "./Invites";
import type { Library } from "./Libraries";
import { ApiKeys, Devices, QuickConnect } from "./Devices";
import type { SettingsSection } from "./Settings";
import { SECTION_TITLE, Settings, SETTINGS_SECTIONS } from "./Settings";
import { Tasks } from "./Tasks";
import { Activity } from "./Activity";
import { StatsSection } from "./Stats";
import { Dashboard } from "./Dashboard";
import { Backups } from "./Backups";
import { Logs } from "./Logs";
import { QUALITIES, qualityLabel } from "../shared/quality";

function value(e: Event): string {
  return (e.target as HTMLInputElement).value;
}

function Profile({ me, onChange }: { me: Me; onChange(me: Me): void }) {
  const [name, setName] = useState(me.name);
  const [lang, setLangValue] = useState<string>(me.lang);
  const [quality, setQuality] = useState<string>(me.quality || "");
  const [error, setError] = useState("");
  const saving = useSave();

  function save(e: Event) {
    e.preventDefault();
    setError("");
    saving.run(async () => {
      try {
        const next = await api<Me>("/api/me", json("PUT", { name: name.trim(), lang, quality }));
        if (next.lang) setLang(next.lang as Lang, true);
        else {
          try {
            localStorage.removeItem("streamisoLang");
          } catch {
            /* ignore */
          }
          setLang(pickLang(navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language]));
        }
        onChange(next);
      } catch (err) {
        setError(errorText(err, t("ed.saveFailed")));
        throw err;
      }
    });
  }

  return (
    <form class="panel" onSubmit={save}>
      <h3>{t("acc.profile")}</h3>
      <label>{t("acc.username")}
        <input id="me-username" type="text" readOnly value={me.username} />
      </label>
      <label>{t("acc.displayName")}
        <input id="me-name" type="text" required maxLength={64} value={name} onInput={(e) => setName(value(e))} />
      </label>
      <label>{t("acc.lang")}
        <select id="me-lang" value={lang} onChange={(e) => setLangValue(value(e))}>
          <option value="">{t("acc.langBrowser")}</option>
          <option value="en" lang="en">English</option>
          <option value="pt-BR" lang="pt-BR">Português (Brasil)</option>
        </select>
      </label>
      <label>{t("quality.title")}
        <select id="me-quality" value={quality} onChange={(e) => setQuality(value(e))}>
          {QUALITIES.map((q) => <option key={q} value={q}>{qualityLabel(q)}</option>)}
        </select>
        <span class="muted small">{t("quality.text")}</span>
      </label>
      <p class="error" hidden={!error}>{error}</p>
      <div class="actions">
        <div class="spacer" />
        <SaveButton state={saving.state} />
      </div>
    </form>
  );
}

function Password({ jellyfin }: { jellyfin: boolean }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [loggedOut, setLoggedOut] = useState(false); // what else a new password did
  const saving = useSave();

  function save(e: Event) {
    e.preventDefault();
    setError("");
    setLoggedOut(false);
    saving.run(async () => {
      if (next !== confirm) {
        setError(t("acc.mismatch"));
        throw new Error("mismatch");
      }
      try {
        await api("/api/me/password", json("POST", { current, new: next }));
        setCurrent("");
        setNext("");
        setConfirm("");
        setLoggedOut(true);
      } catch (err) {
        setError(errorText(err, t("ed.saveFailed")));
        throw err;
      }
    });
  }

  if (jellyfin) {
    return (
      <section class="panel">
        <h3>{t("acc.changePassword")}</h3>
        <p class="muted">{t("acc.jellyfinPassword")}</p>
      </section>
    );
  }

  return (
    <form class="panel" onSubmit={save} autocomplete="off">
      <h3>{t("acc.changePassword")}</h3>
      <label>{t("acc.current")}
        <input type="password" autocomplete="current-password" required value={current} onInput={(e) => setCurrent(value(e))} />
      </label>
      <label>{t("acc.new")}
        <input type="password" autocomplete="new-password" required minLength={4} value={next} onInput={(e) => setNext(value(e))} />
      </label>
      <label>{t("acc.confirm")}
        <input type="password" autocomplete="new-password" required value={confirm} onInput={(e) => setConfirm(value(e))} />
      </label>
      <p class="error" hidden={!error}>{error}</p>
      <p class="muted small" hidden={!loggedOut}>{t("acc.passwordChanged")}</p>
      <div class="actions">
        <div class="spacer" />
        <SaveButton state={saving.state} label={t("acc.changePassword")} />
      </div>
    </form>
  );
}

/** One account in the administrator's form: new (user null) or an existing one. */
function UserForm({ user, me, libraries, onDone }: { user: Me | null; me: Me; libraries: Library[]; onDone(): void }) {
  const [username, setUsername] = useState(user ? user.username : "");
  const [name, setName] = useState(user ? user.name : "");
  const [password, setPassword] = useState("");
  const [rights, setRights] = useState<Rights>(user ? { admin: user.admin, can_edit: user.can_edit, all_libraries: user.all_libraries,
    libraries: user.libraries, kids: user.kids } : DEFAULT_RIGHTS);
  const [error, setError] = useState("");

  async function save(e: Event) {
    e.preventDefault();
    const body: Record<string, unknown> = { username: username.trim(), name: name.trim(), ...rights };
    if (password || !user) body.password = password;
    try {
      await api(user ? "/api/users/" + user.id : "/api/users", json(user ? "PUT" : "POST", body));
      onDone();
    } catch (err) {
      setError(errorText(err, t("ed.saveFailed")));
    }
  }

  async function remove() {
    if (!user || !window.confirm(t("acc.confirmDelete", { name: user.name }))) return;
    try {
      await api("/api/users/" + user.id, { method: "DELETE" });
      onDone();
    } catch (err) {
      setError(errorText(err, t("ed.saveFailed")));
    }
  }

  const self = user !== null && user.id === me.id;
  return (
    <form class="acc-user-form" onSubmit={save} autocomplete="off">
      <h3>{user ? t("acc.editUser", { name: user.name }) : t("acc.addUser")}</h3>
      <UsernameInput id="user-username" value={username} onInput={setUsername} />
      <label>{t("acc.displayName")}
        <input type="text" maxLength={64} value={name} placeholder={username} onInput={(e) => setName(value(e))} />
      </label>
      {user?.jellyfin ? <p class="muted small">{t("acc.jellyfinUser")}</p> : (
        <label>{user ? t("acc.newPassword") : t("acc.password")}
          <input type="password" autocomplete="new-password" required={!user} minLength={4} value={password}
            onInput={(e) => setPassword(value(e))} />
        </label>
      )}
      <RightsFields rights={rights} libraries={libraries} adminLocked={self} onChange={setRights} />
      <p class="error" hidden={!error}>{error}</p>
      <div class="actions">
        {user && !self && <button type="button" class="danger" onClick={remove}>{t("acc.delete")}</button>}
        <div class="spacer" />
        <button type="button" onClick={onDone}>{t("cancel")}</button>
        <button type="submit" class="primary">{user ? t("save") : t("acc.create")}</button>
      </div>
    </form>
  );
}

function Users({ me, libraries }: { me: Me; libraries: Library[] }) {
  const [users, setUsers] = useState<Me[]>([]);
  const [editing, setEditing] = useState<Me | "new" | null>(null);

  const load = () => api<{ users: Me[] }>("/api/users").then((res) => setUsers(res.users), () => {});
  useEffect(() => {
    load();
  }, []);

  return (
    <section class="panel">
      <h3>{t("acc.users")}</h3>
      {editing ? (
        <UserForm key={editing === "new" ? "new" : editing.id} user={editing === "new" ? null : editing} me={me} libraries={libraries}
          onDone={() => {
            setEditing(null);
            load();
          }} />
      ) : (
        <>
          <ul class="acc-users dev-list">
            {users.map((u) => (
              <li key={u.id}>
                <UserAvatar name={u.name} avatar={u.avatar} />
                <span class="dev-text">
                  <span>{u.name}{u.id === me.id ? " (" + t("acc.you") + ")" : ""}</span>
                  <span class="muted small">{u.username + " · " + rightsText(u, libraries)}</span>
                </span>
                {u.jellyfin && <span class="tag tag-muted">Jellyfin</span>}
                <div class="spacer" />
                <button type="button" onClick={() => setEditing(u)}>{t("acc.edit")}</button>
              </li>
            ))}
          </ul>
          <div class="actions">
            <div class="spacer" />
            <button type="button" class="primary" onClick={() => setEditing("new")}>{t("acc.addUser")}</button>
          </div>
        </>
      )}
    </section>
  );
}

function UsersAndInvites({ me }: { me: Me }) {
  const libraries = useLibraries();
  return <><Users me={me} libraries={libraries} /><Invites libraries={libraries} /></>;
}

/** The sections of the page, in the menu on the left: one's own, then the server's (administrators). */
type Section = "profile" | "devices" | "dashboard" | "users" | "keys" | "stats" | "activity" | "tasks" | "backups" | "logs" | SettingsSection;
const OWN: Section[] = ["profile", "devices"];
const SERVER: Section[] = ["dashboard", "users", "keys", ...SETTINGS_SECTIONS, "stats", "activity", "logs", "tasks", "backups"];

const SECTION_ICON: Record<Section, IconName> = {
  profile: "person", devices: "devices", users: "users", keys: "key", dashboard: "dashboard", stats: "chart", activity: "history", tasks: "schedule", backups: "backup", logs: "article",
  libraries: "libraries", sources: "info", playback: "playback", video: "tune", access: "lock", jellyfin: "link",
};

function sectionTitle(s: Section): string {
  if (s === "profile") return t("acc.profile");
  if (s === "devices") return t("acc.devices");
  if (s === "users") return t("acc.users");
  if (s === "keys") return t("keys.title");
  if (s === "tasks") return t("task.title");
  if (s === "activity") return t("act.title");
  if (s === "stats") return t("stats.title");
  if (s === "dashboard") return t("dash.title");
  if (s === "backups") return t("bk.title");
  if (s === "logs") return t("logs.title");
  return t(SECTION_TITLE[s]);
}

/** The section in the address (/account#libraries); a link with a Quick Connect code (?code=), or to
 * #quickconnect (the user menu), opens the devices. */
function sectionInAddress(admin: boolean): Section {
  const s = window.location.hash.replace(/^#/, "") as Section;
  if ((s as string) === "quickconnect") return "devices";
  if (OWN.indexOf(s) !== -1 || (admin && SERVER.indexOf(s) !== -1)) return s;
  return new URLSearchParams(window.location.search).has("code") ? "devices" : "profile";
}

export function Account({ me: first }: { me: Me }) {
  const [me, setMe] = useState(first);
  const [devices, setDevices] = useState(0); // Quick Connect adds a device: the list reloads
  const [section, setSection] = useState<Section>(() => sectionInAddress(first.admin));

  useEffect(() => {
    const onHash = () => setSection(sectionInAddress(me.admin));
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [me.admin]);

  // On a phone the menu is a row that scrolls sideways: the chosen section stays in sight.
  useEffect(() => {
    document.querySelector('.acc-nav-item[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [section]);

  function go(s: Section) {
    history.replaceState(null, "", "#" + s);
    setSection(s);
    window.scrollTo(0, 0);
  }

  const link = (s: Section) => (
    <a key={s} href={"#" + s} class="acc-nav-item" aria-current={s === section ? "page" : undefined}
      onClick={(e) => { e.preventDefault(); go(s); }}><Icon name={SECTION_ICON[s]} />{sectionTitle(s)}</a>
  );
  const isSettings = (SETTINGS_SECTIONS as readonly string[]).indexOf(section) !== -1;

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    window.location.replace("/login");
  }

  return (
    <>
      <header>
        <h1 class="brand"><a href="/"><img src="/static/logo.svg" alt="StreamISO" class="logo" /></a></h1>
        <div class="spacer" />
        <a class="btn" href="/">{t("acc.library")}</a>
        <button type="button" id="logout" onClick={logout}>{t("acc.logout")}</button>
      </header>
      <div class="acc-layout">
        <nav class="acc-nav" aria-label={t("acc.title")}>
          <p class="acc-nav-group">{t("acc.navOwn")}</p>
          {OWN.map(link)}
          {me.admin && <p class="acc-nav-group">{t("acc.navServer")}</p>}
          {me.admin && SERVER.map(link)}
        </nav>
        <main class="acc-page">
          {section === "profile" && <><AvatarSection me={me} onChange={setMe} /><Profile me={me} onChange={setMe} /><Password jellyfin={!!me.jellyfin} /></>}
          {section === "devices" && <><QuickConnect focus={window.location.hash === "#quickconnect"} onDone={() => setDevices((v) => v + 1)} /><Devices everyone={me.admin} version={devices} /></>}
          {section === "users" && me.admin && <UsersAndInvites me={me} />}
          {section === "keys" && me.admin && <ApiKeys />}
          {section === "dashboard" && me.admin && <Dashboard />}
          {section === "stats" && me.admin && <StatsSection />}
          {section === "activity" && me.admin && <Activity />}
          {section === "tasks" && me.admin && <Tasks />}
          {section === "backups" && me.admin && <Backups />}
          {section === "logs" && me.admin && <Logs />}
          {me.admin && (
            <div hidden={!isSettings}>
              <Settings section={isSettings ? (section as SettingsSection) : "libraries"} onSection={go} />
            </div>
          )}
        </main>
      </div>
    </>
  );
}
