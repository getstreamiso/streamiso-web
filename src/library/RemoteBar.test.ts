import { describe, expect, it } from "vitest";
import { barKey, mySession } from "./RemoteBar";
import { mayStop } from "../shared/StopButton";
import type { SessionView } from "./WatchingNow";

const ana = { user: { id: 1, name: "Ana" } };
const bia = { user: { id: 2, name: "Bia" } };
const session = (id: string, disc: string | null, opener: typeof ana | null): SessionView =>
  ({ id, disc: disc ? { id: disc, title: "Disc " + disc } : null, opened_by: opener, viewers: [], together: false });

describe("the remote bar", () => {
  it("is for a disc the user opened", () => {
    const list = [session("1", "a", bia), session("2", "b", ana)];
    expect(mySession(list, 1, "")?.id).toBe("2");
    expect(mySession(list, 3, "")).toBeNull();
  });
  it("is not for a session with nothing open", () => {
    expect(mySession([session("1", null, ana)], 1, "")).toBeNull();
  });
  it("stays closed for that disc only", () => {
    const s = session("2", "b", ana);
    expect(mySession([s], 1, barKey(s))).toBeNull();
    expect(mySession([session("2", "c", ana)], 1, barKey(s))?.id).toBe("2");
  });
});

describe("stopping a disc from Watching now", () => {
  it("is for its opener and the administrators, and for anyone when nobody is known to have opened it", () => {
    const s = session("1", "a", ana);
    expect(mayStop(s, { id: 1, admin: false })).toBe(true);
    expect(mayStop(s, { id: 2, admin: false })).toBe(false);
    expect(mayStop(s, { id: 2, admin: true })).toBe(true);
    expect(mayStop(session("1", "a", null), { id: 2, admin: false })).toBe(true);
  });
});
