import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { api } from "../api/client";
import { holdBehindTheScenes, referenceFor } from "../test/fakeApi";
import { renderApp } from "../test/render";
import { holdLeft } from "./SupportPage";

const SUPPORT = "key-support";

describe("SupportPage", () => {
  it("sends signed-out visitors to sign in", async () => {
    renderApp("/support");
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
  });

  it("is linked from every page's footer", async () => {
    renderApp("/");
    expect(await screen.findByRole("link", { name: "Support console" })).toHaveAttribute(
      "href",
      "/support",
    );
  });

  it("finds an order by the reference the buyer quotes, however it's typed", async () => {
    await api.createOrder([1], { apiKey: "key-user-1" });
    const order = await api.createOrder(
      { seatIds: [2, 3], products: [{ product_id: 1, quantity: 1 }], promoCode: "WELCOME10" },
      { apiKey: "key-user-1" },
    );
    const { user } = renderApp("/support", { apiKey: SUPPORT });

    const search = await screen.findByLabelText("Order reference");
    await user.type(search, order.reference.toLowerCase().replace(/-/g, " "));
    await user.click(screen.getByRole("button", { name: "Find order" }));

    expect(await screen.findByTestId("support-reference")).toHaveTextContent(order.reference);
    const card = screen.getByRole("article");
    expect(within(card).getByText(`Order #${order.id}`)).toBeInTheDocument();
    const rows = within(card)
      .getAllByRole("row")
      .map((r) => r.textContent);
    expect(rows[0]).toBe("ItemPrice");
    expect(rows).toContain("Discount (WELCOME10)−$6.50");
    expect(screen.getByTestId("support-total")).toHaveTextContent("$58.50");
    // Who the buyer is, and nothing more.
    const buyer = screen.getByRole("complementary", { name: "Buyer" });
    expect(buyer).toHaveTextContent("User 1");
    expect(buyer).toHaveTextContent("Buyer id 2");
  });

  it("goes from an order to the buyer's other orders and holds, and back", async () => {
    const first = await api.createOrder([1], { apiKey: "key-user-1" });
    const [merch] = await api.merch();
    await api.createOrder(
      { seatIds: [], products: [{ product_id: merch!.id, quantity: 2 }] },
      { apiKey: "key-user-1" },
    );
    holdBehindTheScenes(30, "key-user-1"); // a seat of event 2
    const { user } = renderApp(`/support?ref=${first.reference}`, { apiKey: SUPPORT });

    await user.click(await screen.findByRole("button", { name: "Orders and holds" }));
    expect(await screen.findByRole("heading", { name: "User 1" })).toBeInTheDocument();
    expect(screen.getByText("2 orders")).toBeInTheDocument();
    const holds = screen.getAllByTestId("support-hold");
    expect(holds).toHaveLength(1);
    expect(holds[0]).toHaveTextContent("Event 2");
    expect(holds[0]).toHaveTextContent("ends in 9 min");

    const table = screen.getByRole("table", { name: /orders, newest first/ });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows.map((r) => within(r).getAllByRole("cell")[0]!.textContent)).toEqual([
      referenceFor(2),
      referenceFor(1),
    ]);
    expect(within(rows[0]!).getAllByRole("cell")[3]).toHaveTextContent("2"); // two items

    await user.click(within(table).getByRole("button", { name: first.reference }));
    expect(await screen.findByTestId("support-reference")).toHaveTextContent(first.reference);
  });

  it("says plainly when no order matches", async () => {
    renderApp("/support?ref=BK-2222-2222", { apiKey: SUPPORT });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No order matches BK-2222-2222. Check the reference with the buyer",
    );
  });

  it("tells a buyer the page isn't for them", async () => {
    const order = await api.createOrder([1], { apiKey: "key-user-1" });
    renderApp(`/support?ref=${order.reference}`, { apiKey: "key-user-1" });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This page is for support staff. You're signed in as a buyer.",
    );
    expect(screen.queryByTestId("support-reference")).not.toBeInTheDocument();
  });

  it("says when a buyer id doesn't exist", async () => {
    renderApp("/support?buyer=999", { apiKey: SUPPORT });
    expect(await screen.findByRole("alert")).toHaveTextContent("There's no buyer with id 999.");
  });

  it("doesn't search for nothing", async () => {
    const { user } = renderApp("/support", { apiKey: SUPPORT });
    await user.click(await screen.findByRole("button", { name: "Find order" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});

describe("the buyer sees the reference to quote", () => {
  it("on the order page and in the list", async () => {
    const order = await api.createOrder([1], { apiKey: "key-user-1" });
    renderApp(`/orders/${order.id}`, { apiKey: "key-user-1" });
    expect(await screen.findByTestId("order-reference")).toHaveTextContent(order.reference);
  });
});

describe("holdLeft", () => {
  const now = Date.parse("2026-11-27T17:00:00Z");
  it("rounds down to whole minutes", () => {
    expect(holdLeft("2026-11-27T17:06:59Z", now)).toBe("6 min");
  });
  it("says under a minute at the end", () => {
    expect(holdLeft("2026-11-27T17:00:40Z", now)).toBe("under a minute");
  });
});

describe("support cancels for a buyer", () => {
  it("needs a reason, then shows the refund", async () => {
    const order = await api.createOrder([1], { apiKey: "key-user-1" });
    const { user } = renderApp(`/support?ref=${order.reference}`, { apiKey: SUPPORT });
    await user.click(await screen.findByRole("button", { name: "Cancel for buyer" }));
    const submit = screen.getByRole("button", { name: "Cancel and refund" });
    expect(submit).toBeDisabled();
    await user.type(screen.getByLabelText("Reason (kept in the audit log)"), "Buyer double-booked");
    await user.click(submit);

    expect(await screen.findByTestId("support-status")).toHaveTextContent("Cancelled");
    expect(screen.getByRole("row", { name: /^Refunded/ })).toHaveTextContent("$25.00");
    expect(screen.queryByRole("button", { name: "Cancel for buyer" })).not.toBeInTheDocument();
  });

  it("says when it's a goodwill exception past the deadline", async () => {
    const { db } = await import("../test/fakeApi");
    db.events[0]!.starts_at = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const order = await api.createOrder([1], { apiKey: "key-user-1" });
    const { user } = renderApp(`/support?ref=${order.reference}`, { apiKey: SUPPORT });
    await user.click(await screen.findByRole("button", { name: "Cancel for buyer" }));
    expect(screen.getByText(/goodwill exception/)).toBeInTheDocument();
  });

  it("shows each order's status in the buyer view", async () => {
    await api.createOrder([1], { apiKey: "key-user-1" });
    const gone = await api.createOrder([2], { apiKey: "key-user-1" });
    await api.cancelOrder(gone.id, { apiKey: "key-user-1" });
    renderApp("/support?buyer=2", { apiKey: SUPPORT });
    const table = await screen.findByRole("table", { name: /orders, newest first/ });
    const statuses = within(table)
      .getAllByRole("row")
      .slice(1)
      .map((r) => within(r).getAllByRole("cell")[5]!.textContent);
    expect(statuses).toEqual(["Cancelled", "Paid"]);
  });
});
