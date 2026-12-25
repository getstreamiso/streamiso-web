// The login page.
import { useEffect, useState } from "preact/hooks";
import { api, errorText, json } from "../shared/api";
import { t } from "../shared/i18n";
import { nextPath } from "../shared/session";

export function Login() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [jellyfin, setJellyfin] = useState(false);

  useEffect(() => {
    api<{ jellyfin_login?: boolean }>("/api/info").then((info) => setJellyfin(!!info.jellyfin_login), () => {});
  }, []);

  async function submit(e: Event) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/api/auth/login", json("POST", { username: username.trim(), password }));
      window.location.replace(nextPath());
    } catch (err) {
      setError(errorText(err, t("acc.loginTitle")));
      setBusy(false);
    }
  }

  return (
    <main class="acc-center">
      <img src="/static/logo.svg" alt="StreamISO" class="acc-logo" />
      <form class="panel acc-panel" onSubmit={submit}>
        <h2>{t("acc.loginTitle")}</h2>
        <label>{t("acc.username")}
          <input id="login-name" type="text" autocomplete="username" autocapitalize="off" spellcheck={false} autofocus required
            value={username} onInput={(e) => setUsername((e.target as HTMLInputElement).value)} />
        </label>
        <label>{t("acc.password")}
          <input id="login-password" type="password" autocomplete="current-password" required value={password}
            onInput={(e) => setPassword((e.target as HTMLInputElement).value)} />
        </label>
        {jellyfin && <p class="muted small">{t("acc.jellyfinHint")}</p>}
        <p class="error" hidden={!error}>{error}</p>
        <div class="actions">
          <div class="spacer" />
          <button type="submit" class="primary" disabled={busy}>{busy ? t("acc.loggingIn") : t("acc.login")}</button>
        </div>
      </form>
    </main>
  );
}
