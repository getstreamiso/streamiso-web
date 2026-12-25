import { describe, expect, it } from "vitest";
import { setLang } from "../shared/i18n";
import { DEFAULT_RIGHTS, rightsText } from "./Invites";

const libs = [{ id: "0000000a", name: "Filmes", kind: "video", folders: [], icon: "" }, { id: "0000000b", name: "Infantil", kind: "video", folders: [], icon: "" }];

describe("an account's rights", () => {
  it("say what the account sees and may do", () => {
    setLang("en");
    expect(rightsText({ ...DEFAULT_RIGHTS, admin: true, kids: true })).toBe("Administrator");
    expect(rightsText(DEFAULT_RIGHTS)).toBe("All libraries");
    expect(rightsText({ ...DEFAULT_RIGHTS, all_libraries: false, libraries: ["0000000b"], kids: true }, libs)).toBe("Infantil · Kids");
    expect(rightsText({ ...DEFAULT_RIGHTS, all_libraries: false, libraries: ["0000000a", "0000000b"], can_edit: true })).toBe("2 libraries · can edit");
    setLang("pt-BR");
    expect(rightsText({ ...DEFAULT_RIGHTS, all_libraries: false }, libs)).toBe("Nenhuma biblioteca");
  });
});
