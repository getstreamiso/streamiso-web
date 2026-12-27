import { describe, expect, it } from "vitest";
import { QUALITIES, qualityLabel } from "./quality";

describe("the qualities", () => {
  it("names the choices", () => {
    expect(QUALITIES[0]).toBe("");
    expect(qualityLabel("720")).toContain("720");
    expect(qualityLabel("")).not.toBe(qualityLabel("", true));
  });
});
