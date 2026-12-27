import { describe, expect, it } from "vitest";
import { duration, size } from "./Dashboard";

describe("dashboard", () => {
  it("writes sizes and durations", () => {
    expect(size(512)).toBe("512 B");
    expect(size(2048)).toBe("2 KB");
    expect(size(5 * 1024 ** 3)).toBe("5 GB");
    expect(duration(40 * 60)).toBe("40 min");
    expect(duration(2 * 3600 + 300)).toBe("2 h 5 min");
    expect(duration(3 * 86400 + 4 * 3600)).toBe("3 d 4 h");
  });
});
