import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useCheckoutKey } from "./checkoutKey";

describe("useCheckoutKey", () => {
  it("keeps one key for the same basket, across renders", () => {
    const { result, rerender } = renderHook(({ basket }) => useCheckoutKey(basket), {
      initialProps: { basket: { seatIds: [1, 2] } },
    });
    const first = result.current;
    rerender({ basket: { seatIds: [1, 2] } }); // a new object, the same basket
    expect(result.current).toBe(first);
  });

  it("makes a new key when the basket changes", () => {
    const { result, rerender } = renderHook(({ basket }) => useCheckoutKey(basket), {
      initialProps: { basket: { seatIds: [1] } },
    });
    const first = result.current;
    rerender({ basket: { seatIds: [1, 3] } });
    expect(result.current).not.toBe(first);
    expect(result.current).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("gives two checkouts different keys", () => {
    const a = renderHook(() => useCheckoutKey({ seatIds: [1] })).result.current;
    const b = renderHook(() => useCheckoutKey({ seatIds: [1] })).result.current;
    expect(a).not.toBe(b);
  });
});
