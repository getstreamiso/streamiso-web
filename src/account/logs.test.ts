import { describe, expect, it } from "vitest";
import { logText, search, type LogLine } from "./Logs";

const lines: LogLine[] = [
  { at: 1798340000, level: "error", text: "encoder: ffmpeg failed" },
  { at: 1798330000, level: "info", text: "web on port 8080" },
];

describe("the logs", () => {
  it("finds every word, in any case", () => {
    expect(search(lines, "FFMPEG fail")).toHaveLength(1);
    expect(search(lines, "  ")).toHaveLength(2);
    expect(search(lines, "ffmpeg port")).toHaveLength(0);
  });
  it("downloads oldest first, with the level", () => {
    const text = logText(lines).trim().split("\n");
    expect(text[0]).toContain("INFO");
    expect(text[1]).toContain("ERROR   encoder: ffmpeg failed");
  });
});
