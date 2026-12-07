import { expect } from "@playwright/test";

// A key/session that has stopped working (revoked, signed out elsewhere).
export async function repro(page, kit) {
  await page.addInitScript(() => sessionStorage.setItem("booking.apiKey", "key-user-99999"));
  await page.goto("/orders");
  await expect(page.getByText("Your session has ended. Please sign in again.")).toBeVisible();
  await expect(page.getByText(/Please refresh to try again/)).toHaveCount(0);
}
