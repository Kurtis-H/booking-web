import type { Product } from "../api/client";
import { maxQuantity, type Quantities } from "../lib/basket";
import { formatCents } from "../lib/format";

type Props = {
  products: readonly Product[];
  quantities: Quantities;
  onChange: (product: Product, quantity: number) => void;
  /** A heading for screen readers and the page outline. */
  label: string;
};

const ICONS: Record<string, string> = {
  parking: "M6 20V4h6a5 5 0 0 1 0 10H6",
  food: "M7 3v8a3 3 0 0 0 6 0V3M10 3v18M17 3c-2 2-2 6 0 8v10",
  merch: "M8 3 4 6l2 4 2-1v12h8V9l2 1 2-4-4-3a4 4 0 0 1-8 0",
};

/** A line per product: what it is, its price, what's left, and a quantity stepper. */
export function ProductList({ products, quantities, onChange, label }: Props) {
  if (products.length === 0) return null;
  return (
    <ul className="product-list" aria-label={label}>
      {products.map((product) => {
        const quantity = quantities.get(product.id) ?? 0;
        const max = maxQuantity(product);
        const soldOut = product.stock_left === 0;
        return (
          <li key={product.id} className="product" data-testid={`product-${product.id}`}>
            <svg
              className={`product-icon ${product.category}`}
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path d={ICONS[product.category] ?? ICONS.merch} />
            </svg>
            <div className="product-text">
              <p className="product-name">{product.name}</p>
              <p className="muted small">{product.description}</p>
              {soldOut ? (
                <p className="stock out">Sold out</p>
              ) : (
                product.stock_left !== null &&
                product.stock_left <= 10 && <p className="stock">Only {product.stock_left} left</p>
              )}
            </div>
            <p className="product-price">{formatCents(product.price_cents)}</p>
            <div className="stepper" role="group" aria-label={`${product.name} quantity`}>
              <button
                type="button"
                aria-label={`One less ${product.name}`}
                disabled={quantity === 0}
                onClick={() => onChange(product, quantity - 1)}
              >
                −
              </button>
              <output aria-live="polite" aria-label={`${product.name}: ${quantity}`}>
                {quantity}
              </output>
              <button
                type="button"
                aria-label={`One more ${product.name}`}
                disabled={quantity >= max}
                onClick={() => onChange(product, quantity + 1)}
              >
                +
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
