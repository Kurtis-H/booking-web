import { expect, test } from "@playwright/test";
import { checkpoint } from "../evidence";
import { field, pickSeat } from "./_flow";
test("QA-02 the expiry gets its slash, and 1/ becomes 01/", async ({ page }) => {
  await pickSeat(page);
  const expiry = field(page, "Expiry (MM/YY)");
  await expiry.pressSequentially("12x30");
  await expect(expiry).toHaveValue("12/30");
  await checkpoint(page, "12/30");
  await expiry.clear();
  await expiry.pressSequentially("1/2031");
  await expect(expiry).toHaveValue("01/2031");
});
