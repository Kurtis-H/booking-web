import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { db, setFlag } from "../test/fakeApi";
import { renderApp } from "../test/render";

const nav = () => screen.getByRole("navigation", { name: "Main" });
const pickFirstSeat = async (user: ReturnType<typeof renderApp>["user"]) =>
  user.click(await screen.findByRole("button", { name: /^Seat R1-1,/ }));

describe("feature flags", () => {
  it("shows the shop, add-ons and promo codes when everything is on", async () => {
    const { user } = renderApp("/events/1", { apiKey: "key-user-1" });
    await pickFirstSeat(user);
    expect(within(nav()).getByRole("link", { name: "Shop" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Add-ons" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add a promo code" })).toBeInTheDocument();
  });

  it("with the shop off, hides it everywhere but still sells seats", async () => {
    setFlag("shop", false);
    const { user } = renderApp("/events/1", { apiKey: "key-user-1" });
    await pickFirstSeat(user);
    await waitFor(() =>
      expect(within(nav()).queryByRole("link", { name: "Shop" })).not.toBeInTheDocument(),
    );
    expect(screen.queryByRole("heading", { name: "Add-ons" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Buy 1 seat" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Order #1" })).toBeInTheDocument();
    expect(db.orders[0]?.products).toEqual([]);
  });

  it("says the shop is closed to anyone who opens it directly", async () => {
    setFlag("shop", false);
    renderApp("/shop");
    expect(await screen.findByText(/The shop is closed right now/)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Merch" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "see events" })).toHaveAttribute("href", "/");
  });

  it("with promo codes off, offers no code field", async () => {
    setFlag("promo_codes", false);
    const { user } = renderApp("/events/1", { apiKey: "key-user-1" });
    await pickFirstSeat(user);
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Add a promo code" })).not.toBeInTheDocument(),
    );
    expect(screen.getByRole("heading", { name: "Add-ons" })).toBeInTheDocument();
  });

  it("asks for each buyer's own answer during a rollout", async () => {
    // Rolled out to buyer 1 only: visitors and buyer 2 don't see the shop.
    setFlag("shop", true, ["key-user-1"]);
    const visitor = renderApp("/");
    await screen.findByRole("heading", { level: 1 });
    await waitFor(() =>
      expect(within(nav()).queryByRole("link", { name: "Shop" })).not.toBeInTheDocument(),
    );
    visitor.unmount();

    const inRollout = renderApp("/", { apiKey: "key-user-1" });
    expect(await within(nav()).findByRole("link", { name: "Shop" })).toBeInTheDocument();
    inRollout.unmount();

    renderApp("/", { apiKey: "key-user-2" });
    await screen.findByRole("heading", { level: 1 });
    await waitFor(() =>
      expect(within(nav()).queryByRole("link", { name: "Shop" })).not.toBeInTheDocument(),
    );
  });

  it("explains a feature switched off after the page loaded, and catches up", async () => {
    const { user } = renderApp("/events/1", { apiKey: "key-user-1" });
    await pickFirstSeat(user);
    await user.click(await screen.findByRole("button", { name: "One more Parking" }));
    setFlag("shop", false); // switched off while the buyer was choosing

    await user.click(screen.getByRole("button", { name: "Buy 1 seat and 1 item" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The shop has closed for now, so products can't be bought. Remove them to buy your seats.",
    );
    expect(db.orders).toEqual([]); // the fake API refuses, like the real one
    await waitFor(() =>
      expect(screen.queryByRole("heading", { name: "Add-ons" })).not.toBeInTheDocument(),
    );
    expect(within(nav()).queryByRole("link", { name: "Shop" })).not.toBeInTheDocument();

    // The hidden parking is out of the basket too, so the seat can be bought.
    await user.click(screen.getByRole("button", { name: "Buy 1 seat" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Order #1" })).toBeInTheDocument();
    expect(db.orders[0]?.products).toEqual([]);
  });
});
