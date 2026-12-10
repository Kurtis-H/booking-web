import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { api } from "../api/client";
import { db } from "../test/fakeApi";
import { renderApp } from "../test/render";

const BUYER = "key-user-1";

describe("cancelling an order", () => {
  it("asks first, then refunds and puts the seats back on sale", async () => {
    const order = await api.createOrder([1, 2], { apiKey: BUYER });
    const { user } = renderApp(`/orders/${order.id}`, { apiKey: BUYER });

    expect(await screen.findByText(/^Free cancellation until/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel order" }));
    // Nothing has happened yet: the confirm step says what will.
    const confirm = screen.getByRole("group", { name: /Cancel this order\?/ });
    expect(confirm).toHaveTextContent("You'll be refunded $50.00. Your seats go back on sale");
    expect(db.orders[0]!.status).toBe("paid");

    await user.click(within(confirm).getByRole("button", { name: "Yes, cancel and refund" }));
    expect(await screen.findByTestId("order-cancelled")).toHaveTextContent(
      "$50.00 refunded to your card",
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "Order cancelled. $50.00 will be refunded.",
    );
    expect(screen.queryByRole("button", { name: "Cancel order" })).not.toBeInTheDocument();
    const seats = await api.listSeats(1, 100, 0);
    expect(seats.items.map((s) => s.id)).toContain(1);
  });

  it("can be backed out of", async () => {
    const order = await api.createOrder([1], { apiKey: BUYER });
    const { user } = renderApp(`/orders/${order.id}`, { apiKey: BUYER });
    await user.click(await screen.findByRole("button", { name: "Cancel order" }));
    await user.click(screen.getByRole("button", { name: "Keep my order" }));
    expect(screen.getByRole("button", { name: "Cancel order" })).toBeInTheDocument();
    expect(db.orders[0]!.status).toBe("paid");
  });

  it("says when cancellations have closed, instead of offering the button", async () => {
    db.events[0]!.starts_at = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString();
    const order = await api.createOrder([1], { apiKey: BUYER });
    renderApp(`/orders/${order.id}`, { apiKey: BUYER });
    expect(await screen.findByText(/^Cancellations closed/)).toHaveTextContent(
      "contact support and quote your reference",
    );
    expect(screen.queryByRole("button", { name: "Cancel order" })).not.toBeInTheDocument();
  });

  it("shows the API's reason when it refuses", async () => {
    const order = await api.createOrder([1], { apiKey: BUYER });
    const { user } = renderApp(`/orders/${order.id}`, { apiKey: BUYER });
    await user.click(await screen.findByRole("button", { name: "Cancel order" }));
    await api.cancelOrder(order.id, { apiKey: BUYER }); // cancelled in another tab meanwhile
    await user.click(screen.getByRole("button", { name: "Yes, cancel and refund" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This order is already cancelled");
  });

  it("merch has no deadline", async () => {
    const [merch] = await api.merch();
    const order = await api.createOrder(
      { seatIds: [], products: [{ product_id: merch!.id, quantity: 1 }] },
      { apiKey: BUYER },
    );
    renderApp(`/orders/${order.id}`, { apiKey: BUYER });
    expect(
      await screen.findByText("You can cancel this order for a full refund."),
    ).toBeInTheDocument();
  });

  it("marks cancelled orders in the list", async () => {
    const kept = await api.createOrder([1], { apiKey: BUYER });
    const gone = await api.createOrder([2], { apiKey: BUYER });
    await api.cancelOrder(gone.id, { apiKey: BUYER });
    renderApp("/orders", { apiKey: BUYER });
    const [newest, oldest] = await screen.findAllByTestId("order-row");
    expect(newest).toHaveTextContent(`Order #${gone.id}Cancelled`);
    expect(newest).toHaveTextContent("refunded");
    expect(oldest).toHaveTextContent(`Order #${kept.id}`);
    expect(oldest).not.toHaveTextContent("Cancelled");
  });

  // Found exploring the demo: right after buying, cancelling left "Thanks! Your
  // order is confirmed." at the top of the page, over "Cancelled on ...".
  it("stops saying the order is confirmed once it's cancelled", async () => {
    const { user } = renderApp("/events/2", { apiKey: BUYER });
    await user.click(await screen.findByRole("button", { name: /^Seat R1-3,/ }));
    await user.click(screen.getByRole("button", { name: "Buy 1 seat" }));
    expect(await screen.findByTestId("order-confirmation")).toHaveTextContent("confirmed");

    await user.click(screen.getByRole("button", { name: "Cancel order" }));
    await user.click(screen.getByRole("button", { name: "Yes, cancel and refund" }));
    await screen.findByTestId("order-cancelled");
    expect(screen.queryByTestId("order-confirmation")).not.toBeInTheDocument();
    expect(screen.queryByText(/Your order is confirmed/)).not.toBeInTheDocument();
  });
});
