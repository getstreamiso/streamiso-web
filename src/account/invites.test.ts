import { describe, expect, it } from "vitest";
import { setLang } from "../shared/i18n";
import { inviteRights } from "./Invites";

describe("an invitation's rights", () => {
  it("say what the account may do", () => {
    setLang("en");
    expect(inviteRights({ admin: true, can_edit: true, kinds: ["cd"] })).toBe("Administrator");
    expect(inviteRights({ admin: false, can_edit: false, kinds: ["cd", "dvd"] })).toBe("DVDs, CDs");
    expect(inviteRights({ admin: false, can_edit: true, kinds: ["bluray"] })).toBe("Blu-rays · can edit");
    setLang("pt-BR");
    expect(inviteRights({ admin: false, can_edit: false, kinds: [] })).toBe("Nenhuma biblioteca");
  });
});
