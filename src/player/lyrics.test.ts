import { describe, expect, it } from "vitest";
import { lineAt } from "./lyrics";

describe("lyrics", () => {
  const lines = [{ t: 5 }, { t: 9.5 }, { t: 12 }, { t: 30 }];
  it("finds the line being sung", () => {
    expect(lineAt(lines, 0)).toBe(-1);
    expect(lineAt(lines, 5)).toBe(0);
    expect(lineAt(lines, 11.9)).toBe(1);
    expect(lineAt(lines, 12)).toBe(2);
    expect(lineAt(lines, 400)).toBe(3);
    expect(lineAt([], 3)).toBe(-1);
  });
});
