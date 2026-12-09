import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Product, Seat } from "../api/client";
import { maxQuantity, productLines, productsCents, setQuantity, type Quantities } from "./basket";
import { percentLeft } from "./eventStyle";
import { formatCents } from "./format";
import { parseId } from "./ids";
import { MAX_SEATS_PER_ORDER, toggleSeat, totalCents } from "./selection";

// Rules that must hold for every input. fast-check generates the inputs and,
// when one breaks a rule, shrinks it to the smallest that still does.

const seatId = fc.integer({ min: 1, max: 500 });
const seat = (id: number, price_cents: number) => ({ id, price_cents }) as Seat;

describe("seat selection", () => {
  it("never holds more than the order limit, and never a seat twice", () => {
    fc.assert(
      fc.property(fc.array(seatId, { maxLength: 60 }), (clicks) => {
        let selected: number[] = [];
        for (const id of clicks) selected = toggleSeat(selected, id).selected;
        expect(selected.length).toBeLessThanOrEqual(MAX_SEATS_PER_ORDER);
        expect(new Set(selected).size).toBe(selected.length);
      }),
    );
  });

  it("clicking a seat twice puts the selection back as it was", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(seatId, { maxLength: MAX_SEATS_PER_ORDER - 1 }),
        seatId,
        (start, id) => {
          const once = toggleSeat(start, id).selected;
          expect(toggleSeat(once, id).selected.sort()).toEqual([...start].sort());
        },
      ),
    );
  });

  it("the total is the sum of the selected seats' prices, each once", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.record({ id: seatId, price: fc.integer({ min: 0, max: 100_000 }) }), {
          selector: (s) => s.id,
          maxLength: 30,
        }),
        fc.array(seatId, { maxLength: 15 }),
        (rows, selected) => {
          const seats = rows.map((r) => seat(r.id, r.price));
          const want = new Set(selected);
          const expected = rows.filter((r) => want.has(r.id)).reduce((s, r) => s + r.price, 0);
          expect(totalCents(seats, selected)).toBe(expected);
        },
      ),
    );
  });
});

describe("basket", () => {
  const product = fc.record({
    id: fc.integer({ min: 1, max: 50 }),
    price_cents: fc.integer({ min: 0, max: 50_000 }),
    max_per_order: fc.integer({ min: 0, max: 10 }),
    stock_left: fc.option(fc.integer({ min: 0, max: 20 }), { nil: null }),
  }) as fc.Arbitrary<Product>;

  it("a quantity is always a whole number between 0 and what can be bought", () => {
    fc.assert(
      fc.property(product, fc.integer({ min: -5, max: 50 }), (p, wanted) => {
        const q = setQuantity(new Map(), p, wanted).get(p.id) ?? 0;
        expect(Number.isInteger(q)).toBe(true);
        expect(q).toBeGreaterThanOrEqual(0);
        expect(q).toBeLessThanOrEqual(maxQuantity(p));
      }),
    );
  });

  it("product lines are sorted by id, positive, and cost what the basket says", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(product, { selector: (p) => p.id, maxLength: 8 }),
        fc.array(fc.integer({ min: 0, max: 12 })),
        (products, wants) => {
          let q: Quantities = new Map();
          products.forEach((p, i) => (q = setQuantity(q, p, wants[i] ?? 0)));
          const lines = productLines(q);
          expect(lines.map((l) => l.product_id)).toEqual(
            [...lines.map((l) => l.product_id)].sort((a, b) => a - b),
          );
          expect(lines.every((l) => l.quantity > 0)).toBe(true);
          const byId = new Map(products.map((p) => [p.id, p]));
          expect(productsCents(products, q)).toBe(
            lines.reduce((s, l) => s + byId.get(l.product_id)!.price_cents * l.quantity, 0),
          );
        },
      ),
    );
  });
});

describe("ids from the address bar", () => {
  it("every id the API could give out reads back as itself", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 2_147_483_647 }), (id) => {
        expect(parseId(String(id))).toBe(id);
      }),
    );
  });

  it("anything else is refused", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 12 }), (raw) => {
        const id = parseId(raw);
        if (id !== null) expect(String(id)).toBe(raw);
      }),
    );
  });
});

describe("money and the availability meter", () => {
  it("prints every amount to the exact cent", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1_000_000_000 }), (cents) => {
        const whole = Math.floor(cents / 100).toLocaleString("en-US");
        expect(formatCents(cents)).toBe(`$${whole}.${String(cents % 100).padStart(2, "0")}`);
      }),
    );
  });

  // Found by this test (Dec 2026): 1 seat left of 201 rounded to 0%, an empty meter
  // beside an event that can still be booked, and 200 of 201 showed as full.
  it("shows some seats left whenever any are, and never full when some are sold", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 100_000 }), fc.nat(), (total, n) => {
        const available = n % (total + 1);
        const shown = percentLeft(available, total);
        expect(shown).toBeGreaterThanOrEqual(0);
        expect(shown).toBeLessThanOrEqual(100);
        if (available > 0) expect(shown).toBeGreaterThan(0);
        if (available < total) expect(shown).toBeLessThan(100);
      }),
    );
  });
});
