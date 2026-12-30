import { describe, expect, it } from "vitest";
import type { Group, GroupMessage } from "./together";
import { controllerNames, controls, inviteLink, KEPT, mergeMessages, ownVolume, people, toggledUsers } from "./together";

const ana = { id: 1, name: "Ana" };
const bia = { id: 2, name: "Bia" };
const caio = { id: 3, name: "Caio" };

function group(change: Partial<Group> = {}): Group {
  return {
    id: "1", opened_by: { user: ana }, viewers: [{ user: ana }, { user: bia }],
    together: true, control: { everyone: true, users: [] }, can_control: true, can_set_control: true, can_switch: true, messages: [], last: 0, reactions: ["🔥"],
    ...change,
  };
}

function msg(id: number): GroupMessage {
  return { id, user: bia, at: 1798290761, text: "m" + id, reaction: null };
}

describe("watching together", () => {
  it("keeps each message once, and only the last ones", () => {
    expect(mergeMessages([msg(1), msg(2)], [msg(2), msg(3)]).map((m) => m.id)).toEqual([1, 2, 3]);
    const many = Array.from({ length: KEPT + 5 }, (_, i) => msg(i + 1));
    const kept = mergeMessages([], many);
    expect(kept.length).toBe(KEPT);
    expect(kept[0].id).toBe(6);
  });

  it("lists everyone once: the opener, who watches, who was let control it", () => {
    const g = group({ control: { everyone: false, users: [caio] } });
    expect(people(g).map((p) => p.name)).toEqual(["Ana", "Bia", "Caio"]);
  });

  it("says who controls", () => {
    expect(controls(group(), 2)).toBe(true);
    const own = group({ control: { everyone: false, users: [caio] } });
    expect(controls(own, 1)).toBe(true);
    expect(controls(own, 2)).toBe(false);
    expect(controls(own, 3)).toBe(true);
    expect(controllerNames(own)).toEqual(["Ana", "Caio"]);
  });

  it("adds and takes away a user who may control", () => {
    const g = group({ control: { everyone: false, users: [caio] } });
    expect(toggledUsers(g, 2, true)).toEqual([3, 2]);
    expect(toggledUsers(g, 3, false)).toEqual([]);
  });

  it("invites with the session's player page", () => {
    expect(inviteLink("http://nas:8080", "2")).toBe("http://nas:8080/player?session=2");
  });
});

describe("ownVolume", () => {
  it("is each device's own watching together, and for who does not control the session", () => {
    expect(ownVolume(group())).toBe(true);
    expect(ownVolume(group({ together: false, can_control: false }))).toBe(true);
    expect(ownVolume(group({ together: false }))).toBe(false);
  });
});
