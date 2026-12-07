import { expect, test } from "./fixtures";

// The waitlist end to end against the real API: a sold-out event, a place in
// line, a seat that comes back, and the offer bought or turned down.
// Other buyers are seeded users outside the range the fixtures hand out.

test.describe("waitlist", () => {
  test("join a sold-out event's line, get the seat that comes back, buy it", async ({
    signedInPage: page,
    newEvent,
    bookingApi,
  }) => {
    const event = await newEvent(1);
    const owner = { "X-API-Key": "key-user-56" };
    const bought = await bookingApi.post("/orders", {
      headers: owner,
      data: { seat_ids: event.seatIds },
    });
    expect(bought.status()).toBe(201);

    await page.goto(`/events/${event.id}`);
    await page.getByRole("button", { name: "Join the waitlist" }).click();
    await expect(page.getByRole("status").filter({ hasText: "in line" })).toHaveText(
      /You're number 1 in line/,
    );

    // The owner cancels: the seat is held for the front of the line.
    const order = (await bought.json()) as { id: number };
    expect((await bookingApi.post(`/orders/${order.id}/cancel`, { headers: owner })).status()).toBe(
      200,
    );
    await page.reload();
    await expect(page.getByRole("status").filter({ hasText: "came back" })).toContainText(
      "A seat came back for you: Seat S-1",
    );
    await page.getByRole("button", { name: "Buy 1 seat" }).click();
    await expect(page).toHaveURL(/\/orders\/\d+/);
  });

  test("turning the offer down passes it to the next in line", async ({
    signedInPage: page,
    newEvent,
    bookingApi,
  }) => {
    const event = await newEvent(1);
    const owner = { "X-API-Key": "key-user-57" };
    const next = { "X-API-Key": "key-user-58" };
    const bought = await bookingApi.post("/orders", {
      headers: owner,
      data: { seat_ids: event.seatIds },
    });
    await page.goto(`/events/${event.id}`);
    await page.getByRole("button", { name: "Join the waitlist" }).click();
    await expect(page.getByRole("status").filter({ hasText: "in line" })).toBeVisible();
    expect((await bookingApi.put(`/events/${event.id}/waitlist`, { headers: next })).status()).toBe(
      200,
    );

    const order = (await bought.json()) as { id: number };
    await bookingApi.post(`/orders/${order.id}/cancel`, { headers: owner });
    await page.reload();
    await page.getByRole("button", { name: "Turn it down" }).click();
    await expect(page.getByRole("button", { name: "Join the waitlist" })).toBeVisible();

    const theirs = await (
      await bookingApi.get(`/events/${event.id}/waitlist`, { headers: next })
    ).json();
    expect(theirs.status).toBe("offered");
  });

  test("signed out, a sold-out event asks you to sign in to join", async ({
    page,
    newEvent,
    bookingApi,
  }) => {
    const event = await newEvent(1);
    await bookingApi.post("/orders", {
      headers: { "X-API-Key": "key-user-59" },
      data: { seat_ids: event.seatIds },
    });
    await page.goto(`/events/${event.id}`);
    const waitlist = page.getByRole("region", { name: "Waitlist" });
    await expect(waitlist).toContainText("Sold out.");
    await expect(waitlist.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      `/signin?next=%2Fevents%2F${event.id}`,
    );
  });
});
