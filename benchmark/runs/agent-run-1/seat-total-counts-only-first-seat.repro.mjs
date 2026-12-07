import { expect } from "@playwright/test";

export async function repro(page, kit) {
  await kit.signIn(page);
  const eventId = 1 + Math.floor(Math.random() * 30);
  await page.goto(`/events/${eventId}`);
  const seats = page.locator('button.seat[aria-pressed="false"]');
  await expect(seats.nth(2)).toBeVisible();
  const prices = [];
  for (let i = 0; i < 3; i++) {
    const seat = seats.nth(0);
    const label = await seat.getAttribute("aria-label");
    prices.push(Math.round(parseFloat(label.match(/\$([\d.,]+)/)[1].replace(/,/g, "")) * 100));
    await seat.click();
  }
  await expect(page.getByRole("button", { name: "Buy 3 seats" })).toBeVisible();
  const sum = prices.reduce((a, b) => a + b, 0);
  const expected = "$" + (sum / 100).toFixed(2);
  await expect(page.getByTestId("order-total")).toHaveText(expected);
}
