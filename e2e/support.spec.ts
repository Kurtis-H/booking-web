import { expect, test } from "./fixtures";

/**
 * The support console against the real API: the reference a buyer sees on
 * their order page is enough for support to find the order and the buyer.
 */
test("support finds a buyer's order from the reference on their order page", async ({
  signedInPage: page,
  browser,
  newEvent,
}) => {
  const event = await newEvent(3, 4200);
  await page.goto(`/events/${event.id}`);
  await page.getByRole("button", { name: /^Seat S-1,/ }).click();
  await page.getByRole("button", { name: "Buy 1 seat" }).click();
  const reference = (await page.getByTestId("order-reference").textContent())?.trim() ?? "";
  expect(reference).toMatch(/^BK-[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/);

  // A separate browser session, signed in as support staff.
  const staff = await browser.newContext();
  const desk = await staff.newPage();
  await desk.addInitScript(() => sessionStorage.setItem("booking.apiKey", "key-support"));
  await desk.goto("/support");
  // Read over the phone: lower case, spaces for dashes.
  await desk.getByLabel("Order reference").fill(reference.toLowerCase().replace(/-/g, " "));
  await desk.getByRole("button", { name: "Find order" }).click();

  await expect(desk.getByTestId("support-reference")).toHaveText(reference);
  await expect(desk.getByRole("article")).toContainText("Seat S-1");
  await expect(desk.getByTestId("support-total")).toHaveText("$42.00");

  await desk.getByRole("button", { name: "Orders and holds" }).click();
  await expect(desk.getByRole("button", { name: reference })).toBeVisible();
  await staff.close();
});

test("a buyer can't use the support console", async ({ signedInPage: page }) => {
  await page.goto("/support?ref=BK-2222-2222");
  await expect(page.getByRole("alert")).toHaveText(
    "This page is for support staff. You're signed in as a buyer.",
  );
});
