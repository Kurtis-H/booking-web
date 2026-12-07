import { expect } from "@playwright/test";

async function buyOneSeat(kit) {
  const eventId = 30 + Math.floor(Math.random() * 150);
  const seats = await kit.request(
    "GET",
    `/events/${eventId}/seats?limit=100&offset=0&status=available`,
  );
  const seat = seats.body.items[Math.floor(Math.random() * seats.body.items.length)];
  const order = await kit.request("POST", "/orders", { seat_ids: [seat.id] });
  expect(order.status).toBe(201);
  return order.body.id;
}

export async function repro(page, kit) {
  await kit.signIn(page);
  const older = await buyOneSeat(kit);
  await new Promise((r) => setTimeout(r, 1100));
  const newer = await buyOneSeat(kit);
  await page.goto("/orders");
  await expect(page.getByText("newest first")).toBeVisible();
  const orders = page.getByText(/^Order #\d+/);
  await expect(page.getByText(new RegExp(`^Order #${newer}\\b`))).toBeVisible();
  // Newest first, as the page says: the order just placed is at the top, the one before it second.
  await expect(orders.nth(0)).toHaveText(new RegExp(`^Order #${newer}\\b`));
  await expect(orders.nth(1)).toHaveText(new RegExp(`^Order #${older}\\b`));
}
