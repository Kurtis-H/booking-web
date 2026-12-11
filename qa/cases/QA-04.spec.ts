import { expect, test } from "@playwright/test";
import { checkpoint } from "../evidence";
import { field, pickSeat } from "./_flow";
test("QA-04 a test card still buys the seat", async ({ page }) => {
  await pickSeat(page);
  await field(page, "Card number").pressSequentially("4242424242424242");
  await field(page, "Expiry (MM/YY)").pressSequentially("1230");
  await field(page, "Security code").pressSequentially("123");
  await checkpoint(page, "card filled");
  await page.getByRole("button", { name: "Buy 1 seat" }).click();
  await expect(page.getByTestId("order-confirmation")).toContainText("confirmed");
});
