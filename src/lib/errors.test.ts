import { describe, expect, it } from "vitest";
import { ApiError, RequestTimeoutError } from "../api/client";
import { holdErrorMessage, loadErrorMessage, orderErrorMessage } from "./errors";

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
  it("says the outcome is unknown and where to check", () => {
    expect(orderErrorMessage(new RequestTimeoutError())).toMatch(
      /can't tell whether your order went through. Check My orders/,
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
