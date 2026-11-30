import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";

const ADMIN = { "X-API-Key": "key-admin" };
// The same WCAG 2.2 A/AA rules as accessibility.spec.ts (a spec can't import another).
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/**
 * Card checkout against the real API, with its fake card processor (test
 * cards only). Card checkout starts off in the API, and turning it on makes a
 * card part of every order, so this runs in its own project after the others
 * (playwright.config.ts) and turns it back off afterwards.
 */
test.beforeEach(async ({ bookingApi }) => {
  const on = await bookingApi.put("/admin/flags/card_checkout", {
    headers: ADMIN,
    data: { enabled: true, rollout_percent: 100 },
  });
  expect(on.status()).toBe(200);
});

test.afterEach(async ({ bookingApi }) => {
  const off = await bookingApi.put("/admin/flags/card_checkout", {
    headers: ADMIN,
    data: { enabled: false, rollout_percent: 100 },
  });
  expect(off.status()).toBe(200);
});

test("pays for seats with a test card, and a declined card says why", async ({
  signedInPage: page,
  newEvent,
}) => {
  const event = await newEvent(2, 3000);
  await page.goto(`/events/${event.id}`);
  await page.getByRole("button", { name: /^Seat S-1,/ }).click();
  const buy = page.getByRole("button", { name: "Buy 1 seat" });
  await expect(buy).toBeDisabled();

  // Declined first: nothing is bought, and the reason is shown.
  await page.getByLabel("Card number").fill("4000 0000 0000 0002");
  await page.getByLabel("Expiry (MM/YY)").fill("12/34");
  await page.getByLabel("Security code").fill("123");
  await buy.click();
  await expect(page.getByRole("alert")).toHaveText("Your card was declined. Try another card.");

  // Then a good card.
  await page.getByLabel("Card number").fill("4242 4242 4242 4242");
  await buy.click();
  await expect(page.getByTestId("order-confirmation")).toBeVisible();
  await expect(page.getByTestId("order-payment")).toHaveText("Visa ending 4242");
  await expect(page.getByTestId("order-detail-total")).toHaveText("$30.00");
  // Nothing of the card is kept in the browser.
  const stored = await page.evaluate(() => JSON.stringify({ ...sessionStorage, ...localStorage }));
  expect(stored).not.toContain("4242");
});

test("ships merch to the address given", async ({ signedInPage: page, bookingApi }) => {
  const poster = await bookingApi.post("/admin/products", {
    headers: ADMIN,
    data: { name: "E2E checkout poster", category: "merch", price_cents: 1200 },
  });
  expect(poster.status()).toBe(201);

  await page.goto("/shop");
  await page.getByRole("button", { name: "One more E2E checkout poster" }).click();
  await page.getByLabel("Card number").fill("4242 4242 4242 4242");
  await page.getByLabel("Expiry (MM/YY)").fill("12/34");
  await page.getByLabel("Security code").fill("123");
  await page.getByLabel("Full name").fill("Ada Lovelace");
  await page.getByLabel("Street address").fill("1 Main St");
  await page.getByLabel("City").fill("Eagle Mountain");
  await page.getByLabel("State").selectOption("UT");
  await page.getByLabel("ZIP code").fill("84005");
  await page.getByRole("button", { name: "Buy 1 item" }).click();

  await expect(page.getByTestId("order-confirmation")).toBeVisible();
  await expect(page.getByTestId("order-shipping")).toContainText("Eagle Mountain, UT 84005");
  await expect(page.getByTestId("order-payment")).toHaveText("Visa ending 4242");
});

test("only test cards are taken, and the number is never shown back", async ({
  signedInPage: page,
  newEvent,
}) => {
  const event = await newEvent(1, 3000);
  await page.goto(`/events/${event.id}`);
  await page.getByRole("button", { name: /^Seat S-1,/ }).click();
  await page.getByLabel("Card number").fill("4111 1111 1111 1111");
  await page.getByLabel("Expiry (MM/YY)").fill("12/34");
  await page.getByLabel("Security code").fill("123");
  await page.getByRole("button", { name: "Buy 1 seat" }).click();
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("This demo only takes test cards");
  await expect(alert).not.toContainText("4111");
});

test("the card and address fields meet WCAG 2.2 AA", async ({ signedInPage: page, bookingApi }) => {
  const poster = await bookingApi.post("/admin/products", {
    headers: ADMIN,
    data: { name: "E2E a11y poster", category: "merch", price_cents: 1200 },
  });
  expect(poster.status()).toBe(201);
  await page.goto("/shop");
  await page.getByRole("button", { name: "One more E2E a11y poster" }).click();
  await expect(page.getByRole("group", { name: "Ship merch to" })).toBeVisible();
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);
});
