import { describe, expect, it } from "vitest";
import { localPath } from "./session";

describe("where the login goes next", () => {
  it("keeps a path of this server", () => {
    for (const p of ["/", "/disc/abc?x=1#y", "/player?session=1", "/artist/AC%2FDC"]) expect(localPath(p)).toBe(p);
  });
  it("never leads to another server", () => {
    for (const p of [null, "", "https://evil.example", "//evil.example", "/\\evil.example", "/\t/evil.example",
      "/\n/evil.example", "/\r\\evil.example", "javascript:alert(1)"]) expect(localPath(p)).toBe("/");
  });
});
