import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { db, expireHolds, HOLD_MS, holdBehindTheScenes } from "../test/fakeApi";
import { renderApp } from "../test/render";

const seatButton = (label: string) =>
  screen.findByRole("button", { name: new RegExp(`^Seat ${label},`) });

describe("seat holds", () => {
  afterEach(() => vi.useRealTimers());

  it("holds the selected seats, counts down, and keeps them selected", async () => {
    const { user } = renderApp("/events/1", { apiKey: "key-user-1" });
    await user.click(await seatButton("R1-1"));
    await user.click(await seatButton("R1-2"));
    await user.click(screen.getByRole("button", { name: "Hold for 10 minutes" }));

    const banner = await screen.findByTestId("hold-banner");
    expect(within(banner).getByRole("timer")).toHaveTextContent(/^(10:00|9:5\d)$/);
    expect(screen.getByTestId("hold-news")).toHaveTextContent(
      "2 seats held for you for 10 minutes.",
    );
    expect(await seatButton("R1-1")).toHaveAttribute("aria-pressed", "true");
    // The hold matches the selection, so there's nothing more to hold.
    expect(screen.queryByRole("button", { name: /hold/i })).not.toBeInTheDocument();
    // Buying is unchanged.
    expect(screen.getByRole("button", { name: "Buy 2 seats" })).toBeEnabled();
    expect([...db.holds.keys()].sort()).toEqual([1, 2]);
  });

  it("offers to update the hold when the selection changes", async () => {
    const { user } = renderApp("/events/1", { apiKey: "key-user-1" });
    await user.click(await seatButton("R1-1"));
    await user.click(screen.getByRole("button", { name: "Hold for 10 minutes" }));
    await screen.findByTestId("hold-banner");
    await user.click(await seatButton("R1-3"));
    await user.click(screen.getByRole("button", { name: "Update hold" }));
    await waitFor(() => expect([...db.holds.keys()].sort()).toEqual([1, 3]));
  });

  it("picks up an existing hold when the page opens", async () => {
    holdBehindTheScenes(4, "key-user-1");
    renderApp("/events/1", { apiKey: "key-user-1" });
    expect(await screen.findByTestId("hold-banner")).toBeInTheDocument();
    expect(await seatButton("R1-4")).toHaveAttribute("aria-pressed", "true");
  });

  it("shows seats someone else holds in place, and they can't be picked", async () => {
    holdBehindTheScenes(2);
    const { user } = renderApp("/events/1", { apiKey: "key-user-1" });
    const held = await screen.findByRole("img", { name: "Seat R1-2, held by someone else" });
    expect(screen.queryByRole("button", { name: /^Seat R1-2,/ })).not.toBeInTheDocument();
    await user.click(held);
    expect(screen.getByTestId("order-total")).toHaveTextContent("$0.00");
    expect(screen.getByRole("list", { name: "Seat key" })).toHaveTextContent(/Held/);
  });

  it("explains when someone else holds a seat first", async () => {
    const { user } = renderApp("/events/1", { apiKey: "key-user-1" });
    await user.click(await seatButton("R1-1"));
    holdBehindTheScenes(1);
    await user.click(screen.getByRole("button", { name: "Buy 1 seat" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Someone is holding one of those seats right now.",
    );
  });

  it("releases the hold", async () => {
    const { user } = renderApp("/events/1", { apiKey: "key-user-1" });
    await user.click(await seatButton("R1-1"));
    await user.click(screen.getByRole("button", { name: "Hold for 10 minutes" }));
    await user.click(await screen.findByRole("button", { name: "Release" }));
    await waitFor(() => expect(screen.queryByTestId("hold-banner")).not.toBeInTheDocument());
    expect(db.holds.size).toBe(0);
    expect(screen.getByTestId("hold-news")).toHaveTextContent("Your seats are released.");
    expect(await seatButton("R1-1")).toHaveAttribute("aria-pressed", "false");
  });

  it("says so when the hold runs out", async () => {
    const { user } = renderApp("/events/1", { apiKey: "key-user-1" });
    await user.click(await seatButton("R1-1"));
    await user.click(screen.getByRole("button", { name: "Hold for 10 minutes" }));
    await screen.findByTestId("hold-banner");

    // Move the clock past the end of the hold; the countdown's next tick sees it.
    expireHolds();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + HOLD_MS + 1000);

    expect(await screen.findByRole("alert", {}, { timeout: 3000 })).toHaveTextContent(
      "Your hold ran out, so those seats are back on sale.",
    );
    expect(screen.queryByTestId("hold-banner")).not.toBeInTheDocument();
  });

  it("has no hold button when you're signed out", async () => {
    const { user } = renderApp("/events/1");
    await user.click(await seatButton("R1-1"));
    expect(screen.queryByRole("button", { name: /hold/i })).not.toBeInTheDocument();
  });
});
