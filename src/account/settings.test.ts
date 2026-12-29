import { describe, expect, it } from "vitest";
import { changedSettings } from "./Settings";

describe("what a save of the settings sends", () => {
  const loaded = { tmdb_key: "k", activity_days: 90, allowed_hosts: ["a"], source_order: { details: ["tmdb"] } };
  it("is only what changed", () => {
    expect(changedSettings(loaded, { ...loaded, allowed_hosts: ["a", "b"] })).toEqual({ allowed_hosts: ["a", "b"] });
    expect(changedSettings(loaded, { ...loaded, source_order: { details: ["tmdb", "tvdb"] }, tmdb_key: "" }))
      .toEqual({ source_order: { details: ["tmdb", "tvdb"] }, tmdb_key: "" });
  });
  it("is nothing for equal values", () => {
    expect(changedSettings(loaded, JSON.parse(JSON.stringify(loaded)))).toEqual({});
  });
});
