import { expect, test } from "@playwright/test";
import { field, pickSeat } from "./_flow";
test("QA-06 the payment panel has room around its fields on desktop and phone", async ({
  page,
}) => {
  await pickSeat(page);
  const panel = (await page.getByRole("region", { name: "Payment" }).boundingBox())!;
  const input = (await field(page, "Card number").boundingBox())!;
  expect(input.x - panel.x).toBeGreaterThanOrEqual(14);
  expect(panel.x + panel.width - (input.x + input.width)).toBeGreaterThanOrEqual(14);
});
