import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { promoDiscount, resetDb } from "./fakeApi";

/**
 * The fake prices promo codes the way the API does. contracts/pricing-cases.json
 * is a copy of the API's own cases (api-performance-lab, contracts/); CI fails
 * if the copy differs from the API's, so both sides always run the same cases.
 */
type Case = {
  name: string;
  code: string | null;
  seats_cents: number;
  products_cents: number;
  discount_cents?: number;
  error?: string;
};
const { cases } = JSON.parse(
  readFileSync(resolve(process.cwd(), "contracts/pricing-cases.json"), "utf8"),
) as { cases: Case[] };

describe("the fake's promo pricing matches the API's", () => {
  beforeEach(() => resetDb());
  it.each(cases.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    const got = promoDiscount(c.code, c.seats_cents, c.products_cents);
    if (c.error !== undefined) expect(got).toEqual({ error: c.error });
    else expect(got).toMatchObject({ discount: c.discount_cents });
  });
});
