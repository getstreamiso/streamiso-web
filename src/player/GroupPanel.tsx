// Watching together (together.ts), as the player page shows it: the panel (the invitation, who watches and who controls, the chat
// and the reactions), the reactions floating up the picture, and the newest messages while the panel is closed.
import { useEffect, useRef, useState } from "preact/hooks";
import { t } from "../shared/i18n";
import type { PlayerController } from "./controller";
import { controllerNames, controls, people, toggledUsers } from "./together";

export const GROUP_ICON = (
  <svg viewBox="0 0 24 24"><path d="M16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm-8 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm0 2c-2.3 0-7 1.2-7 3.5V19h14v-2.5C15 14.2 10.3 13 8 13zm8 0c-.3 0-.6 0-1 .1 1.2.8 2 2 2 3.4V19h6v-2.5c0-2.3-4.7-3.5-7-3.5z" /></svg>
);

function clock(at: number): string {
  const d = new Date(at * 1000);
  return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
}

export function GroupPanel({ ctl }: { ctl: PlayerController }) {
  const s = ctl.s;
  const g = s.group;
  const [text, setText] = useState("");
  const listRef = useRef<HTMLOListElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const count = s.messages.length;

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [count, s.groupOpen]);
  useEffect(() => {
    if (s.groupOpen) inputRef.current?.focus();
  }, [s.groupOpen]);

  if (!s.groupOpen || !g) return null;
  const everyone = people(g);
  const openerId = g.opened_by ? g.opened_by.user.id : 0;

  const send = (e: Event) => {
    e.preventDefault();
    ctl.say(text).then((ok) => {
      if (ok) setText("");
    });
  };

  return (
    <aside id="group" aria-label={t("pl.group")}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          ctl.toggleGroup();
        }
      }}>
      <header>
        <h3>{t("pl.group")}</h3>
        <button type="button" class="close" aria-label={t("grp.close")} title={t("grp.close")} onClick={() => ctl.toggleGroup()}>
          <svg viewBox="0 0 24 24"><path d="M19 6.4 17.6 5 12 10.6 6.4 5 5 6.4 10.6 12 5 17.6 6.4 19l5.6-5.6 5.6 5.6 1.4-1.4-5.6-5.6z" /></svg>
        </button>
      </header>

      {!g.together ? (
        <div class="grp-off">
          <p>{t("grp.offIntro")}</p>
          {g.can_switch ? (
            <button type="button" class="label primary" id="grp-on" onClick={() => ctl.setTogether(true)}>
              {GROUP_ICON}{t("grp.turnOn")}
            </button>
          ) : <p class="hint" id="grp-off-hint">{t("grp.offNotYours")}</p>}
        </div>
      ) : (<>
      <div class="grp-invite">
        <button type="button" class="label" id="grp-invite" onClick={() => ctl.copyInvite()}>
          <svg viewBox="0 0 24 24"><path d="M16 1H4a2 2 0 0 0-2 2v14h2V3h12zm3 4H8a2 2 0 0 0-2 2v14c0 1.1.9 2 2 2h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2zm0 16H8V7h11z" /></svg>
          {t("grp.invite")}
        </button>
        <p class="hint">{t("grp.inviteHelp")}</p>
      </div>

      <section class="grp-people" aria-label={t("grp.watching")}>
        <h4>{t("grp.watching")}</h4>
        {g.can_control && (
          <label class="grp-check">
            <input type="checkbox" id="grp-everyone" checked={g.control.everyone}
              onChange={(e) => ctl.setControl((e.target as HTMLInputElement).checked, g.control.users.map((u) => u.id))} />
            {t("grp.everyone")}
          </label>
        )}
        <ul>
          {everyone.map((p) => (
            <li key={p.id}>
              <span class="name">{p.name}</span>
              {p.id === openerId ? <span class="tag">{t("grp.host")}</span>
                : g.can_control && !g.control.everyone ? (
                  <label class="grp-check small">
                    <input type="checkbox" checked={controls(g, p.id)}
                      onChange={(e) => ctl.setControl(false, toggledUsers(g, p.id, (e.target as HTMLInputElement).checked))} />
                    {t("grp.mayControl")}
                  </label>
                ) : controls(g, p.id) && !g.control.everyone ? <span class="tag">{t("grp.mayControl")}</span> : null}
            </li>
          ))}
        </ul>
        {!g.can_control && <p class="hint" id="grp-readonly">{t("grp.controlledBy", { names: controllerNames(g).join(", ") })}</p>}
      </section>

      <section class="grp-chat" aria-label={t("grp.chat")}>
        <h4>{t("grp.chat")}</h4>
        <ol ref={listRef} aria-live="polite">
          {count === 0 && <li class="empty">{t("grp.noMessages")}</li>}
          {s.messages.map((m) => (
            <li key={m.id} class={m.reaction ? "reaction" : ""}>
              <span class="who">{m.user.name}</span>
              <span class="at">{clock(m.at)}</span>
              {m.reaction ? <span class="emoji">{m.reaction}</span> : <span class="text">{m.text}</span>}
            </li>
          ))}
        </ol>
        <div class="grp-reactions" role="group" aria-label={t("grp.reactions")}>
          {g.reactions.map((r) => (
            <button key={r} type="button" class="emoji" aria-label={r} onClick={() => ctl.react(r)}>{r}</button>
          ))}
        </div>
        <form onSubmit={send}>
          <input ref={inputRef} id="grp-text" type="text" maxLength={500} placeholder={t("grp.placeholder")} aria-label={t("grp.placeholder")}
            value={text} onInput={(e) => setText((e.target as HTMLInputElement).value)} />
          <button type="submit" class="label" disabled={!text.trim()}>{t("grp.send")}</button>
        </form>
      </section>
      {g.can_switch && (
        <button type="button" class="label grp-switch-off" id="grp-off" onClick={() => ctl.setTogether(false)}>{t("grp.turnOff")}</button>
      )}
      </>)}
    </aside>
  );
}

/** The reactions rising over the picture, and the newest messages while the panel is closed. */
export function GroupOverlay({ ctl }: { ctl: PlayerController }) {
  const s = ctl.s;
  return (
    <>
      <div id="floats" aria-hidden="true">
        {s.floats.map((f) => <span key={f.key} class="float" style={{ left: f.left + "%" }}>{f.emoji}</span>)}
      </div>
      {!s.groupOpen && s.notes.length > 0 && (
        <div id="notes" role="status">
          {s.notes.map((m) => (
            <div key={m.id} class="note"><b>{m.user.name}</b> {m.text}</div>
          ))}
        </div>
      )}
    </>
  );
}
