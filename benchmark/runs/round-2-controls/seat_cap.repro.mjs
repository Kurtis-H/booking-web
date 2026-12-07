import { expect } from "@playwright/test";
export async function repro(page, kit) {
  await kit.signIn(page);
  await page.goto(`/events/${Number(String(kit.buyer).split("-").pop()) - 250}`);
  for (let n = 1; n <= 11; n++) await page.getByTestId(`seat-R1-${n}`).click();
  await expect(page.getByText("You can buy up to 10 seats in one order.")).toBeVisible();
}
