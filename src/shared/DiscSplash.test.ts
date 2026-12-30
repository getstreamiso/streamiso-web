import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { handSplash, takeSplash } from "./DiscSplash";

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  });
});
afterEach(() => vi.unstubAllGlobals());

test("the disc handed over is taken once", () => {
  handSplash({ name: "Heat", kind: "dvd", cover: "/api/cover/1" });
  expect(takeSplash()?.name).toBe("Heat");
  expect(takeSplash()).toBeNull();
});

test("something else under its name is no disc", () => {
  sessionStorage.setItem("streamisoSplash", "1");
  expect(takeSplash()).toBeNull();
});
