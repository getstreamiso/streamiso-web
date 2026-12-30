// The settings screen (administrators only): the libraries, metadata, video quality, DVDs, the server's names
// and the login with Jellyfin accounts. This screen decides them (GET and PUT
// /api/settings).
import { useEffect, useState } from "preact/hooks";
import type { ComponentChildren } from "preact";
import { api, errorText, json } from "../shared/api";
import { t } from "../shared/i18n";
import { SaveButton, useSave } from "../shared/SaveButton";
import { LibraryEditor } from "./Libraries";
import { ThumbsProgress } from "./ThumbsProgress";
import type { Library } from "./Libraries";

export interface SettingsValues {
  tmdb_key: string;
  tmdb_language: string;
  musicbrainz_contact: string;
  tvdb_key: string;
  tvdb_pin: string;
  fanart_key: string;
  omdb_key: string;
  source_order: SourceOrder;
  tvdb_episode_order: string;
  stream_resolution: string;
  bluray_resolution: string;
  stream_fps: number;
  stream_bitrate: number;
  bluray_bitrate: number;
  video_encoder: string;
  encoder_threads: number;
  player_sessions: number;
  autoplay_next: boolean;
  stream_keyint: number;
  h264_profile: string;
  deinterlace: string;
  dvd_menu_language: string;
  dvd_audio_language: string;
  dvd_subtitle_language: string;
  server_name: string;
  allowed_hosts: string[];
  public_url: string;
  player_url: string;
  jellyfin_url: string;
  jellyfin_login: boolean;
  jellyfin_admins: boolean;
  dlna_user: number;
  libraries: Library[];
}

/**
 * The credit a data source asks for, under its name: its logo (TMDB, TVDB), and its words with a link. TMDB and
 * TVDB require theirs; the others' are a courtesy, and MusicBrainz's data license asks for credit.
 */
function SourceCredit({ href, text, logo, logoAlt }: { href: string; text: string; logo?: string; logoAlt?: string }) {
  return (
    <p class="src-credit muted small">
      {logo && <a href={href} target="_blank" rel="noopener noreferrer"><img src={logo} alt={logoAlt} /></a>}
      <span>{text} <a href={href} target="_blank" rel="noopener noreferrer">{href.replace(/^https:\/\/(www\.)?/, "").replace(/\/$/, "")}</a></span>
    </p>
  );
}

/** The order the data sources are asked in, for each kind of data (see SourceOrderList). */
export interface SourceOrder {
  details: string[];
  episodes: string[];
  logos: string[];
  backdrops: string[];
  characters: string[];
}

/** The words on the graphics chip, for what the player found and the choice saved; null for none. */
export function encoderNote(gpu: string, choice: string): "encoder.ok" | "encoder.none" | "encoder.failed" | null {
  if (choice === "cpu" || gpu === "off") return null;
  return gpu === "ok" ? "encoder.ok" : gpu === "none" ? "encoder.none" : "encoder.failed";
}

interface SettingsAnswer {
  settings: SettingsValues;
  /** What the player found of the graphics chip, and what encodes; both "" with an older player. */
  encoder?: { gpu: string; in_use: string };
  choices: { h264_profile: string[]; video_encoder?: string[]; deinterlace: string[]; library_kind: string[];
    source_order: Record<keyof SourceOrder, string[]>; tvdb_episode_order: string[] };
}

export const loadSettings = () => api<SettingsAnswer>("/api/settings");

export const saveSettings = (change: Partial<SettingsValues>) =>
  api<SettingsAnswer>("/api/settings", json("PUT", change));

/** What differs from the settings loaded: only that is sent, so a save does not put back what another screen (the
 * activity log's days) or another administrator changed since. */
export function changedSettings<T extends object>(from: T, to: T): Partial<T> {
  const out: Partial<T> = {};
  for (const k of Object.keys(to) as (keyof T)[]) {
    if (JSON.stringify(from[k]) !== JSON.stringify(to[k])) out[k] = to[k];
  }
  return out;
}

const TMDB_LANGUAGES = ["en-US", "en-GB", "pt-BR", "pt-PT", "es-ES", "es-MX", "fr-FR", "de-DE", "it-IT", "ja-JP"];
const DISC_LANGUAGES = ["pt", "en", "es", "fr", "de", "it", "ja"];
const RESOLUTIONS = ["640x360", "854x480", "1024x576", "1280x720", "1920x1080"];

function text(e: Event): string {
  return (e.target as HTMLInputElement).value;
}

/** A field with its label and what it does. */
export function Field({ id, help, children }: { id: string; help?: string; children: ComponentChildren }) {
  return (
    <div class="set-field">
      <label for={"set-" + id}>{t(("field." + id) as "field.tmdb_key")}</label>
      {children}
      {help && <p class="muted small">{help}</p>}
    </div>
  );
}

/** The lists the text fields suggest from. */
export function Suggestions() {
  return (
    <>
      <datalist id="tmdb-languages">{TMDB_LANGUAGES.map((l) => <option key={l} value={l} />)}</datalist>
      <datalist id="disc-languages">{DISC_LANGUAGES.map((l) => <option key={l} value={l} />)}</datalist>
      <datalist id="resolutions">{RESOLUTIONS.map((r) => <option key={r} value={r} />)}</datalist>
    </>
  );
}

/** The three DVD language fields (also a step of the setup). */
export function DiscLanguages({ values, set }: { values: SettingsValues; set(change: Partial<SettingsValues>): void }) {
  const one = (id: "dvd_menu_language" | "dvd_audio_language" | "dvd_subtitle_language") => (
    <Field id={id}>
      <input id={"set-" + id} type="text" list="disc-languages" maxLength={3} placeholder={t("set.discDecides")}
        value={values[id]} onInput={(e) => set({ [id]: text(e).trim().toLowerCase() })} />
    </Field>
  );
  return (
    <>
      {one("dvd_menu_language")}
      {one("dvd_audio_language")}
      {one("dvd_subtitle_language")}
      <p class="muted small">{t("set.discLanguagesHelp")}</p>
    </>
  );
}

/** The TMDB fields (also a step of the setup). */
export function TmdbFields({ values, set }: { values: SettingsValues; set(change: Partial<SettingsValues>): void }) {
  return (
    <>
      <Field id="tmdb_key" help={t("set.tmdbKeyHelp")}>
        <input id="set-tmdb_key" type="password" autocomplete="off" spellcheck={false} value={values.tmdb_key}
          onInput={(e) => set({ tmdb_key: text(e).trim() })} />
      </Field>
      <Field id="tmdb_language" help={t("set.tmdbLanguageHelp")}>
        <input id="set-tmdb_language" type="text" list="tmdb-languages" required maxLength={5} value={values.tmdb_language}
          onInput={(e) => set({ tmdb_language: text(e).trim() })} />
      </Field>
    </>
  );
}

/** The contact for MusicBrainz (also in the setup, when a library has audio CDs). */
export function ContactField({ values, set }: { values: SettingsValues; set(change: Partial<SettingsValues>): void }) {
  return (
    <Field id="musicbrainz_contact" help={t("set.contactHelp")}>
      <input id="set-musicbrainz_contact" type="text" maxLength={200} value={values.musicbrainz_contact}
        onInput={(e) => set({ musicbrainz_contact: text(e) })} />
    </Field>
  );
}

const SOURCE_NAMES: Record<string, string> = { tmdb: "TMDB", tvdb: "TVDB", fanart: "fanart.tv", anilist: "AniList" };
const SOURCE_LISTS: (keyof SourceOrder)[] = ["details", "episodes", "logos", "backdrops", "characters"];

/** The rows of a source list: the checked sources in their order, then the others in their default order. */
export function sourceRows(value: string[], choices: string[]): string[] {
  return [...value, ...choices.filter((c) => !value.includes(c))];
}

/** The checked sources after moving row i by one (-1 up, 1 down). */
export function movedSource(value: string[], choices: string[], i: number, by: number): string[] {
  const rows = sourceRows(value, choices);
  if (i + by < 0 || i + by >= rows.length) return value;
  [rows[i], rows[i + by]] = [rows[i + by], rows[i]];
  return rows.filter((s) => value.includes(s));
}

/** The checked sources after checking or unchecking one: it keeps its place among the rows. */
export function toggledSource(value: string[], choices: string[], source: string, checked: boolean): string[] {
  const on = new Set(value);
  if (checked) on.add(source);
  else on.delete(source);
  return sourceRows(value, choices).filter((s) => on.has(s));
}

/** One kind of data's sources, as Jellyfin lists a library's fetchers: checked ones are asked, top first; the
 * arrows move a source up or down. Unchecked ones come after the checked, in their default order. */
export function SourceOrderList({ name, value, choices, keyless, onChange }: {
  name: keyof SourceOrder; value: string[]; choices: string[]; keyless: (source: string) => boolean;
  onChange(list: string[]): void;
}) {
  const rows = sourceRows(value, choices);
  const fixed = (s: string) => name === "details" && s === "tmdb"; // TMDB finds the titles
  const move = (i: number, by: number) => onChange(movedSource(value, choices, i, by));
  const toggle = (s: string, checked: boolean) => onChange(toggledSource(value, choices, s, checked));
  return (
    <div class="src-order">
      <h5>{t(("src." + name) as "src.details")}</h5>
      <ol>
        {rows.map((s, i) => (
          <li key={s} class={value.includes(s) ? "" : "off"}>
            <label class="check">
              <input type="checkbox" checked={value.includes(s)} disabled={fixed(s)}
                onChange={(e) => toggle(s, (e.target as HTMLInputElement).checked)} /> {SOURCE_NAMES[s] ?? s}
              {keyless(s) && <span class="muted small"> · {t("src.noKey")}</span>}
            </label>
            <button type="button" class="icon" aria-label={t("src.up", { name: SOURCE_NAMES[s] ?? s })} disabled={i === 0}
              onClick={() => move(i, -1)}>↑</button>
            <button type="button" class="icon" aria-label={t("src.down", { name: SOURCE_NAMES[s] ?? s })} disabled={i === rows.length - 1}
              onClick={() => move(i, 1)}>↓</button>
          </li>
        ))}
      </ol>
      <p class="muted small">{t(("src." + name + "Help") as "src.detailsHelp")}</p>
    </div>
  );
}

/** DLNA: the account a TV's own player browses the library as, or none (off). */
function DLNAField({ value, set }: { value: number; set: (v: Partial<SettingsValues>) => void }) {
  const [users, setUsers] = useState<{ id: number; name: string; username: string }[]>([]);
  useEffect(() => {
    api<{ users: { id: number; name: string; username: string }[] }>("/api/users").then((r) => setUsers(r.users), () => {});
  }, []);
  return (
    <Field id="dlna_user" help={t("set.dlnaHelp")}>
      <select id="set-dlna_user" value={String(value)} onChange={(e) => set({ dlna_user: Number(text(e)) })}>
        <option value="0">{t("set.dlnaOff")}</option>
        {users.map((u) => <option key={u.id} value={String(u.id)}>{u.name || u.username}</option>)}
      </select>
    </Field>
  );
}

/** The Jellyfin server whose users may log in, with a button that checks the address. */
function JellyfinFields({ values, set }: { values: SettingsValues; set(change: Partial<SettingsValues>): void }) {
  const [test, setTest] = useState({ text: "", error: false });

  async function check() {
    setTest({ text: t("set.jellyfinTesting"), error: false });
    try {
      const res = await api<{ name: string; version: string }>("/api/settings/jellyfin/test", json("POST", { url: values.jellyfin_url }));
      setTest({ text: t("set.jellyfinFound", { name: res.name, version: res.version }), error: false });
    } catch (err) {
      setTest({ text: errorText(err, t("set.jellyfinNotFound")), error: true });
    }
  }

  return (
    <>
      <p class="muted small">{t("set.jellyfinIntro")}</p>
      <Field id="jellyfin_url" help={t("set.jellyfinUrlHelp")}>
        <div class="set-inline">
          <input id="set-jellyfin_url" type="url" spellcheck={false} placeholder="http://192.168.0.10:8096" value={values.jellyfin_url}
            onInput={(e) => { set({ jellyfin_url: text(e).trim() }); setTest({ text: "", error: false }); }} />
          <button type="button" disabled={!values.jellyfin_url} onClick={check}>{t("set.jellyfinTest")}</button>
        </div>
      </Field>
      <p class={test.error ? "error" : "acc-ok"} hidden={!test.text}>{test.text}</p>
      <label class="check"><input type="checkbox" checked={values.jellyfin_login}
        onChange={(e) => set({ jellyfin_login: (e.target as HTMLInputElement).checked })} /> {t("field.jellyfin_login")}</label>
      <label class="check" hidden={!values.jellyfin_login}><input type="checkbox" checked={values.jellyfin_admins}
        onChange={(e) => set({ jellyfin_admins: (e.target as HTMLInputElement).checked })} /> {t("field.jellyfin_admins")}</label>
    </>
  );
}

/** What encodes the video now, and why the graphics chip does not. choice is the one saved. */
function EncoderNote({ encoder, choice }: { encoder?: { gpu: string; in_use: string }; choice: string }) {
  if (!encoder?.gpu) return null;
  const note = encoderNote(encoder.gpu, choice);
  return (
    <p class="small" id="encoder-note">
      {encoder.in_use && <>{t("encoder.inUse", { what: t(encoder.in_use === "gpu" ? "encoder.gpu" : "encoder.cpu") })} </>}
      {note && <span class={choice === "gpu" && encoder.gpu !== "ok" ? "error" : "muted"}>{t(note)}</span>}
    </p>
  );
}

/** The parts of the settings, a section of the account page each. */
export const SETTINGS_SECTIONS = ["libraries", "sources", "playback", "video", "access", "jellyfin"] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

export const SECTION_TITLE: Record<SettingsSection, "set.libraries" | "set.sources" | "set.playback" | "set.video" | "set.access" | "set.jellyfin"> = {
  libraries: "set.libraries", sources: "set.sources", playback: "set.playback", video: "set.video", access: "set.access", jellyfin: "set.jellyfin",
};

/** The settings: one form, of which only the section chosen shows. It stays on the page while another section
 * shows, so what was changed and not yet saved stays, and Save saves every section. */
export function Settings({ section, onSection }: { section: SettingsSection; onSection(s: SettingsSection): void }) {
  const [answer, setAnswer] = useState<SettingsAnswer | null>(null);
  const [values, setValues] = useState<SettingsValues | null>(null);
  const [hosts, setHosts] = useState("");
  const [note, setNote] = useState({ text: "", error: false });
  const saving = useSave();

  function show(a: SettingsAnswer) {
    setAnswer(a);
    setValues(a.settings);
    setHosts(a.settings.allowed_hosts.join("\n"));
  }

  useEffect(() => {
    loadSettings().then(show, (err) => setNote({ text: errorText(err, t("set.loadFailed")), error: true }));
  }, []);

  if (!values || !answer) {
    return (
      <section class="panel" id="settings">
        <h3>{t(SECTION_TITLE[section])}</h3>
        <p class={note.error ? "error" : "muted"}>{note.text || t("loading")}</p>
      </section>
    );
  }

  const set = (change: Partial<SettingsValues>) => setValues({ ...values, ...change });
  const number = (id: "stream_bitrate" | "bluray_bitrate" | "encoder_threads" | "player_sessions" | "stream_keyint",
    min: number, max: number, step = 1) => (
    <input id={"set-" + id} type="number" required min={min} max={max} step={step} value={values[id]}
      onInput={(e) => set({ [id]: Number(text(e)) })} />
  );

  async function save(e: Event) {
    e.preventDefault();
    // A field left invalid in another section: to it (the browser would not say why nothing happens).
    const bad = (e.currentTarget as HTMLFormElement).querySelector<HTMLInputElement>(":invalid");
    if (bad) {
      const where = (bad.closest("[data-section]") as HTMLElement | null)?.dataset.section as SettingsSection | undefined;
      if (where && where !== section) onSection(where);
      setTimeout(() => bad.reportValidity(), 0);
      return;
    }
    setNote({ text: "", error: false });
    const change = changedSettings(answer!.settings, { ...values!, allowed_hosts: hosts.split(/[\s,]+/).filter(Boolean) });
    await saving.run(() => saveSettings(change).then(show, (err) => {
      setNote({ text: errorText(err, t("ed.saveFailed")), error: true }); // why: the field to fix
      throw err;
    }));
  }

  return (
    <form class="panel" id="settings" onSubmit={save} autocomplete="off" noValidate>
      <h3>{t(SECTION_TITLE[section])}</h3>
      <Suggestions />

      <div data-section="libraries" hidden={section !== "libraries"}>
      <p class="muted small">{t("set.librariesIntro")}</p>
      <LibraryEditor libraries={values.libraries} kinds={answer.choices.library_kind}
        onChange={(libraries) => set({ libraries })} />
      <h4>{t("thumbs.title")}</h4>
      <ThumbsProgress />
      </div>

      <div data-section="sources" hidden={section !== "sources"}>
      <p class="muted small">{t("src.intro")}</p>
      <h4>TMDB</h4>
      <SourceCredit href="https://www.themoviedb.org/" logo="/static/credits/tmdb.svg" logoAlt="TMDB" text={t("src.creditTmdb")} />
      <TmdbFields values={values} set={set} />
      <h4>TVDB</h4>
      <SourceCredit href="https://thetvdb.com/subscribe" logo="/static/credits/tvdb.png" logoAlt="TheTVDB" text={t("src.creditTvdb")} />
      <Field id="tvdb_key" help={t("set.tvdbKeyHelp")}>
        <input id="set-tvdb_key" type="password" autocomplete="off" spellcheck={false} maxLength={200} value={values.tvdb_key}
          onInput={(e) => set({ tvdb_key: text(e).trim() })} />
      </Field>
      <Field id="tvdb_pin" help={t("set.tvdbPinHelp")}>
        <input id="set-tvdb_pin" type="password" autocomplete="off" spellcheck={false} maxLength={200} value={values.tvdb_pin}
          onInput={(e) => set({ tvdb_pin: text(e).trim() })} />
      </Field>
      <Field id="tvdb_episode_order" help={t("set.tvdbEpisodeOrderHelp")}>
        <select id="set-tvdb_episode_order" value={values.tvdb_episode_order}
          onChange={(e) => set({ tvdb_episode_order: (e.target as HTMLSelectElement).value })}>
          {answer.choices.tvdb_episode_order.map((o) => <option key={o} value={o}>{t(("src.order." + o) as "src.order.aired")}</option>)}
        </select>
      </Field>
      <h4>fanart.tv</h4>
      <SourceCredit href="https://fanart.tv/" text={t("src.creditFanart")} />
      <Field id="fanart_key" help={t("set.fanartKeyHelp")}>
        <input id="set-fanart_key" type="password" autocomplete="off" spellcheck={false} maxLength={200} value={values.fanart_key}
          onInput={(e) => set({ fanart_key: text(e).trim() })} />
      </Field>
      <h4>OMDb</h4>
      <SourceCredit href="https://www.omdbapi.com/" text={t("src.creditOmdb")} />
      <Field id="omdb_key" help={t("set.omdbKeyHelp")}>
        <input id="set-omdb_key" type="password" autocomplete="off" spellcheck={false} maxLength={200} value={values.omdb_key}
          onInput={(e) => set({ omdb_key: text(e).trim() })} />
      </Field>
      <h4>MusicBrainz</h4>
      <SourceCredit href="https://musicbrainz.org/" text={t("src.creditMusicbrainz")} />
      <ContactField values={values} set={set} />
      <h4>AniList</h4>
      <SourceCredit href="https://anilist.co/" text={t("src.anilist")} />
      <h4>{t("src.orderTitle")}</h4>
      <p class="muted small">{t("src.orderIntro")}</p>
      <div class="src-orders">
        {SOURCE_LISTS.map((name) => (
          <SourceOrderList key={name} name={name} value={values.source_order[name]} choices={answer.choices.source_order[name]}
            keyless={(s) => (s === "tvdb" && !values.tvdb_key) || (s === "fanart" && !values.fanart_key) || (s === "tmdb" && !values.tmdb_key)}
            onChange={(list) => set({ source_order: { ...values.source_order, [name]: list } })} />
        ))}
      </div>
      </div>

      <div data-section="playback" hidden={section !== "playback"}>
      <div class="set-grid">
        <div class="set-field">
          <label class="check"><input id="set-autoplay_next" type="checkbox" checked={values.autoplay_next}
            onChange={(e) => set({ autoplay_next: (e.target as HTMLInputElement).checked })} /> {t("field.autoplay_next")}</label>
          <p class="muted small">{t("set.autoplayHelp")}</p>
        </div>
        <Field id="player_sessions" help={t("set.sessionsHelp")}>{number("player_sessions", 1, 8)}</Field>
      </div>
      <h4>{t("set.discLanguages")}</h4>
      <p class="muted small">{t("set.nextDisc")}</p>
      <div class="set-grid set-grid-3">
        <DiscLanguages values={values} set={set} />
      </div>
      </div>

      <div data-section="video" hidden={section !== "video"}>
      <p class="muted small">{t("set.videoIntro")} {t("set.nextDisc")}</p>
      <div class="set-grid">
        <Field id="stream_resolution" help={t("set.resolutionHelp")}>
          <input id="set-stream_resolution" type="text" list="resolutions" required value={values.stream_resolution}
            onInput={(e) => set({ stream_resolution: text(e).trim() })} />
        </Field>
        <Field id="bluray_resolution" help={t("set.blurayResolutionHelp")}>
          <input id="set-bluray_resolution" type="text" list="resolutions" placeholder={t("set.sameAsDvd")}
            value={values.bluray_resolution} onInput={(e) => set({ bluray_resolution: text(e).trim() })} />
        </Field>
        {answer.choices.video_encoder && <Field id="video_encoder" help={t("set.encoderHelp")}>
          <select id="set-video_encoder" value={values.video_encoder} onChange={(e) => set({ video_encoder: text(e) })}>
            {answer.choices.video_encoder.map((c) => <option key={c} value={c}>{t(("encoder." + c) as "encoder.auto")}</option>)}
          </select>
          <EncoderNote encoder={answer.encoder} choice={answer.settings.video_encoder} />
        </Field>}
        <Field id="stream_fps" help={t("set.fpsHelp")}>{
          <select id="set-stream_fps" value={values.stream_fps} onChange={(e) => set({ stream_fps: Number(text(e)) })}>
            {/* a limit set through the API shows too */}
            {[0, 30, 25, values.stream_fps].filter((n, i, all) => all.indexOf(n) === i).map((n) =>
              <option key={n} value={n}>{n ? t("fps.most", { n }) : t("fps.auto")}</option>)}
          </select>
        }</Field>
        <Field id="encoder_threads" help={t("set.threadsHelp")}>{number("encoder_threads", 1, 64)}</Field>
        <Field id="stream_bitrate" help={t("set.bitrateHelp")}>{number("stream_bitrate", 300, 100000, 100)}</Field>
        <Field id="bluray_bitrate" help={t("set.blurayBitrateHelp")}>{number("bluray_bitrate", 300, 100000, 100)}</Field>
        <Field id="h264_profile" help={t("set.profileHelp")}>
          <select id="set-h264_profile" value={values.h264_profile} onChange={(e) => set({ h264_profile: text(e) })}>
            {answer.choices.h264_profile.map((p) => <option key={p} value={p}>{t(("profile." + p) as "profile.baseline")}</option>)}
          </select>
        </Field>
        <Field id="stream_keyint" help={t("set.keyintHelp")}>{number("stream_keyint", 0, 600)}</Field>
        <Field id="deinterlace" help={t("set.deinterlaceHelp")}>
          <select id="set-deinterlace" value={values.deinterlace} onChange={(e) => set({ deinterlace: text(e) })}>
            {answer.choices.deinterlace.map((m) => <option key={m} value={m}>{t(("deint." + m) as "deint.yadif")}</option>)}
          </select>
        </Field>
      </div>
      </div>

      <div data-section="access" hidden={section !== "access"}>
      <Field id="server_name" help={t("set.serverNameHelp")}>
        <input id="set-server_name" type="text" maxLength={60} placeholder="StreamISO" value={values.server_name}
          onInput={(e) => set({ server_name: text(e) })} />
      </Field>
      <Field id="allowed_hosts" help={t("set.hostsHelp")}>
        <textarea id="set-allowed_hosts" rows={3} spellcheck={false} placeholder="streamiso.example.com" value={hosts}
          onInput={(e) => setHosts(text(e))} />
      </Field>
      <Field id="public_url" help={t("set.publicUrlHelp")}>
        <input id="set-public_url" type="url" spellcheck={false} placeholder="https://streamiso.example.com" value={values.public_url}
          onInput={(e) => set({ public_url: text(e).trim() })} />
      </Field>
      <Field id="player_url" help={t("set.playerUrlHelp")}>
        <input id="set-player_url" type="url" spellcheck={false} placeholder="https://player.example.com" value={values.player_url}
          onInput={(e) => set({ player_url: text(e).trim() })} />
      </Field>
      <DLNAField value={values.dlna_user} set={set} />
      </div>

      <div data-section="jellyfin" hidden={section !== "jellyfin"}>
      <JellyfinFields values={values} set={set} />
      </div>

      <p class={note.error ? "error" : "acc-ok"} hidden={!note.text}>{note.text}</p>
      <div class="actions">
        <div class="spacer" />
        <SaveButton state={saving.state} />
      </div>
    </form>
  );
}
