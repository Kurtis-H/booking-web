import { expect } from "@playwright/test";
export async function repro(page, kit) {
  await kit.signIn(page);
  await page.goto("/events/1");
  await expect(page.getByText(/12:00\s?PM MST/)).toBeVisible();
}
