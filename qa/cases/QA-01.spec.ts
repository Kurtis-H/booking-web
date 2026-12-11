import { expect, test } from "@playwright/test";
import { checkpoint } from "../evidence";
import { field, pickSeat } from "./_flow";
test("QA-01 the card number is grouped in fours and keeps only digits", async ({ page }) => {
  await pickSeat(page);
  await field(page, "Card number").pressSequentially("4242abcd4242-4242 4242");
  await expect(field(page, "Card number")).toHaveValue("4242 4242 4242 4242");
  await checkpoint(page, "grouped");
});
