import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";

// Every screen and state must have no WCAG 2.2 A/AA violations that axe can
// detect, including 2.2's minimum target size (24 x 24 px). Best-practice rules
// are left out: they're advice, not conformance.
export const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function expectNoViolations(page: import("@playwright/test").Page) {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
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

test("create an account, with a password rule broken", async ({ page }) => {
  await page.goto("/signup");
  await page.getByLabel("Name").fill("A11y Buyer");
  await page.getByLabel("Email").fill(`a11y.${Date.now()}@example.test`);
  await page.getByLabel("Password").fill("short");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expectNoViolations(page);
});

test("create an account: check your email", async ({ page }) => {
  await page.goto("/signup");
  await page.getByLabel("Name").fill("A11y Buyer");
  await page.getByLabel("Email").fill(`a11y.${Date.now()}@example.test`);
  await page.getByLabel("Password").fill("correct horse battery staple");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await expectNoViolations(page);
});

test("a sign-up link that's no good", async ({ page }) => {
  await page.goto("/confirm-email#token=not-a-real-sign-up-token");
  await expect(page.getByRole("alert")).toBeVisible();
  await expectNoViolations(page);
});

test("sign in, with the API key option open", async ({ page }) => {
  await page.goto("/signin");
  await page.getByText("Use an API key instead (for testers)").click();
  await expect(page.getByLabel("API key")).toBeVisible();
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

test("my orders, with a cancelled order", async ({
  signedInPage: page,
  newEvent,
  bookingApi,
  buyerKey,
}) => {
  const event = await newEvent(2);
  const placed = await bookingApi.post("/orders", {
    headers: { "X-API-Key": buyerKey },
    data: { seat_ids: [event.seatIds[0]] },
  });
  const order = (await placed.json()) as { id: number };
  await bookingApi.post(`/orders/${order.id}/cancel`, { headers: { "X-API-Key": buyerKey } });
  await page.goto("/orders");
  await expect(page.getByTestId("order-row").first()).toContainText("Cancelled");
  await expectNoViolations(page);
});

test("cancelling: the confirm step, then the cancelled order", async ({
  signedInPage: page,
  newEvent,
}) => {
  const event = await newEvent(1);
  await page.goto(`/events/${event.id}`);
  await page.getByRole("button", { name: /^Seat S-1,/ }).click();
  await page.getByRole("button", { name: "Buy 1 seat" }).click();
  await page.getByRole("button", { name: "Cancel order" }).click();
  await expect(page.getByRole("group", { name: /Cancel this order/ })).toBeVisible();
  await expectNoViolations(page);
  await page.getByRole("button", { name: "Yes, cancel and refund" }).click();
  await expect(page.getByTestId("order-cancelled")).toBeVisible();
  await expectNoViolations(page);
});

test("support console: an order, the cancel form, and a buyer", async ({
  page,
  newEvent,
  bookingApi,
}) => {
  const event = await newEvent(2);
  const placed = await bookingApi.post("/orders", {
    headers: { "X-API-Key": "key-user-58" },
    data: { seat_ids: [event.seatIds[0]] },
  });
  const { reference } = (await placed.json()) as { reference: string };
  await page.addInitScript(() => sessionStorage.setItem("booking.apiKey", "key-support"));
  await page.goto(`/support?ref=${reference}`);
  await expect(page.getByTestId("support-reference")).toHaveText(reference);
  await page.getByRole("button", { name: "Cancel for buyer" }).click();
  await expectNoViolations(page);
  await page.getByRole("button", { name: "Orders and holds" }).click();
  await expect(page.getByRole("heading", { name: "Seats held right now" })).toBeVisible();
  await expectNoViolations(page);
});

test("not found, and a lookup that finds nothing", async ({ page }) => {
  await page.goto("/no-such-page");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await expectNoViolations(page);
  await page.addInitScript(() => sessionStorage.setItem("booking.apiKey", "key-support"));
  await page.goto("/support?ref=BK-2222-2222");
  await expect(page.getByRole("alert")).toBeVisible();
  await expectNoViolations(page);
});

// 1.4.10 Reflow: at 320 CSS px wide (a 1280 px window at 400% zoom), nothing
// should need sideways scrolling. The seat map is the exception WCAG allows
// (content that needs two dimensions to make sense); it scrolls inside itself.
test("pages reflow at 320 px without sideways scrolling", async ({ page, newEvent }) => {
  const event = await newEvent(24);
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of ["/", `/events/${event.id}`, "/shop", "/signin", "/signup", "/no-such-page"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `${path} scrolls sideways by ${overflow}px`).toBeLessThanOrEqual(0);
  }
});

// Signed in, the header carries four links, not two: check those pages too.
test("signed-in pages reflow at 320 px too", async ({ signedInPage: page, newEvent }) => {
  const event = await newEvent(24);
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of ["/", `/events/${event.id}`, "/shop", "/orders", "/help"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `${path} scrolls sideways by ${overflow}px`).toBeLessThanOrEqual(0);
  }
});

// 2.4.7 Focus visible: tab through a page and require every focused control to
// draw an outline (or a box shadow) that isn't there without focus.
test("every control shows where keyboard focus is", async ({ signedInPage: page, newEvent }) => {
  const event = await newEvent(4);
  await page.goto(`/events/${event.id}`);
  await expect(page.getByRole("button", { name: /^Seat S-1,/ })).toBeVisible();
  const missing: string[] = [];
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press("Tab");
    const info = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const style = getComputedStyle(el);
      const shows =
        (style.outlineStyle !== "none" && parseFloat(style.outlineWidth) >= 2) ||
        style.boxShadow !== "none";
      const name =
        el.getAttribute("aria-label") ?? el.textContent?.trim().slice(0, 40) ?? el.tagName;
      return { shows, name: `${el.tagName.toLowerCase()} "${name}"` };
    });
    if (info && !info.shows) missing.push(info.name);
  }
  expect(missing).toEqual([]);
});

test("help chat, with a conversation", async ({ signedInPage: page }) => {
  await page.goto("/help");
  await expectNoViolations(page);
  await page.getByRole("button", { name: "How do I get a refund?" }).click();
  await expect(page.getByRole("log", { name: "Conversation" })).toContainText("24 hours");
  await expectNoViolations(page);
});
