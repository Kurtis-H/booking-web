import { expect, test, type Page } from "@playwright/test";
import { fakeApi } from "./fakeApi";

/**
 * Visual regression: each key screen is compared with an approved screenshot,
 * on desktop and on a phone. A change in layout, color, spacing or fonts
 * fails the test with a diff image. Baselines are made in CI (see README).
 */

const signIn = (page: Page) =>
  page.addInitScript(() => sessionStorage.setItem("booking.apiKey", "key-user-1"));

test.beforeEach(async ({ page }) => {
  // "Today" is fixed, so any relative dates render the same on every run.
  await page.clock.setFixedTime(new Date("2026-11-27T17:00:00Z"));
});

test("event list", async ({ page }) => {
  await fakeApi(page);
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Jazz at the Grand" })).toBeVisible();
  await expect(page).toHaveScreenshot("event-list.png", { fullPage: true });
});

test("seat map with seats selected", async ({ page }) => {
  await fakeApi(page);
  await signIn(page);
  await page.goto("/events/1");
  for (const seat of ["B-6", "B-7", "B-8"]) {
    await page.getByRole("button", { name: `Seat ${seat}, $90.00` }).click();
  }
  await expect(page.getByTestId("order-total")).toHaveText("$270.00");
  await expect(page).toHaveScreenshot("seat-map.png", { fullPage: true });
});

test("seat map with seats held for you", async ({ page }) => {
  await fakeApi(page, { myHold: ["B-3", "B-4"] });
  await signIn(page);
  await page.goto("/events/1");
  await expect(page.getByRole("timer")).toHaveText("9:41");
  await expect(page.getByRole("button", { name: "Seat B-3, $90.00" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page).toHaveScreenshot("seat-map-held.png", { fullPage: true });
});

test("seat map with an add-on and a promo code", async ({ page }) => {
  await fakeApi(page);
  await signIn(page);
  await page.goto("/events/1");
  await page.getByRole("button", { name: "Seat B-6, $90.00" }).click();
  await page.getByRole("button", { name: "Seat B-7, $90.00" }).click();
  await page.getByRole("button", { name: "One more Parking" }).click();
  await page.getByRole("button", { name: "Add a promo code" }).click();
  await page.getByLabel("Promo code").fill("WELCOME10");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByTestId("order-total")).toHaveText("$175.50");
  // Back to the top: a full-page shot taken while scrolled draws the sticky
  // header part-way down the page.
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page).toHaveScreenshot("event-with-add-ons.png", { fullPage: true });
});

test("shop", async ({ page }) => {
  await fakeApi(page);
  await signIn(page);
  await page.goto("/shop");
  await page.getByRole("button", { name: "One more Tour T-shirt" }).click();
  await page.getByRole("button", { name: "One more Tote bag" }).click();
  await expect(page.getByTestId("order-total")).toHaveText("$43.00");
  await expect(page).toHaveScreenshot("shop.png", { fullPage: true });
});

test("shop closed by its feature flag", async ({ page }) => {
  await fakeApi(page, { shopClosed: true });
  await signIn(page);
  await page.goto("/shop");
  await expect(page.getByRole("heading", { name: "The shop is closed right now" })).toBeVisible();
  await expect(page).toHaveScreenshot("shop-closed.png", { fullPage: true });
});

test("seat map when a seat is taken first", async ({ page }) => {
  await fakeApi(page, { orderFails: 409 });
  await signIn(page);
  await page.goto("/events/1");
  await page.getByRole("button", { name: "Seat B-6, $90.00" }).click();
  await page.getByRole("button", { name: "Buy 1 seat" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByTestId("order-summary")).toHaveScreenshot("seat-taken.png");
});

test("seat map when the service is busy", async ({ page }) => {
  await fakeApi(page, { orderFails: 503 });
  await signIn(page);
  await page.goto("/events/1");
  await page.getByRole("button", { name: "Seat B-6, $90.00" }).click();
  await page.getByRole("button", { name: "Buy 1 seat" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByTestId("order-summary")).toHaveScreenshot("service-busy.png");
});

test("sold-out event", async ({ page }) => {
  await fakeApi(page, { soldOut: true });
  await page.goto("/events/1");
  await expect(page.getByText("No seats are available for this event.")).toBeVisible();
  await expect(page).toHaveScreenshot("sold-out.png", { fullPage: true });
});

test("loading", async ({ page }) => {
  await fakeApi(page, { hang: true });
  await page.goto("/");
  await expect(page.getByRole("status")).toBeVisible();
  await expect(page).toHaveScreenshot("loading.png");
});

test("order confirmation", async ({ page }) => {
  await fakeApi(page);
  await signIn(page);
  await page.goto("/events/1");
  await page.getByRole("button", { name: "Seat B-6, $90.00" }).click();
  await page.getByRole("button", { name: "Buy 1 seat" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Order #1042" })).toBeVisible();
  await expect(page).toHaveScreenshot("order-confirmation.png", { fullPage: true });
});

test("my orders", async ({ page }) => {
  await fakeApi(page);
  await signIn(page);
  await page.goto("/orders");
  await expect(page.getByTestId("order-row")).toBeVisible();
  await expect(page).toHaveScreenshot("my-orders.png", { fullPage: true });
});

test("sign in", async ({ page }) => {
  await fakeApi(page);
  await page.goto("/signin");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(page).toHaveScreenshot("sign-in.png", { fullPage: true });
});

test("create an account, with a password rule broken", async ({ page }) => {
  await fakeApi(page);
  await page.goto("/signup");
  await page.getByLabel("Name").fill("Ada Lovelace");
  await page.getByLabel("Email").fill("ada@example.test");
  await page.getByLabel("Password").fill("short");
  await page.route("**/api/auth/register", (route) =>
    route.fulfill({ status: 400, json: { detail: "Use at least 12 characters" } }),
  );
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page).toHaveScreenshot("create-account.png", { fullPage: true });
});

const signInAsSupport = (page: Page) =>
  page.addInitScript(() => sessionStorage.setItem("booking.apiKey", "key-support"));

test("support console: an order", async ({ page }) => {
  await fakeApi(page);
  await signInAsSupport(page);
  await page.goto("/support?ref=bk-h6rt-w3kp");
  await expect(page.getByTestId("support-reference")).toHaveText("BK-H6RT-W3KP");
  await expect(page).toHaveScreenshot("support-order.png", { fullPage: true });
});

test("support console: a buyer's orders and holds", async ({ page }) => {
  await fakeApi(page);
  await signInAsSupport(page);
  await page.goto("/support?buyer=58");
  await expect(page.getByRole("heading", { name: "User 57" })).toBeVisible();
  await expect(page).toHaveScreenshot("support-buyer.png", { fullPage: true });
});

test("cancelling an order: the confirm step", async ({ page }) => {
  await fakeApi(page);
  await signIn(page);
  await page.goto("/orders/1042");
  await page.getByRole("button", { name: "Cancel order" }).click();
  await expect(page.getByRole("button", { name: "Yes, cancel and refund" })).toBeVisible();
  await expect(page).toHaveScreenshot("cancel-confirm.png", { fullPage: true });
});

test("a cancelled order", async ({ page }) => {
  await fakeApi(page, { cancelled: true });
  await signIn(page);
  await page.goto("/orders/1042");
  await expect(page.getByTestId("order-cancelled")).toBeVisible();
  await expect(page).toHaveScreenshot("order-cancelled.png", { fullPage: true });
});
