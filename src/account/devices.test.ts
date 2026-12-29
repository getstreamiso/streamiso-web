import { describe, expect, it } from "vitest";
import { cleanCode, codeDeviceName, describeAgent } from "./Devices";

describe("cleanCode", () => {
  it("keeps the digits of a Quick Connect code", () => {
    expect(cleanCode("123 456")).toBe("123456");
    expect(cleanCode("123-456")).toBe("123456");
    expect(cleanCode(" 12a3456789")).toBe("123456");
    expect(cleanCode("")).toBe("");
  });
});

describe("describeAgent", () => {
  it("names the browser and the system", () => {
    expect(describeAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"))
      .toBe("Chrome on Windows");
    expect(describeAgent("Mozilla/5.0 (SMART-TV; LINUX; Tizen 6.5) AppleWebKit/537.36 (KHTML, like Gecko) 85.0 TV Safari/537.36"))
      .toBe("Safari on Tizen");
    expect(describeAgent("curl/8.0")).toBe("");
  });
});

describe("codeDeviceName", () => {
  it("says what shows the code, even when it gives no name", () => {
    expect(codeDeviceName({ name: "Living room TV", agent: "x", address: "192.168.0.7" })).toBe("Living room TV");
    expect(codeDeviceName({ name: "", agent: "Mozilla/5.0 (X11; Linux x86_64) Firefox/140.0", address: "" })).toBe("Firefox on Linux");
    expect(codeDeviceName({ name: "", agent: "curl/8.0", address: "" })).not.toBe("");
  });
});
