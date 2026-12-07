import { expect } from "@playwright/test";

export async function repro(page, kit) {
  await kit.signIn(page);
  const eventId = 30 + Math.floor(Math.random() * 150);
  await page.goto(`/events/${eventId}`);
  await expect(page.getByText("Up to 10 seats per order.")).toBeVisible();
  // Eleven free seats (row 1 can have someone else's seat taken, so pick from all free ones).
  const free = page.locator("button.seat:not([disabled])");
  await expect(free.nth(10)).toBeVisible();
  const ids = await free.evaluateAll((els) => els.slice(0, 11).map((e) => e.dataset.testid));
  const summary = page.getByTestId("order-summary");
  for (const id of ids.slice(0, 10))
    await page.getByTestId(id).click({ force: true, timeout: 2000 });
  await expect(summary.getByText(/^Seat R\d+-\d+/)).toHaveCount(10);
  await page.getByTestId(ids[10]).click({ force: true, timeout: 2000 });
  await page.waitForTimeout(800);
  // The order never holds more than the 10 seats the page allows.
  const seatLines = await summary.getByText(/^Seat R\d+-\d+/).count();
  expect(seatLines).toBeLessThanOrEqual(10);
  await expect(summary.getByRole("button", { name: "Buy 11 seats" })).toHaveCount(0);
}
