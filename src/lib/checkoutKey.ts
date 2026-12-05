import { useState } from "react";

/** A fresh idempotency key: random, so two checkouts never share one. */
function newCheckoutKey(): string {
  return crypto.randomUUID();
}

/**
 * One idempotency key per checkout: the same key for every try of the same
 * basket, so a retry after a timeout or a second click can't buy twice, and a
 * new key as soon as the basket changes, since that's a different purchase.
 *
 * The card isn't part of what's compared: a buyer whose card was declined and
 * who tries another is still making the same purchase (the API frees the key
 * when an order fails, so the retry is placed).
 */
export function useCheckoutKey(basket: unknown): string {
  const signature = JSON.stringify(basket);
  const [current, setCurrent] = useState(() => ({ signature, key: newCheckoutKey() }));
  if (current.signature !== signature) {
    const next = { signature, key: newCheckoutKey() };
    setCurrent(next);
    return next.key;
  }
  return current.key;
}
