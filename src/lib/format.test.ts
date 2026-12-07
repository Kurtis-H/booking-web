import { afterEach, describe, expect, it, vi } from "vitest";
import { formatCents, formatDateTime, formatEventTime, pluralize } from "./format";

describe("formatCents", () => {
  it.each([
    [2500, "$25.00"],
    [0, "$0.00"],
    [5, "$0.05"],
    [123456, "$1,234.56"],
  ])("%i cents is %s", (cents, text) => {
    expect(formatCents(cents)).toBe(text);
  });
});

describe("formatDateTime", () => {
  it("formats in the requested time zone", () => {
    expect(formatDateTime("2027-01-02T19:00:00Z", "UTC")).toBe("Sat, Jan 2, 2027, 7:00 PM");
  });
});

describe("formatEventTime: in the venue's zone, named (A2)", () => {
  it.each([
    // Utah: MST in winter, MDT in summer, whatever zone the viewer is in.
    ["2027-01-15T02:00:00Z", "America/Denver", "Thu, Jan 14, 2027, 7:00 PM MST"],
    ["2027-07-15T01:00:00Z", "America/Denver", "Wed, Jul 14, 2027, 7:00 PM MDT"],
    // The same instant at a New York venue.
    ["2027-07-15T01:00:00Z", "America/New_York", "Wed, Jul 14, 2027, 9:00 PM EDT"],
    // Arizona keeps standard time all year.
    ["2027-07-15T01:00:00Z", "America/Phoenix", "Wed, Jul 14, 2027, 6:00 PM MST"],
    // Spring forward on 14 March 2027: 1:59 AM MST, then 3:00 AM MDT.
    ["2027-03-14T08:59:00Z", "America/Denver", "Sun, Mar 14, 2027, 1:59 AM MST"],
    ["2027-03-14T09:00:00Z", "America/Denver", "Sun, Mar 14, 2027, 3:00 AM MDT"],
    // Fall back on 7 November 2027: 1:30 AM happens twice.
    ["2027-11-07T07:30:00Z", "America/Denver", "Sun, Nov 7, 2027, 1:30 AM MDT"],
    ["2027-11-07T08:30:00Z", "America/Denver", "Sun, Nov 7, 2027, 1:30 AM MST"],
  ])("%s at a venue in %s is %s", (iso, zone, text) => {
    expect(formatEventTime(iso, zone)).toBe(text);
  });

  it("names the zone even when the API doesn't say one", () => {
    expect(formatEventTime("2027-01-15T02:00:00Z")).toMatch(/\d:00 [AP]M \S+$/);
  });
});

describe("pluralize", () => {
  it.each([
    [0, "0 seats"],
    [1, "1 seat"],
    [2, "2 seats"],
  ])("%i -> %s", (n, text) => {
    expect(pluralize(n, "seat")).toBe(text);
  });
});

describe("formatEventTime with the venue-time bug planted", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("ignores the venue's time zone, as the bug does", () => {
    vi.stubEnv("VITE_PLANTED_BUG", "venue-time");
    const iso = "2027-01-15T02:30:00Z";
    expect(formatEventTime(iso, "America/Denver")).toBe(formatEventTime(iso, undefined));
    vi.stubEnv("VITE_PLANTED_BUG", "");
    expect(formatEventTime(iso, "America/Denver")).toContain("MST");
  });
});
