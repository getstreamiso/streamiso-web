import { describe, expect, it } from "vitest";
import { dayLabel, ticks } from "./Stats";

describe("statistics", () => {
  it("picks clean ticks", () => {
    expect(ticks(0)).toEqual([0, 1]);
    expect(ticks(3)).toEqual([0, 1, 2, 3]);
    expect(ticks(7)).toEqual([0, 5, 10]);
    expect(ticks(14)).toEqual([0, 5, 10, 15]);
    expect(ticks(120)).toEqual([0, 50, 100, 150]);
  });
  it("names a day", () => {
    expect(dayLabel("2026-12-20")).toMatch(/20/);
  });
});
