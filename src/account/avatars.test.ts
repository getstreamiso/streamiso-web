import { describe, expect, it } from "vitest";
import { setLang } from "../shared/i18n";
import type { AvatarItem } from "./Avatars";
import { avatarLabel, avatarSources, groupAvatars } from "./Avatars";

const av = (id: string, name: string, title: string, role = ""): AvatarItem => ({ id, name, role, title, image: "/api/avatars/" + id + "/image" });

const list = [
  av("tmdb-1", "Keanu Reeves", "Matrix", "Neo"),
  av("tmdb-2", "Carrie-Anne Moss", "Matrix", "Trinity"),
  av("tvdb-1", "Homer Simpson", "Os Simpsons"),
  av("fanart-9", "", "Os Simpsons"),
  av("anilist-1", "Son Gokū", "Dragon Ball Z"),
];

describe("groupAvatars", () => {
  it("groups by title, in the server's order", () => {
    expect(groupAvatars(list, "").map((g) => [g.title, g.items.length])).toEqual([["Matrix", 2], ["Os Simpsons", 2], ["Dragon Ball Z", 1]]);
  });
  it("searches names, roles and titles, with no accents or case", () => {
    expect(groupAvatars(list, "trinity").flatMap((g) => g.items.map((a) => a.id))).toEqual(["tmdb-2"]);
    expect(groupAvatars(list, "simpsons").flatMap((g) => g.items.map((a) => a.id))).toEqual(["tvdb-1", "fanart-9"]);
    expect(groupAvatars(list, "goku").flatMap((g) => g.items.map((a) => a.id))).toEqual(["anilist-1"]);
    expect(groupAvatars(list, "nobody")).toEqual([]);
  });
});

describe("avatarLabel", () => {
  it("names the actor with the role, a character alone, a picture by its title", () => {
    setLang("en");
    expect(avatarLabel(list[0])).toBe("Keanu Reeves as Neo");
    expect(avatarLabel(list[2])).toBe("Homer Simpson");
    expect(avatarLabel(list[3])).toBe("Os Simpsons");
  });
});

describe("avatarSources", () => {
  it("credits each source the gallery shows, once, in a fixed order", () => {
    expect(avatarSources(list)).toEqual(["tmdb", "tvdb", "fanart", "anilist"]);
    expect(avatarSources([list[2], list[2]])).toEqual(["tvdb"]);
    expect(avatarSources([])).toEqual([]);
  });
});
