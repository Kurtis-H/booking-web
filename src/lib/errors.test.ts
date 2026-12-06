import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, RequestTimeoutError } from "../api/client";
import {
  cancelErrorMessage,
  chatErrorMessage,
  holdErrorMessage,
  isCheckoutKeyConflict,
  loadErrorMessage,
  orderErrorMessage,
} from "./errors";

describe("orderErrorMessage", () => {
  it.each([
    [409, /someone just took one of those seats/i],
    [404, /no longer exists/i],
    [401, /sign in again/i],
    [500, /something went wrong/i],
    [503, /check my orders before trying again/i],
  ])("status %i", (status, message) => {
    expect(orderErrorMessage(new ApiError(status, "x"))).toMatch(message);
  });

  it("tells you how long to wait when rate limited", () => {
    expect(orderErrorMessage(new ApiError(429, "x", 7))).toBe(
      "Too many requests. Please wait 7 seconds and try again.",
    );
    expect(orderErrorMessage(new ApiError(429, "x"))).toMatch(/wait a moment/);
  });

  it("handles errors that aren't from the API", () => {
    expect(orderErrorMessage(new TypeError("Failed to fetch"))).toMatch(/something went wrong/i);
  });
});

describe("an order that timed out", () => {
  it("says the outcome is unknown, and that trying again is safe", () => {
    expect(orderErrorMessage(new RequestTimeoutError())).toMatch(
      /can't tell whether your order went through. Trying again is safe/,
    );
  });

  it("tells an idempotency-key conflict apart from a taken seat", () => {
    const placing = new ApiError(409, "This order is still being placed. Check your orders.");
    expect(orderErrorMessage(placing)).toMatch(/still being placed/);
    expect(isCheckoutKeyConflict(placing)).toBe(true);
    const reused = new ApiError(
      409,
      "This Idempotency-Key was already used for a different order.",
    );
    expect(orderErrorMessage(reused)).toMatch(/basket changed/);
    expect(isCheckoutKeyConflict(new ApiError(409, "One or more seats are already taken"))).toBe(
      false,
    );
  });
});

describe("loadErrorMessage", () => {
  it("has a specific message for not found", () => {
    expect(loadErrorMessage(new ApiError(404, "x"))).toBe("We couldn't find that.");
    expect(loadErrorMessage(new Error("boom"))).toMatch(/refresh/);
    expect(loadErrorMessage(new RequestTimeoutError())).toMatch(/couldn't load this: .* too long/);
  });
});

describe("the three kinds of conflict", () => {
  it("tells a seat that's held apart from one that's sold", () => {
    const held = new ApiError(409, "One or more seats are held by another buyer");
    expect(orderErrorMessage(held)).toMatch(/someone is holding one of those seats/i);
    expect(holdErrorMessage(held)).toMatch(/someone is holding one of those seats/i);
  });

  it("explains the buyer limit instead of blaming another buyer", () => {
    const limit = new ApiError(409, "You can hold at most 10 seats for one event");
    expect(orderErrorMessage(limit)).toBe(
      "You can have at most 10 seats for one event, counting seats you've already bought and seats you're holding.",
    );
    expect(orderErrorMessage(limit)).not.toMatch(/someone/i);
  });

  it("falls back to a general message for a failed hold", () => {
    expect(holdErrorMessage(new ApiError(500, "x"))).toBe(
      "We couldn't hold those seats. Please try again.",
    );
    expect(holdErrorMessage(new ApiError(401, "x"))).toMatch(/sign in again/i);
  });
});

describe("shop conflicts", () => {
  it.each([
    "Only 2 of Parking left",
    "Tour T-shirt is sold out",
    "That promo code has expired",
    "Add-ons need a seat at their event, in this order or one you've already bought",
    "You can buy at most 2 of Parking in one order",
  ])("shows the API's own words: %s", (detail) => {
    expect(orderErrorMessage(new ApiError(409, detail))).toBe(detail);
  });
});

describe("the limits from pentest BP-09 and BP-10", () => {
  it("passes the hold time limit through, so the buyer knows when to try again", () => {
    const message =
      "You've held seats for this event for 20 minutes. Buy them now, or hold seats again in 9 minutes.";
    expect(holdErrorMessage(new ApiError(409, message, 540))).toBe(message);
  });

  it("says how many minutes to wait after too many promo codes", () => {
    const blocked = new ApiError(
      429,
      "Too many promo codes tried. Please wait before trying another.",
      112,
    );
    expect(orderErrorMessage(blocked)).toBe(
      "Too many promo codes tried. Please wait 2 minutes before trying another.",
    );
    expect(orderErrorMessage(new ApiError(429, "Too many promo codes tried.", 30))).toBe(
      "Too many promo codes tried. Please wait 1 minute before trying another.",
    );
  });

  it("still says seconds for the general rate limit", () => {
    expect(orderErrorMessage(new ApiError(429, "Rate limit exceeded", 7))).toBe(
      "Too many requests. Please wait 7 seconds and try again.",
    );
  });
});

// Found by mutation testing (Stryker): these messages had no test, so any of
// them could be emptied or swapped without a failure.
describe("cancelErrorMessage", () => {
  it.each([
    [
      new ApiError(409, "Too late to cancel: the event is within 24 hours"),
      "Too late to cancel: the event is within 24 hours",
    ],
    [new ApiError(401, "x"), "Your session has ended. Please sign in again."],
    [new ApiError(404, "x"), "We couldn't find that order."],
    [
      new RequestTimeoutError(),
      "We didn't hear back, so we can't tell whether the order was cancelled. Reload the page to check.",
    ],
    [new ApiError(500, "x"), "Something went wrong cancelling the order. Please try again."],
    [
      new TypeError("Failed to fetch"),
      "Something went wrong cancelling the order. Please try again.",
    ],
  ])("%s", (error, message) => {
    expect(cancelErrorMessage(error)).toBe(message);
  });
});

describe("chatErrorMessage", () => {
  it.each([
    [new RequestTimeoutError(), "The assistant took too long to answer. Please try again."],
    [new ApiError(401, "x"), "Your session has ended. Please sign in again."],
    [new ApiError(422, "x"), "Ask one question of up to 500 characters, on one line."],
    [new ApiError(429, "x", 9), "You've sent a lot of messages. Please wait 9 seconds."],
    [new ApiError(429, "x"), "You've sent a lot of messages. Please wait a moment."],
    [
      new ApiError(503, "x"),
      "The assistant isn't available right now. Please try again in a minute.",
    ],
    [new ApiError(500, "x"), "Something went wrong sending your message. Please try again."],
  ])("%s", (error, message) => {
    expect(chatErrorMessage(error)).toBe(message);
  });
});

describe("a feature switched off after the page loaded (403, in the API's words)", () => {
  it.each([
    [
      "Using promo codes isn't available to you yet",
      "Promo codes can't be used right now. Remove the code to place your order.",
    ],
    [
      "Paying by card at checkout, with a shipping address for merch isn't available to you yet",
      "Card payment isn't available right now. The page has been refreshed: please try again.",
    ],
    [
      "Buying products (merch and event add-ons) isn't available to you yet",
      "The shop has closed for now, so products can't be bought. Remove them to buy your seats.",
    ],
    ["Something else isn't available to you yet", "That isn't available right now."],
  ])("%s", (detail, message) => {
    expect(orderErrorMessage(new ApiError(403, detail))).toBe(message);
  });

  it("says how many minutes to wait after too many refused cards", () => {
    const refused = (seconds: number) =>
      orderErrorMessage(new ApiError(429, "Too many cards were refused.", seconds));
    expect(refused(60)).toBe(
      "Too many cards were refused. Please wait 1 minute before trying again.",
    );
    expect(refused(600)).toBe(
      "Too many cards were refused. Please wait 10 minutes before trying again.",
    );
  });
});

describe("shop conflicts pass the API's words through, and only those", () => {
  it.each(["Only 2 of Parking left", "Parking is sold out", "You can buy at most 4 of Parking"])(
    "%s",
    (detail) => {
      expect(orderErrorMessage(new ApiError(409, detail))).toBe(detail);
    },
  );

  it.each([
    // The anchors matter: "left" or "sold out" mid-sentence is a seat conflict.
    "Seats left in the cart were taken",
    "Seat A1 sold out earlier today",
  ])("%s is a taken seat", (detail) => {
    expect(orderErrorMessage(new ApiError(409, detail))).toMatch(/someone just took/i);
  });
});

describe("loadErrorMessage with the unknown-key bug planted", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("tells a buyer with an unknown key to refresh, as the bug did", () => {
    vi.stubEnv("VITE_PLANTED_BUG", "unknown-key");
    expect(loadErrorMessage(new ApiError(401, "Invalid API key"))).toMatch(/refresh/i);
  });
});
