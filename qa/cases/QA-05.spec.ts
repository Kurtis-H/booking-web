import { expect, test } from "@playwright/test";
import { checkpoint } from "../evidence";
import { field, signIn } from "./_flow";
test("QA-05 the shop names a missing address and a short ZIP", async ({ page }) => {
  await signIn(page);
  await page.getByRole("link", { name: "Shop" }).click();
  await page.getByRole("button", { name: "One more Tour T-shirt" }).click();
  await field(page, "Full name").click();
  await field(page, "Full name").press("Tab");
  await expect(field(page, "Full name")).toHaveAccessibleDescription("Enter the name to ship to.");
  const zip = field(page, "ZIP code");
  await zip.pressSequentially("84a00");
  await zip.press("Tab");
  await expect(zip).toHaveValue("8400");
  await expect(zip).toHaveAccessibleDescription("Enter a 5-digit ZIP code.");
  await checkpoint(page, "address messages");
});
