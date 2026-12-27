import { describe, expect, it } from "vitest";
import { skipNow } from "./skip";

const st = (time: number) => ({ state: "playing", time, length: 1380, skip: { intro: [0, 80.6] as [number, number], credits: 1346, next: 2 } });

describe("skipNow", () => {
  it("offers the opening during it, the credits after they start", () => {
    expect(skipNow(st(10))).toBe("intro");
    expect(skipNow(st(79))).toBe(null);
    expect(skipNow(st(600))).toBe(null);
    expect(skipNow(st(1350))).toBe("credits");
    expect(skipNow(st(1379))).toBe(null);
  });
  it("offers nothing without segments or while stopped", () => {
    expect(skipNow({ state: "playing", time: 10 })).toBe(null);
    expect(skipNow({ ...st(10), state: "idle" })).toBe(null);
  });
});
