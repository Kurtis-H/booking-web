import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { api } from "../api/client";
import { db } from "../test/fakeApi";
import { renderApp } from "../test/render";

const OWNER = { apiKey: "key-user-2" };

/** Event 1, sold out: seat 1 to key-user-2, every other seat sold. Returns the order. */
async function soldOut() {
  const order = await api.createOrder([1], OWNER);
  for (const seat of db.seats.get(1)!) if (seat.id !== 1) seat.status = "sold";
  return order;
}

describe("the waitlist", () => {
  it("isn't shown while seats are on sale", async () => {
    renderApp("/events/1", { apiKey: "key-user-1" });
    await screen.findByRole("heading", { name: "Choose your seats" });
    expect(screen.queryByRole("region", { name: "Waitlist" })).not.toBeInTheDocument();
  });

  it("joins a sold-out event's line, gets a returned seat selected, and can turn it down", async () => {
    const order = await soldOut();
    const { user, queryClient } = renderApp("/events/1", { apiKey: "key-user-1" });
    await user.click(await screen.findByRole("button", { name: "Join the waitlist" }));
    expect(await screen.findByText(/You're number 1 in line/)).toBeInTheDocument();

    await api.cancelOrder(order.id, OWNER);
    await queryClient.invalidateQueries({ queryKey: ["waitlist"] });

    const offer = await screen.findByText(/A seat came back for you/);
    expect(offer).toHaveTextContent("Seat R1-1");
    // In the venue's time, so it says which zone: found by exploring
    // (agent-run-2), where "held until 8:29 PM" read as New York time.
    expect(offer).toHaveTextContent(/held until .+ (MST|MDT)\./);
    // The offer is a hold: the seat is selected, ready to buy.
    await waitFor(async () =>
      expect(await screen.findByRole("button", { name: /^Seat R1-1,/ })).toHaveAttribute(
        "aria-pressed",
        "true",
      ),
    );

    await user.click(screen.getByRole("button", { name: "Turn it down" }));
    expect(await screen.findByRole("button", { name: "Join the waitlist" })).toBeInTheDocument();
    expect(db.holds.has(1)).toBe(false);
  });

  it("signed out, links to sign in and back", async () => {
    await soldOut();
    renderApp("/events/1");
    const waitlist = await screen.findByRole("region", { name: "Waitlist" });
    expect(within(waitlist).getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/signin?next=%2Fevents%2F1",
    );
  });
});
