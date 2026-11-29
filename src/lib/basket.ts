import type { Product } from "../api/client";

/** Product id -> how many. Products with none aren't in the map. */
export type Quantities = ReadonlyMap<number, number>;

/** The most of a product one order can have: its per-order limit, or what's left. */
export function maxQuantity(product: Product): number {
  return Math.max(0, Math.min(product.max_per_order, product.stock_left ?? Infinity));
}

/** Set a product's quantity, kept between 0 and what can be bought. Returns a new map. */
export function setQuantity(
  quantities: Quantities,
  product: Product,
  quantity: number,
): Quantities {
  const next = new Map(quantities);
  const clamped = Math.max(0, Math.min(quantity, maxQuantity(product)));
  if (clamped === 0) next.delete(product.id);
  else next.set(product.id, clamped);
  return next;
}

/** The order request's product lines, in a stable order. */
export function productLines(quantities: Quantities): { product_id: number; quantity: number }[] {
  return [...quantities]
    .sort(([a], [b]) => a - b)
    .map(([product_id, quantity]) => ({ product_id, quantity }));
}

export function productsCents(products: readonly Product[], quantities: Quantities): number {
  return products.reduce((sum, p) => sum + p.price_cents * (quantities.get(p.id) ?? 0), 0);
}

export function itemCount(quantities: Quantities): number {
  return [...quantities.values()].reduce((sum, n) => sum + n, 0);
}

/** "Buy 2 seats", "Buy 2 seats and 3 items", "Buy 1 item". */
export function buyLabel(
  seats: number,
  items: number,
  plural: (n: number, word: string) => string,
) {
  const parts = [seats > 0 && plural(seats, "seat"), items > 0 && plural(items, "item")].filter(
    Boolean,
  );
  return `Buy ${parts.join(" and ")}`;
}
