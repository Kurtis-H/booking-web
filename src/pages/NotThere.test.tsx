import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderApp } from "../test/render";

// Found exploring the demo: an address that names no event or order showed one
// line of red text and nothing else: no heading, and no way on from the page.
describe("an address that names no event or order", () => {
  it.each([
    ["/events/abc", "Event not found", "That isn't a valid event.", "See all events", "/"],
    ["/events/999", "Event not found", "We couldn't find that.", "See all events", "/"],
    [
      "/orders/abc",
      "Order not found",
      "That isn't a valid order.",
      "See all your orders",
      "/orders",
    ],
    ["/orders/999", "Order not found", "We couldn't find that.", "See all your orders", "/orders"],
  ])("%s says so in a heading and links back", async (path, heading, says, link, href) => {
    renderApp(path, { apiKey: "key-user-1" });
    expect(await screen.findByRole("heading", { level: 1, name: heading })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(says);
    const main = screen.getByRole("main");
    expect(within(main).getByRole("link", { name: link })).toHaveAttribute("href", href);
  });
});
