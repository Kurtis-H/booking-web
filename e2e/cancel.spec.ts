import { expect, test } from "./fixtures";

/** Cancelling against the real API: the refund, and the seat back on sale. */
test("a buyer cancels an order and the seat goes back on sale", async ({
  signedInPage: page,
  newEvent,
}) => {
  const event = await newEvent(3, 4500);
  await page.goto(`/events/${event.id}`);
  await page.getByRole("button", { name: /^Seat S-2,/ }).click();
  await page.getByRole("button", { name: "Buy 1 seat" }).click();
  await expect(page.getByTestId("order-confirmation")).toBeVisible();

  await page.getByRole("button", { name: "Cancel order" }).click();
  await page.getByRole("button", { name: "Yes, cancel and refund" }).click();
  await expect(page.getByTestId("order-cancelled")).toContainText("$45.00 refunded");

  await page.goto(`/events/${event.id}`);
  await expect(page.getByText("3 seats available")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Seat S-2,/ })).toBeEnabled();
});

// Exploratory find: with the order open in two tabs, cancelling in one and
// then the other showed "This order is already cancelled" under a confirm
// step that still offered "Yes, cancel and refund", and an order that still
// read as active until the page was reloaded.
test("cancelling an order already cancelled in another tab shows it as cancelled", async ({
  signedInPage: page,
  buyerKey,
  bookingApi,
}) => {
  const bought = await bookingApi.post("/orders", {
    headers: { "X-API-Key": buyerKey, "Idempotency-Key": crypto.randomUUID() },
    data: { products: [{ product_id: 92, quantity: 1 }] },
  });
  expect(bought.status()).toBe(201);
  const order = (await bought.json()) as { id: number };

  await page.goto(`/orders/${order.id}`);
  await page.getByRole("button", { name: "Cancel order" }).click();
  // The other tab gets there first.
  const elsewhere = await bookingApi.post(`/orders/${order.id}/cancel`, {
    headers: { "X-API-Key": buyerKey },
  });
  expect(elsewhere.status()).toBe(200);
  await page.getByRole("button", { name: "Yes, cancel and refund" }).click();

  await expect(page.getByTestId("order-cancelled")).toContainText("$12.00 refunded");
  await expect(page.getByRole("status")).toHaveText("This order is already cancelled");
  await expect(page.getByRole("button", { name: "Yes, cancel and refund" })).toBeHidden();
});
