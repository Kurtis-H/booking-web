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
