import { expect } from "@playwright/test";

export async function repro(page, kit) {
  await page.clock.install();
  await kit.signIn(page);
  // A random event, so earlier runs' holds don't get in the way.
  const eventId = 30 + Math.floor(Math.random() * 150);
  await page.goto(`/events/${eventId}`);
  await page.locator("button.seat").first().click();
  await page.getByRole("button", { name: /Hold for/ }).click();
  await expect(page.getByText(/^Held for you/)).toBeVisible();
  // About 9:04 left: the seconds have a single digit.
  await page.clock.fastForward(55_000);
  await page.waitForTimeout(300);
  const body = await page.locator("body").innerText();
  const timer = body.match(/Held for you ·\s*(\S+)/)[1];
  expect(timer).toMatch(/^\d{1,2}:\d{2}$/);
}
