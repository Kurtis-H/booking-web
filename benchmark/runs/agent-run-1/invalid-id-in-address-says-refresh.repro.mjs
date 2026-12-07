import { expect } from "@playwright/test";

export async function repro(page, kit) {
  await kit.signIn(page);
  await page.goto("/events/0");
  await expect(page.getByText("That isn't a valid event.")).toBeVisible();
  await expect(page.getByText(/Please refresh/)).toHaveCount(0);
  await page.goto("/orders/-1");
  await expect(page.getByText("That isn't a valid order.")).toBeVisible();
  await expect(page.getByText(/Please refresh/)).toHaveCount(0);
}
