import { afterEach, describe, expect, it, vi } from "vitest";
import { isPlanted } from "./plantedBug";

afterEach(() => vi.unstubAllEnvs());

describe("isPlanted", () => {
  it("plants nothing unless asked", () => {
    vi.stubEnv("VITE_PLANTED_BUG", "");
    expect(isPlanted("total")).toBe(false);
    expect(isPlanted("loose-ids")).toBe(false);
  });

  it("plants one bug by name", () => {
    vi.stubEnv("VITE_PLANTED_BUG", "loose-ids");
    expect(isPlanted("loose-ids")).toBe(true);
    expect(isPlanted("total")).toBe(false);
  });

  it("plants several, comma-separated", () => {
    vi.stubEnv("VITE_PLANTED_BUG", "total, stale-cancel");
    expect(isPlanted("total")).toBe(true);
    expect(isPlanted("stale-cancel")).toBe(true);
    expect(isPlanted("promo-paste")).toBe(false);
  });

  it("matches whole names only", () => {
    vi.stubEnv("VITE_PLANTED_BUG", "totals");
    expect(isPlanted("total")).toBe(false);
  });
});
