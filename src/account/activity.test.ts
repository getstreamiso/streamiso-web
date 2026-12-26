import { describe, expect, it } from "vitest";
import { lineText, type ActivityLine } from "./Activity";

const line = (over: Partial<ActivityLine>): ActivityLine => ({
  id: 1, at: 0, user_id: 1, user: "Ana", kind: "login", disc: "", title: "", detail: "web", device: "", addr: "", ...over,
});

describe("activity lines", () => {
  it("say who did what", () => {
    expect(lineText(line({}))).toBe("Ana logged in");
    expect(lineText(line({ detail: "app" }))).toBe("Ana logged in to an app");
    expect(lineText(line({ kind: "login_failed", user_id: 0, user: "bia" }))).toBe("Wrong password for \u201cbia\u201d");
    expect(lineText(line({ kind: "play", disc: "d1", title: "Heat" }))).toBe("Ana played Heat");
    expect(lineText(line({ kind: "play" }))).toBe("Ana played a playlist");
    expect(lineText(line({ kind: "cover", disc: "d1", title: "Heat", detail: "removed" }))).toBe("Ana removed the cover of Heat");
    expect(lineText(line({ kind: "task_run", detail: "scan" }))).toBe("Ana ran Scan the libraries");
    expect(lineText(line({ kind: "task_run", detail: "made-up" }))).toBe("Ana ran made-up");
    expect(lineText(line({ kind: "something_new" }))).toBe("Ana · something_new");
  });
});
