import { expect, test } from "./fixtures";

/**
 * What axe can't check: where keyboard focus goes after an action, and that
 * every page says what it is. A keyboard or screen-reader user who loses focus
 * is sent back to the top of the page, and has to find their place again.
 */

const focused = (page: import("@playwright/test").Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    return el && el !== document.body
      ? (el.getAttribute("aria-label") ?? el.textContent ?? "").trim()
      : "(nothing: focus fell back to the page)";
  });

test("each page has its own title (2.4.2)", async ({ signedInPage: page, newEvent }) => {
  const event = await newEvent(2);
  const titles: Record<string, string> = {};
  for (const path of ["/", `/events/${event.id}`, "/shop", "/orders", "/signin", "/no-such-page"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    titles[path] = await page.title();
  }
  expect(new Set(Object.values(titles)).size, JSON.stringify(titles)).toBe(6);
  expect(titles[`/events/${event.id}`]).toMatch(/^E2E .* \| Booking$/);
});

test("following a link moves focus to the new page's heading (2.4.3)", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Shop" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
});

test("keyboard only: cancel an order, with focus kept in place", async ({
  signedInPage: page,
  newEvent,
}) => {
  const event = await newEvent(1);
  await page.goto(`/events/${event.id}`);
  await page.getByRole("button", { name: /^Seat S-1,/ }).click();
  await page.getByRole("button", { name: "Buy 1 seat" }).click();

  const cancel = page.getByRole("button", { name: "Cancel order" });
  await cancel.focus();
  await page.keyboard.press("Enter");
  // The confirm step replaces the button: focus goes to its first choice.
  expect(await focused(page)).toBe("Yes, cancel and refund");
  await page.keyboard.press("Tab");
  expect(await focused(page)).toBe("Keep my order");
  await page.keyboard.press("Enter");
  // Backing out returns focus to the button that opened it.
  await expect(cancel).toBeFocused();

  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  // The outcome takes focus, so it's read out and the user is where it happened.
  await expect(page.getByTestId("order-cancelled")).toBeFocused();
});

test("keyboard only: a promo code", async ({ signedInPage: page }) => {
  await page.goto("/shop");
  await page.getByRole("button", { name: "One more Tote bag" }).click();
  await page.getByRole("button", { name: "Add a promo code" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Promo code")).toBeFocused();
  await page.keyboard.type("WELCOME10");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("order-discount")).toBeVisible();
});

test("keyboard only: support finds and cancels an order", async ({
  page,
  newEvent,
  bookingApi,
}) => {
  const event = await newEvent(1);
  const placed = await bookingApi.post("/orders", {
    headers: { "X-API-Key": "key-user-59" },
    data: { seat_ids: [event.seatIds[0]] },
  });
  const { reference } = (await placed.json()) as { reference: string };
  await page.addInitScript(() => sessionStorage.setItem("booking.apiKey", "key-support"));
  await page.goto("/support");
  await page.getByLabel("Order reference").focus();
  await page.keyboard.type(reference);
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("support-reference")).toHaveText(reference);

  await page.getByRole("button", { name: "Cancel for buyer" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Reason (kept in the audit log)")).toBeFocused();
  await page.keyboard.type("Buyer asked by phone");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("support-status")).toHaveText("Cancelled");
});
