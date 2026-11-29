import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { db } from "../test/fakeApi";
import { renderApp } from "../test/render";

const more = (name: string) => screen.findByRole("button", { name: `One more ${name}` });

describe("add-ons on the event page", () => {
  it("adds parking and drinks to the seats, and prices them", async () => {
    const { user } = renderApp("/events/1", { apiKey: "key-user-1" });
    await user.click(await screen.findByRole("button", { name: /^Seat R1-1,/ }));
    await user.click(await more("Parking"));
    await user.click(await more("Drink voucher"));
    await user.click(await more("Drink voucher"));

    const summary = screen.getByTestId("order-summary");
    expect(within(summary).getByText(/Parking × 1/)).toBeInTheDocument();
    expect(within(summary).getByText(/Drink voucher × 2/)).toBeInTheDocument();
    // $25 seat + $15 parking + 2 × $8 drinks
    expect(screen.getByTestId("order-total")).toHaveTextContent("$56.00");

    await user.click(screen.getByRole("button", { name: "Buy 1 seat and 3 items" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Order #1" })).toBeInTheDocument();
    // The table mixes seats and items, so its first column is "Item", not "Seat".
    expect(screen.getByRole("columnheader", { name: "Item" })).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Seat" })).not.toBeInTheDocument();
    expect(db.orders[0]?.products?.map((p) => [p.name, p.quantity])).toEqual([
      ["Parking", 1],
      ["Drink voucher", 2],
    ]);
  });

  it("stops at the per-order limit", async () => {
    const { user } = renderApp("/events/1", { apiKey: "key-user-1" });
    const plus = await more("Parking");
    await user.click(plus);
    await user.click(plus);
    expect(plus).toBeDisabled(); // Parking is at most 2 per order
    expect(screen.getByRole("group", { name: "Parking quantity" })).toHaveTextContent("2");
  });

  it("explains that add-ons need a ticket", async () => {
    const { user } = renderApp("/events/1", { apiKey: "key-user-1" });
    await user.click(await more("Parking"));
    await user.click(screen.getByRole("button", { name: "Buy 1 item" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Add-ons need a seat at their event, in this order or one you've already bought",
    );
  });
});

describe("promo codes", () => {
  it("shows the discount before you pay, and the order gets it", async () => {
    const { user } = renderApp("/events/1", { apiKey: "key-user-1" });
    await user.click(await screen.findByRole("button", { name: /^Seat R1-1,/ }));
    await user.click(screen.getByRole("button", { name: "Add a promo code" }));
    await user.type(screen.getByLabelText("Promo code"), "welcome10");
    await user.click(screen.getByRole("button", { name: "Apply" }));

    await waitFor(() =>
      expect(screen.getByTestId("order-discount")).toHaveTextContent(
        /^Discount \(WELCOME10\)Remove code−\$2\.50$/,
      ),
    );
    expect(screen.getByTestId("order-total")).toHaveTextContent("$22.50");
    await user.click(screen.getByRole("button", { name: "Buy 1 seat" }));
    await screen.findByRole("heading", { level: 1, name: "Order #1" });
    expect(screen.getByText("Discount (WELCOME10)")).toBeInTheDocument();
    expect(screen.getByTestId("order-detail-total")).toHaveTextContent("$22.50");
  });

  it("says why a code can't be used, and holds the purchase until it's removed", async () => {
    const { user } = renderApp("/events/1", { apiKey: "key-user-1" });
    await user.click(await screen.findByRole("button", { name: /^Seat R1-1,/ }));
    await user.click(screen.getByRole("button", { name: "Add a promo code" }));
    await user.type(screen.getByLabelText("Promo code"), "expired");
    await user.click(screen.getByRole("button", { name: "Apply" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That promo code has expired");
    expect(screen.getByRole("button", { name: "Buy 1 seat" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Remove code" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Buy 1 seat" })).toBeEnabled());
  });
});

describe("the shop", () => {
  it("sells merch without a ticket, with a promo code", async () => {
    const { user } = renderApp("/shop", { apiKey: "key-user-1" });
    expect(await screen.findByRole("heading", { level: 1, name: "Shop" })).toBeInTheDocument();
    await user.click(await more("Tour T-shirt"));
    expect(screen.getByTestId("order-total")).toHaveTextContent("$25.00");
    await user.click(screen.getByRole("button", { name: "Add a promo code" }));
    await user.type(screen.getByLabelText("Promo code"), "SHOP5");
    await user.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(screen.getByTestId("order-discount")).toHaveTextContent("−$5.00"));

    await user.click(screen.getByRole("button", { name: "Buy 1 item" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Order #1" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Tour T-shirt × 1" })).toBeInTheDocument();
  });

  it("shows what's left and what's sold out", async () => {
    renderApp("/shop");
    const shirt = await screen.findByTestId(
      "product-" + db.products.find((p) => p.name === "Tour T-shirt")!.id,
    );
    expect(within(shirt).getByText("Only 3 left")).toBeInTheDocument();
    const poster = screen.getByTestId(
      "product-" + db.products.find((p) => p.name === "Poster")!.id,
    );
    expect(within(poster).getByText("Sold out")).toBeInTheDocument();
    expect(within(poster).getByRole("button", { name: "One more Poster" })).toBeDisabled();
  });

  it("asks you to sign in to buy", async () => {
    renderApp("/shop");
    expect(await screen.findByRole("link", { name: "Sign in to buy" })).toHaveAttribute(
      "href",
      "/signin?next=/shop",
    );
  });

  it("lists merch orders without a seats line", async () => {
    const { user } = renderApp("/shop", { apiKey: "key-user-1" });
    await user.click(await more("Tour T-shirt"));
    await user.click(screen.getByRole("button", { name: "Buy 1 item" }));
    await screen.findByRole("heading", { level: 1, name: "Order #1" });
    await user.click(screen.getByRole("link", { name: "My orders" }));
    const row = await screen.findByTestId("order-row");
    expect(row).toHaveTextContent("Tour T-shirt × 1");
    expect(row).not.toHaveTextContent("0 seats");
  });
});
