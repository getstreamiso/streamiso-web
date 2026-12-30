import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { freshPlace, keepPlace, openedFrom, placeOf } from "./place";

/** A window and a document with only what the places use. */
function at(path: string, scrollY = 0) {
  vi.stubGlobal("window", { location: { pathname: path, search: "" }, scrollY });
  vi.stubGlobal("document", { activeElement: null, querySelectorAll: () => [] });
}

beforeEach(() => {
  const kept: Record<string, string> = {};
  vi.stubGlobal("sessionStorage", { getItem: (k: string) => kept[k] ?? null, setItem: (k: string, v: string) => { kept[k] = v; } });
});
afterEach(() => vi.unstubAllGlobals());

describe("the places the pages were left at", () => {
  it("come back by address, with the season open and where each was opened from", () => {
    at("/all", 900);
    keepPlace("friends|2");
    freshPlace("/genre/Drama");
    expect(placeOf("/all")).toMatchObject({ top: 900, open: "friends|2" });
    expect(placeOf("/genre/Drama")).toBeNull(); // just opened: at its top
    expect(openedFrom("/genre/Drama")).toBe("/all");
    at("/genre/Drama", 300);
    keepPlace();
    expect(placeOf("/genre/Drama")?.top).toBe(300);
    expect(openedFrom("/genre/Drama")).toBe("/all"); // still, after it was kept
  });
  it("start over when a page is opened again", () => {
    at("/all");
    freshPlace("/disc/a");
    at("/disc/a", 500);
    keepPlace();
    at("/all");
    freshPlace("/disc/a");
    expect(placeOf("/disc/a")).toBeNull();
  });
  it("never lead to another site, and need no storage", () => {
    sessionStorage.setItem("streamisoPlaces", JSON.stringify({ "/disc/a": { top: 0, nth: 0, from: "//evil.example" } }));
    expect(openedFrom("/disc/a")).toBeNull();
    vi.stubGlobal("sessionStorage", undefined);
    at("/all", 10);
    keepPlace();
    expect(placeOf("/all")).toBeNull();
  });
});
