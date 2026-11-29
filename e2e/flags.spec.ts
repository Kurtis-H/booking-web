import { expect, test } from "./fixtures";

const ADMIN = { "X-API-Key": "key-admin" };

/**
 * The shop switched off in the real API: the website hides it, and the API
 * refuses it too, for anyone calling it directly. Runs in its own project,
 * after every other test (playwright.config.ts).
 */
test.afterEach(async ({ bookingApi }) => {
  const restored = await bookingApi.put("/admin/flags/shop", {
    headers: ADMIN,
    data: { enabled: true, rollout_percent: 100 },
  });
  expect(restored.status()).toBe(200);
});

test("with the shop switched off, the website hides it and the API refuses it", async ({
  signedInPage: page,
  bookingApi,
  buyerKey,
  newEvent,
}) => {
  const event = await newEvent(3, 3000);
  const parking = await bookingApi.post("/admin/products", {
    headers: ADMIN,
    data: { event_id: event.id, name: "E2E parking", category: "parking", price_cents: 1200 },
  });
  expect(parking.status()).toBe(201);

  // On: the shop and the event's add-ons are there.
  await page.goto(`/events/${event.id}`);
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link", { name: "Shop" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Add-ons" })).toBeVisible();

  const off = await bookingApi.put("/admin/flags/shop", {
    headers: ADMIN,
    data: { enabled: false, rollout_percent: 100 },
  });
  expect(off.status()).toBe(200);

  // Off: a fresh load hides it everywhere, and seats still sell.
  await page.goto(`/events/${event.id}`);
  await expect(page.getByRole("button", { name: /^Seat S-1,/ })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Shop" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Add-ons" })).toHaveCount(0);
  await page.getByRole("button", { name: /^Seat S-1,/ }).click();
  await page.getByRole("button", { name: "Buy 1 seat" }).click();
  await expect(page.getByTestId("order-confirmation")).toBeVisible();

  await page.goto("/shop");
  await expect(page.getByRole("heading", { name: "The shop is closed right now" })).toBeVisible();

  // Hiding it isn't enough: a direct call to the API is refused as well.
  const direct = await bookingApi.post("/orders", {
    headers: { "X-API-Key": buyerKey },
    data: { products: [{ product_id: (await parking.json()).id, quantity: 1 }] },
  });
  expect(direct.status()).toBe(403);
});
