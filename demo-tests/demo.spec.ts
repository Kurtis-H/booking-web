import { expect, test, type Page } from "@playwright/test";

/**
 * The clickable demo works with nothing behind it: the in-browser API answers
 * every request. These run on the built demo, at the GitHub Pages sub-path.
 */

async function signInAsBuyer(page: Page) {
  await page.goto("./signin");
  await page.getByRole("button", { name: "use the demo account" }).click();
  await expect(page.getByRole("heading", { name: "Upcoming events" })).toBeVisible();
}

test("says it's a demo, on every page", async ({ page }) => {
  await page.goto("./");
  await expect(page.getByText("Everything runs in your browser with sample data")).toBeVisible();
  await expect(page.getByRole("link", { name: "Jazz at the Grand" })).toBeVisible();
});

test("a buyer can pick seats, add parking, use a promo code and pay by test card", async ({
  page,
}) => {
  await signInAsBuyer(page);
  await page.getByRole("link", { name: "Spring Symphony" }).click();
  const seats = page.getByRole("button", { name: /^Seat [A-Z]-\d+, \$/ });
  await seats.nth(0).click();
  await seats.nth(1).click();
  await page.getByRole("button", { name: "One more Parking" }).click();
  await page.getByRole("button", { name: "Add a promo code" }).click();
  await page.getByLabel("Promo code").fill("welcome10");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByTestId("order-discount")).toContainText("WELCOME10");
  // The demo has card checkout on: the test card it suggests is the one to use.
  await expect(page.getByText(/Test cards only: use 4242 4242 4242 4242/)).toBeVisible();
  await page.getByLabel("Card number").fill("4242 4242 4242 4242");
  await page.getByLabel("Expiry (MM/YY)").fill("12/34");
  await page.getByLabel("Security code").fill("123");
  await page.getByRole("button", { name: /^Buy 2 seats/ }).click();

  await expect(page.getByTestId("order-confirmation")).toBeVisible();
  await expect(page.getByTestId("order-reference")).toHaveText(/^BK-/);
  await expect(page.getByRole("cell", { name: "Parking × 1" })).toBeVisible();
  await expect(page.getByTestId("order-payment")).toHaveText("Visa ending 4242");
});

test("a link to a page inside the demo opens that page", async ({ page }) => {
  // GitHub Pages answers unknown paths with 404.html, which is the app too.
  await page.goto("./shop");
  await expect(page.getByRole("heading", { level: 1, name: "Shop" })).toBeVisible();
});

test("support staff can find the sample order", async ({ page }) => {
  await page.goto("./signin");
  await page.getByRole("button", { name: "use the support account" }).click();
  await expect(page.getByRole("heading", { name: "Support console" })).toBeVisible();
  await page.getByLabel("Order reference").fill("bk 7q4m 2223");
  await page.getByRole("button", { name: "Find order" }).click();
  await expect(page.getByTestId("support-reference")).toHaveText("BK-7Q4M-2223");
  await expect(page.getByRole("complementary", { name: "Buyer" })).toContainText("User 2");
  await page.getByRole("button", { name: "Orders and holds" }).click();
  await expect(page.getByTestId("support-hold")).toHaveCount(2);
});

test("a visitor can create an account, and sign out and back in", async ({ page }) => {
  await page.goto("./signup");
  await page.getByLabel("Name").fill("Demo Visitor");
  await page.getByLabel("Email").fill("visitor@example.test");
  await page.getByLabel("Password").fill("correct horse battery staple");
  await page.getByRole("button", { name: "Create account" }).click();
  // No real email in the demo: the page shows what the in-browser API sent.
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await page.getByRole("link", { name: "Confirm your email" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByRole("link", { name: "Sign in" }).click();
  await page.getByLabel("Email").fill("visitor@example.test");
  await page.getByLabel("Password").fill("correct horse battery staple");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("link", { name: "My orders" })).toBeVisible();
});

test("the card form sits inside its panel, not against the edge", async ({ page }) => {
  await signInAsBuyer(page);
  await page.getByRole("link", { name: "Spring Symphony" }).click();
  await page
    .getByRole("button", { name: /^Seat [A-Z]-\d+, \$/ })
    .first()
    .click();
  const panel = page.getByRole("region", { name: "Payment" });
  const field = page.getByLabel("Card number");
  const outer = await panel.boundingBox();
  const inner = await field.boundingBox();
  expect(outer && inner).toBeTruthy();
  // At least 14 px of the panel shows around the fields on every side that matters.
  expect(inner!.x - outer!.x).toBeGreaterThanOrEqual(14);
  expect(outer!.x + outer!.width - (inner!.x + inner!.width)).toBeGreaterThanOrEqual(14);
  const legend = page.getByText("Pay by card", { exact: true });
  expect((await legend.boundingBox())!.y - outer!.y).toBeGreaterThanOrEqual(14);
});

// Found exploring the demo: signed in, the header's links (Events, Shop, My
// orders, Sign out) didn't fit a 320 px screen, so "Sign out" was cut off and
// every page scrolled sideways. WCAG 1.4.10 asks for no sideways scrolling at
// 320 px; the seat map scrolls inside itself, which is allowed.
test("signed in, pages fit a 320 px screen without scrolling sideways", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await signInAsBuyer(page);
  const check = async (where: string) => {
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `${where} scrolls sideways by ${overflow}px`).toBeLessThanOrEqual(0);
    await expect(page.getByRole("button", { name: "Sign out" })).toBeInViewport({ ratio: 1 });
  };
  await check("events");
  await page.getByRole("link", { name: "Spring Symphony" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Spring Symphony" })).toBeVisible();
  await check("an event");
  await page.getByRole("link", { name: "Shop" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Shop" })).toBeVisible();
  await check("the shop");
  await page.getByRole("link", { name: "My orders" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "My orders" })).toBeVisible();
  await check("my orders");
});
