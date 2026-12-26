import { describe, expect, it } from "vitest";
import { movedSource, sourceRows, toggledSource } from "./Settings";

const choices = ["anilist", "tvdb", "fanart"];

describe("the order of the data sources", () => {
  it("lists the checked sources first, then the others in their default order", () => {
    expect(sourceRows(["fanart", "tvdb"], choices)).toEqual(["fanart", "tvdb", "anilist"]);
  });
  it("moves a source up or down among the checked ones", () => {
    expect(movedSource(["anilist", "tvdb", "fanart"], choices, 2, -1)).toEqual(["anilist", "fanart", "tvdb"]);
    expect(movedSource(["anilist", "tvdb", "fanart"], choices, 0, -1)).toEqual(["anilist", "tvdb", "fanart"]);
    // moving past an unchecked one changes nothing that is saved
    expect(movedSource(["tvdb"], choices, 0, 1)).toEqual(["tvdb"]);
  });
  it("checks a source where it stands, and unchecks one", () => {
    expect(toggledSource(["fanart"], choices, "tvdb", true)).toEqual(["fanart", "tvdb"]);
    expect(toggledSource(["fanart", "tvdb"], choices, "fanart", false)).toEqual(["tvdb"]);
  });
});
