import { describe, expect, it } from "vitest";
import { startedAgain } from "./Backups";
import { lineText } from "./Activity";

describe("startedAgain", () => {
  const asked = 1_800_000_000_000;
  it("waits while the old server still answers", () => {
    expect(startedAgain(200, asked / 1000 - 3600, asked)).toBe(false);
    expect(startedAgain(502, undefined, asked)).toBe(false);
  });
  it("sees the new start, or the session gone with the old database", () => {
    expect(startedAgain(200, asked / 1000 + 2, asked)).toBe(true);
    expect(startedAgain(401, undefined, asked)).toBe(true);
  });
});

describe("the activity log's restores", () => {
  const line = { id: 1, at: 0, user_id: 1, user: "Bia", kind: "backup_restored", disc: "", title: "", detail: "", device: "", addr: "" };
  it("names the backup, or says it came from a file", () => {
    expect(lineText({ ...line, detail: "streamiso-20261226-030000.db" })).toContain("streamiso-20261226-030000.db");
    expect(lineText(line)).not.toContain("undefined");
  });
});
