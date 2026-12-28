import { expect, test } from "vitest";
import { encoderNote } from "./Settings";

test("the graphics chip's note follows what the player found and the choice saved", () => {
  expect(encoderNote("ok", "auto")).toBe("encoder.ok");
  expect(encoderNote("none", "auto")).toBe("encoder.none");
  expect(encoderNote("failed", "gpu")).toBe("encoder.failed");
  expect(encoderNote("none", "cpu")).toBeNull(); // the CPU was chosen: nothing is wrong
  expect(encoderNote("off", "auto")).toBeNull(); // not looked at yet
});
