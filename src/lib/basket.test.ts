import { describe, expect, it } from "vitest";
import type { Product } from "../api/client";
import { productLines, setQuantity } from "./basket";

const product = (id: number, extra: Partial<Product> = {}) =>
  ({ id, max_per_order: 10, stock_left: null, ...extra }) as Product;

describe("productLines", () => {
  it("lists products by id, whatever order they were added in", () => {
    let basket = setQuantity(new Map(), product(30), 1);
    basket = setQuantity(basket, product(4), 2);
    basket = setQuantity(basket, product(12), 3);
    expect(productLines(basket).map((l) => l.product_id)).toEqual([4, 12, 30]);
  });
});

describe("setQuantity", () => {
  it("drops a product set to zero", () => {
    const basket = setQuantity(setQuantity(new Map(), product(1), 2), product(1), 0);
    expect(basket.has(1)).toBe(false);
    expect(productLines(basket)).toEqual([]);
  });
});
