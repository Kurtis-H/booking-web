import { expect, test } from "./fixtures";

/**
 * Bad networks, against the real API (Round 3 portfolio review, A4): what a
 * buyer on a train sees. Playwright cuts or slows the browser's requests;
 * the API itself is untouched, so whatever reaches it really happens.
 */

test("a connection that drops after paying: the retry gets the same order, not a second", async ({
  signedInPage: page,
  buyerKey,
  bookingApi,
  newEvent,
}) => {
  const event = await newEvent(3, 2500);
  let lost = false;
  await page.route("**/api/orders", async (route) => {
    if (route.request().method() !== "POST" || lost) return route.fallback();
    lost = true;
    await route.fetch(); // the API places the order...
    await route.abort("connectionreset"); // ...and the answer never arrives
  });
  await page.goto(`/events/${event.id}`);
  await page.getByRole("button", { name: /^Seat S-1,/ }).click();
  await page.getByRole("button", { name: "Buy 1 seat" }).click();
  await expect(page.getByRole("alert")).toContainText("you won't be charged twice");
  // The seat is still picked, so trying again is one click.
  await page.getByRole("button", { name: "Buy 1 seat" }).click();
  await expect(page.getByTestId("order-confirmation")).toBeVisible();

  const orders = await bookingApi.get("/orders?limit=100", { headers: { "X-API-Key": buyerKey } });
  const forEvent = (
    (await orders.json()) as { items: { items: { seat_id: number }[] }[] }
  ).items.filter((o) => o.items.some((i) => event.seatIds.includes(i.seat_id)));
  expect(forEvent).toHaveLength(1);
});

test("offline at checkout: the app says so, and buying works once back online", async ({
  signedInPage: page,
  context,
  newEvent,
}) => {
  const event = await newEvent(3, 2500);
  await page.goto(`/events/${event.id}`);
  await page.getByRole("button", { name: /^Seat S-2,/ }).click();
  await context.setOffline(true);
  await page.getByRole("button", { name: "Buy 1 seat" }).click();
  await expect(page.getByRole("alert")).toContainText("Check you're online");
  await context.setOffline(false);
  await page.getByRole("button", { name: "Buy 1 seat" }).click();
  await expect(page.getByTestId("order-confirmation")).toBeVisible();
});

test("a slow network shows a loading state, then the event", async ({ page, newEvent }) => {
  const event = await newEvent(3, 2500);
  await page.route(`**/api/events/${event.id}`, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2_000)); // a slow 3G round trip
    await route.fallback();
  });
  await page.goto(`/events/${event.id}`);
  await expect(page.getByText("Loading event…")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("E2E a slow network");
});

test("an API that stops answering gives up with a message, not an endless spinner", async ({
  page,
  newEvent,
}) => {
  const event = await newEvent(3, 2500);
  // Never answer: the app's 10 second limit has to end it (resilience-lab RL-04).
  await page.route(`**/api/events/${event.id}`, () => new Promise<void>(() => {}));
  await page.goto(`/events/${event.id}`);
  await expect(page.getByText("took too long to answer")).toBeVisible({ timeout: 25_000 });
});
