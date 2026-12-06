import { afterEach, describe, expect, it, vi } from "vitest";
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

describe("parseId with the loose-ids bug planted", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("reads ids the way Number() does, as the bug did", () => {
    vi.stubEnv("VITE_PLANTED_BUG", "loose-ids");
    expect(parseId("1e3")).toBe(1000);
    expect(parseId("2147483648")).toBe(2147483648);
    expect(parseId("abc")).toBeNull();
    expect(parseId("1.5")).toBeNull();
  });
});
