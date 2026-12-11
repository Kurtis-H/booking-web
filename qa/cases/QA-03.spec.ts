import { expect, test } from "@playwright/test";
import { checkpoint } from "../evidence";
import { field, pickSeat } from "./_flow";
test("QA-03 a mistyped card number is named when you leave the field, and Buy stays off", async ({
  page,
}) => {
  await pickSeat(page);
  await field(page, "Expiry (MM/YY)").pressSequentially("1230");
  await field(page, "Security code").pressSequentially("123");
  const number = field(page, "Card number");
  await number.pressSequentially("4242 4242 4242 4241");
  await number.press("Tab");
  await expect(number).toHaveAttribute("aria-invalid", "true");
  await expect(number).toHaveAccessibleDescription(
    "That card number isn't valid. Check the digits.",
  );
  await expect(page.getByRole("button", { name: "Buy 1 seat" })).toBeDisabled();
  await checkpoint(page, "message shown");
});
