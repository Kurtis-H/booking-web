import { expect } from "@playwright/test";

export async function repro(page, kit) {
  await kit.signIn(page);
  const eventId = 30 + Math.floor(Math.random() * 150);
  const seats = await kit.request(
    "GET",
    `/events/${eventId}/seats?limit=100&offset=0&status=available`,
  );
  const seat = seats.body.items[Math.floor(Math.random() * seats.body.items.length)];
  const order = await kit.request("POST", "/orders", { seat_ids: [seat.id] });
  expect(order.status).toBe(201);
  const cancelBy = new Date(order.body.cancel_by);
  const day = cancelBy.toLocaleDateString("en-US", {
    timeZone: "America/New_York",
    month: "short",
    day: "numeric",
  });
  await page.goto(`/orders/${order.body.id}`);
  const line = page.getByText(/Free cancellation until/);
  await expect(line).toBeVisible();
  // The deadline is a day before the show, not the show itself.
  await expect(line).toContainText(day);
}
