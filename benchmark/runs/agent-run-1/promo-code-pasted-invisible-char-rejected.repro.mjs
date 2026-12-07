import { expect } from "@playwright/test";

// A code pasted from an email or chat often carries an invisible zero-width space.
export async function repro(page, kit) {
  await kit.signIn(page);
  await page.goto("/shop");
  await page.getByRole("button", { name: "One more Tour T-shirt" }).click();
  await expect(page.getByTestId("order-total")).toHaveText("$25.00");
  await page.getByRole("button", { name: "Add a promo code" }).click();
  await page.getByRole("textbox").fill("​WELCOME10");
  await page.getByRole("button", { name: "Apply" }).click();
  // WELCOME10 is 10% off: $25.00 -> $22.50
  await expect(page.getByTestId("order-total")).toHaveText("$22.50");
}
