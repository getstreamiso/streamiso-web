import { describe, expect, it } from "vitest";
import { isRemote, remoteLink } from "./phoneRemote";

describe("the phone remote", () => {
  it("is the player page with remote=1", () => {
    expect(isRemote("?session=2&remote=1")).toBe(true);
    expect(isRemote("?session=2")).toBe(false);
    expect(isRemote("?session=2&remote=0")).toBe(false);
  });
  it("links to a session's remote", () => {
    expect(remoteLink("2")).toBe("/player?session=2&remote=1");
    expect(isRemote(remoteLink("2").slice("/player".length))).toBe(true);
  });
});
