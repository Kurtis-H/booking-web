import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { Checkout } from "./Checkout";

const promo = {
  enabled: false,
  applied: null,
  discountCents: undefined,
  problem: null,
  onApply: () => {},
  onRemove: () => {},
};

function checkout(onBuy: () => void, pending = false) {
  return (
    <MemoryRouter>
      <Checkout
        signedIn
        signInNext="/shop"
        hasItems
        buyLabel="Buy 1 item"
        emptyLabel="Pick something"
        totalCents={1200}
        notice={null}
        pending={pending}
        onBuy={onBuy}
        promo={promo}
      />
    </MemoryRouter>
  );
}

describe("Checkout's buy button", () => {
  it("starts one order for a double click, before the page re-renders", () => {
    const onBuy = vi.fn();
    render(checkout(onBuy));
    const buy = screen.getByRole("button", { name: "Buy 1 item" });
    // Two clicks with no render between them, as a fast double click.
    fireEvent.click(buy);
    fireEvent.click(buy);
    expect(onBuy).toHaveBeenCalledTimes(1);
  });

  it("allows another order once the first has settled", () => {
    const onBuy = vi.fn();
    const { rerender } = render(checkout(onBuy));
    fireEvent.click(screen.getByRole("button", { name: "Buy 1 item" }));
    rerender(checkout(onBuy, true)); // placing
    rerender(checkout(onBuy, false)); // settled, say with a declined card
    fireEvent.click(screen.getByRole("button", { name: "Buy 1 item" }));
    expect(onBuy).toHaveBeenCalledTimes(2);
  });
});
