import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { db } from "../test/fakeApi";
import { renderApp } from "../test/render";

/**
 * A 7 PM show is at 7 PM, wherever the buyer is (Round 3 portfolio review, A2).
 * The tests run in whatever zone the machine is in: the expected text is the
 * venue's, so a machine in any other zone would show the old bug.
 */
describe("event times", () => {
  it("show in the venue's zone, with the zone named, on the list and the event page", async () => {
    db.events[0]!.starts_at = "2027-07-15T01:00:00Z";
    db.events[0]!.time_zone = "America/New_York";
    const { user } = renderApp("/");
    expect(await screen.findByText("Wed, Jul 14, 2027, 9:00 PM EDT")).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: db.events[0]!.name }));
    expect(await screen.findByText(/· Wed, Jul 14, 2027, 9:00 PM EDT$/)).toBeInTheDocument();
  });

  it("a Utah show reads as Utah time to everyone", async () => {
    db.events[0]!.starts_at = "2027-01-15T02:00:00Z";
    db.events[0]!.time_zone = "America/Denver";
    renderApp("/");
    expect(await screen.findByText("Thu, Jan 14, 2027, 7:00 PM MST")).toBeInTheDocument();
  });
});
