import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";

// Every main screen must have no WCAG 2.1 A/AA violations that axe can detect.
async function expectNoViolations(page: import("@playwright/test").Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  const summary = results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`);
  expect(summary).toEqual([]);
}

test("event list", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("event-card").first()).toBeVisible();
  await expectNoViolations(page);
});

test("event page with seats selected", async ({ signedInPage: page, newEvent }) => {
  const event = await newEvent(24);
  await page.goto(`/events/${event.id}`);
  await page.getByRole("button", { name: /^Seat S-1,/ }).click();
  await expectNoViolations(page);
});

test("event page with a hold, and a seat someone else holds", async ({
  signedInPage: page,
  newEvent,
  bookingApi,
}) => {
  const event = await newEvent(6);
  const rival = await bookingApi.put(`/events/${event.id}/hold`, {
    headers: { "X-API-Key": "key-user-57" },
    data: { seat_ids: [event.seatIds[5]] },
  });
  expect(rival.status()).toBe(200);
  await page.goto(`/events/${event.id}`);
  await expect(page.getByRole("img", { name: "Seat S-6, held by someone else" })).toBeVisible();
  await page.getByRole("button", { name: /^Seat S-1,/ }).click();
  await page.getByRole("button", { name: "Hold for 10 minutes" }).click();
  await expect(page.getByRole("timer")).toBeVisible();
  await expectNoViolations(page);
});

test("shop, with something added and a promo code applied", async ({ signedInPage: page }) => {
  await page.goto("/shop");
  await page.getByRole("button", { name: "One more Tote bag" }).click();
  await page.getByRole("button", { name: "Add a promo code" }).click();
  await page.getByLabel("Promo code").fill("WELCOME10");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByTestId("order-discount")).toBeVisible();
  await expectNoViolations(page);
});

test("event page with add-ons", async ({ signedInPage: page }) => {
  // Seeded events have add-ons (parking, drinks, a program).
  await page.goto("/events/3");
  await expect(page.getByRole("list", { name: "Add-ons for this event" })).toBeVisible();
  await page.getByRole("button", { name: "One more Drink voucher" }).click();
  await expectNoViolations(page);
});

// Each event gets one of six colors by its id, so a single event only ever tests one.
// Six events in a row cover every color: a contrast problem on one of them
// (white text on amber was one) can't hide behind whichever id a run happens to get.
test("every event color passes contrast", async ({ signedInPage: page, newEvent }) => {
  for (let i = 0; i < 6; i++) {
    const event = await newEvent(4);
    await page.goto(`/events/${event.id}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("meter")).toBeVisible();
    await expectNoViolations(page);
  }
});

test("sign in, with an error showing", async ({ page }) => {
  await page.goto("/signin");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expectNoViolations(page);
});

test("order confirmation", async ({ signedInPage: page, newEvent }) => {
  const event = await newEvent(1);
  await page.goto(`/events/${event.id}`);
  await page.getByRole("button", { name: /^Seat S-1,/ }).click();
  await page.getByRole("button", { name: "Buy 1 seat" }).click();
  await expect(page.getByTestId("order-confirmation")).toBeVisible();
  await expectNoViolations(page);
});

test("keyboard only: pick a seat and buy", async ({ signedInPage: page, newEvent }) => {
  const event = await newEvent(2);
  await page.goto(`/events/${event.id}`);
  const seat = page.getByRole("button", { name: /^Seat S-1,/ });
  await seat.focus();
  await page.keyboard.press("Enter");
  await expect(seat).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Buy 1 seat" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("order-confirmation")).toBeVisible();
});
