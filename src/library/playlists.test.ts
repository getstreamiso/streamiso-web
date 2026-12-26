import { describe, expect, it } from "vitest";
import { itemLabel, moved, refs, totalTime } from "./playlists";
import type { PlaylistItem } from "../shared/types";

const item = (change: Partial<PlaylistItem>): PlaylistItem => ({
  disc: "a", title: 0, chapter: 0, track: 0, missing: false, disc_title: "Friends S02 D1", kind: "dvd", ...change,
});

describe("a playlist's items", () => {
  it("are named by what they play", () => {
    expect(itemLabel(item({}))).toEqual({ main: "Friends S02 D1", sub: "" });
    expect(itemLabel(item({ title: 3, episode: 2, name: "The One" }))).toEqual({ main: "Episode 2 · The One", sub: "Friends S02 D1" });
    expect(itemLabel(item({ title: 5 })).main).toBe("Title 5");
    expect(itemLabel(item({ title: 1, chapter: 4 })).main).toBe("Title 1 · Chapter 4");
    expect(itemLabel(item({ track: 2, name: "So What", kind: "cd" })).main).toBe("So What");
    expect(itemLabel(item({ track: 7, name: "" })).main).toBe("Track 7");
    expect(itemLabel(item({ missing: true, disc_title: undefined })).sub).toBe("Not in the library now");
  });

  it("move one place at a time, not past the edges", () => {
    expect(moved([1, 2, 3], 0, 1)).toEqual([2, 1, 3]);
    expect(moved([1, 2, 3], 2, -1)).toEqual([1, 3, 2]);
    const list = [1, 2, 3];
    expect(moved(list, 0, -1)).toBe(list);
    expect(moved(list, 2, 1)).toBe(list);
  });

  it("go back to the server as what they play", () => {
    expect(refs([item({ track: 2, name: "x", duration: 60 })])).toEqual([{ disc: "a", title: 0, chapter: 0, track: 2 }]);
  });

  it("add up to a length when each one's is known", () => {
    expect(totalTime([item({ title: 1, duration: 60 }), item({ track: 1, duration: 30 }), item({ missing: true })])).toBe(90);
    expect(totalTime([item({ title: 1, duration: 60 }), item({})])).toBeNull();
  });
});
