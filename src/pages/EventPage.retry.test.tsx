import { screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { db } from "../test/fakeApi";
import { renderApp } from "../test/render";
import { server } from "../test/setup";

const seatButton = (label: string) =>
  screen.findByRole("button", { name: new RegExp(`^Seat ${label},`) });

/**
 * A retried checkout never buys twice (api-performance-lab docs/idempotency.md).
 * The first try is placed by the fake API but its answer is lost, as when the
 * connection drops after paying; the buyer clicks Buy again.
 */
describe("retrying a checkout", () => {
  it("sends an idempotency key with the order", async () => {
    const keys: (string | null)[] = [];
    server.use(
      http.post("*/api/orders", ({ request }) => {
        keys.push(request.headers.get("Idempotency-Key"));
        // No answer: the fake API's own handler places the order.
      }),
    );
    const { user } = renderApp("/events/1", { apiKey: "key-user-1" });
    await user.click(await seatButton("R1-1"));
    await user.click(screen.getByRole("button", { name: "Buy 1 seat" }));
    await screen.findByTestId("order-confirmation");
    expect(keys).toHaveLength(1);
    expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("a lost answer, then a second click: one order, not two", async () => {
    const keys: (string | null)[] = [];
    let first = true;
    server.use(
      http.post("*/api/orders", async ({ request }) => {
        keys.push(request.headers.get("Idempotency-Key"));
        if (first) {
          first = false;
          // Let the fake API place it, then drop the answer.
          await fetch(request.clone());
          return HttpResponse.error();
        }
        // No answer: the fake API's own handler places (or replays) the order.
      }),
    );
    const { user } = renderApp("/events/1", { apiKey: "key-user-1" });
    await user.click(await seatButton("R1-2"));
    await user.click(screen.getByRole("button", { name: "Buy 1 seat" }));
    await screen.findByRole("alert");
    await user.click(screen.getByRole("button", { name: "Buy 1 seat" }));
    await screen.findByTestId("order-confirmation");
    // Three requests reach the API (the lost one is counted on its way in and
    // again as it reaches the fake API), all with the one key.
    expect(new Set(keys).size).toBe(1);
    expect(db.orders.filter((o) => o.owner === "key-user-1")).toHaveLength(1);
  });

  it("a different basket is a different purchase, with a new key", async () => {
    const keys: (string | null)[] = [];
    server.use(
      http.post("*/api/orders", ({ request }) => {
        keys.push(request.headers.get("Idempotency-Key"));
        return HttpResponse.json(
          { detail: "One or more seats are already taken" },
          { status: 409 },
        );
      }),
    );
    const { user } = renderApp("/events/1", { apiKey: "key-user-1" });
    await user.click(await seatButton("R1-3"));
    await user.click(screen.getByRole("button", { name: "Buy 1 seat" }));
    await screen.findByRole("alert");
    await user.click(await seatButton("R1-4"));
    await user.click(screen.getByRole("button", { name: "Buy 1 seat" }));
    await screen.findAllByRole("alert");
    expect(keys).toHaveLength(2);
    expect(keys[1]).not.toBe(keys[0]);
  });
});

describe("buying while the browser is offline", () => {
  it("fails at once with a message, instead of waiting silently to buy later", async () => {
    const { onlineManager } = await import("@tanstack/react-query");
    server.use(http.post("*/api/orders", () => HttpResponse.error()));
    const { user } = renderApp("/events/1", { apiKey: "key-user-1" });
    await user.click(await seatButton("R1-5"));
    onlineManager.setOnline(false); // the connection goes as the buyer taps Buy
    try {
      await user.click(screen.getByRole("button", { name: "Buy 1 seat" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("Check you're online");
    } finally {
      onlineManager.setOnline(true);
    }
  });
});
