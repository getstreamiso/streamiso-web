// Watching together (docs/API.md): the session's group as GET /api/sessions/<id>/group gives it, and what the
// player page works out from it. Kept apart from the controller so it can be tested without a page.

export interface GroupUser {
  id: number;
  name: string;
}

export interface GroupMessage {
  id: number;
  user: GroupUser;
  at: number;
  text: string | null;
  reaction: string | null;
}

export interface Group {
  id: string;
  opened_by: { user: GroupUser } | null;
  viewers: { user: GroupUser }[];
  /** Watching together is on: off, only the opener controls the session and there is no chat. */
  together: boolean;
  control: { everyone: boolean; users: GroupUser[] };
  can_control: boolean;
  /** The caller decides who controls the session (whoever opened it). */
  can_set_control: boolean;
  /** The caller turns watching together on and off (the opener, an administrator). */
  can_switch: boolean;
  messages: GroupMessage[];
  last: number;
  reactions: string[];
}

/** The messages the page keeps, as the server does: the last 200. */
export const KEPT = 200;

/** The messages kept, then the new ones; one already there is not added twice. */
export function mergeMessages(kept: GroupMessage[], incoming: GroupMessage[]): GroupMessage[] {
  if (!incoming.length) return kept;
  const seen = new Set(kept.map((m) => m.id));
  const all = kept.concat(incoming.filter((m) => !seen.has(m.id)));
  return all.length > KEPT ? all.slice(all.length - KEPT) : all;
}

/** Everyone in the group, once each: who opened the disc first, then who watches, then who was let control it. */
export function people(g: Group): GroupUser[] {
  const out: GroupUser[] = [];
  const add = (u: GroupUser) => {
    if (!out.some((p) => p.id === u.id)) out.push(u);
  };
  if (g.opened_by) add(g.opened_by.user);
  for (const v of g.viewers) add(v.user);
  for (const u of g.control.users) add(u);
  return out;
}

/** Whether a user controls the session (the administrators too, which the group does not say). */
export function controls(g: Group, id: number): boolean {
  if (g.control.everyone) return true;
  if (g.opened_by && g.opened_by.user.id === id) return true;
  return g.control.users.some((u) => u.id === id);
}

/** Who controls the session, by name, for a viewer who does not: the opener, then whoever was let. */
export function controllerNames(g: Group): string[] {
  const names: string[] = [];
  if (g.opened_by) names.push(g.opened_by.user.name);
  for (const u of g.control.users) if (names.indexOf(u.name) === -1) names.push(u.name);
  return names;
}

/** The ids let control the session once one is added or taken away (the opener never needs to be named). */
export function toggledUsers(g: Group, id: number, on: boolean): number[] {
  const ids = g.control.users.map((u) => u.id).filter((x) => x !== id);
  if (on) ids.push(id);
  return ids;
}

/** The address that invites someone to the session: its player page. */
export function inviteLink(origin: string, session: string): string {
  return origin + "/player?session=" + encodeURIComponent(session);
}

/**
 * Whether the volume is each device's own, set in its page: watching together, and for whoever does not control the
 * session. Else it is the session's, which its remote control changes too.
 */
export function ownVolume(g: Pick<Group, "together" | "can_control">): boolean {
  return g.together || !g.can_control;
}
