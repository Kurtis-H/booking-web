import { describe, expect, it } from "vitest";
import { isLineBreakOrControl, oneLine } from "./text";

// The boundaries of what the API refuses (found by mutation testing: an
// off-by-one at any edge passed every test).
describe("isLineBreakOrControl", () => {
  it.each([
    [0x00, true],
    [0x0a, true],
    [0x1f, true],
    [0x20, false],
    [0x7e, false],
    [0x7f, true],
    [0x80, true],
    [0x9f, true],
    [0xa0, false],
    [0x2027, false],
    [0x2028, true],
    [0x2029, true],
    [0x202a, false],
  ])("U+%s", (code, refused) => {
    expect(isLineBreakOrControl(code)).toBe(refused);
  });
});

describe("oneLine", () => {
  it("turns breaks and controls into spaces and trims", () => {
    expect(oneLine("  where\nis my\u0085ticket\u007f ")).toBe("where is my ticket");
  });
});
