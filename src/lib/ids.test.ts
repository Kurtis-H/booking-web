import { describe, expect, it } from "vitest";
import { parseId } from "./ids";

describe("parseId", () => {
  it.each([
    ["1", 1],
    ["42", 42],
    ["2147483647", 2147483647],
  ])("reads %s", (raw, id) => {
    expect(parseId(raw)).toBe(id);
  });

  it.each([
    undefined,
    "",
    "0",
    "-1",
    "007",
    "1e3",
    "0x10",
    "1.0",
    " 7",
    "7 ",
    "abc",
    "2147483648",
    "99999999999",
  ])("refuses %j", (raw) => {
    expect(parseId(raw)).toBeNull();
  });
});
