import { expect, test } from "./fixtures";

test.describe("browsing", () => {
  test("lists events and pages through them", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Upcoming events" })).toBeVisible();
    await expect(page.getByTestId("event-card").first()).toBeVisible();
    await expect(page.getByText(/^Page 1 of \d+$/)).toBeVisible();

    await page.getByRole("button", { name: "Next" }).click();
    await expect(page).toHaveURL(/\?page=2$/);
    await expect(page.getByText(/^Page 2 of \d+$/)).toBeVisible();
  });

  test("signed-out visitors are asked to sign in before buying", async ({ page, newEvent }) => {
    const event = await newEvent(2);
    await page.goto(`/events/${event.id}`);
    await page.getByRole("link", { name: "Sign in to buy" }).click();
    await page.getByRole("button", { name: "use the demo account" }).click();
    // back on the event, now able to buy
    await expect(page).toHaveURL(new RegExp(`/events/${event.id}$`));
    await expect(page.getByRole("button", { name: "Select seats to buy" })).toBeDisabled();
  });
});

// Exploratory finds: addresses with ids the API never gives out. A too-big id
// read as an outage ("We couldn't load this right now"), "1e3" opened event
// 1000, and a bad order id left "Loading order…" on screen for good.
test.describe("addresses with ids that can't exist", () => {
  for (const id of ["2147483648", "1e3", "0x1", "007", "-1"]) {
    test(`event ${id} is refused as not valid`, async ({ page }) => {
      await page.goto(`/events/${id}`);
      await expect(page.getByRole("alert")).toHaveText("That isn't a valid event.");
    });
  }

  for (const id of ["2147483648", "abc", "0", "-3", "1.5"]) {
    test(`order ${id} is refused as not valid`, async ({ signedInPage: page }) => {
      await page.goto(`/orders/${id}`);
      await expect(page.getByRole("alert")).toHaveText("That isn't a valid order.");
    });
  }
});

test.describe("buying", () => {
  test("buys two seats and finds them under My orders", async ({
    signedInPage: page,
    newEvent,
  }) => {
    const event = await newEvent(4, 3500);
    await page.goto(`/events/${event.id}`);

    await page.getByRole("button", { name: /^Seat S-1,/ }).click();
    await page.getByRole("button", { name: /^Seat S-2,/ }).click();
    await expect(page.getByTestId("order-total")).toHaveText("$70.00");
    await page.getByRole("button", { name: "Buy 2 seats" }).click();

    await expect(page.getByTestId("order-confirmation")).toBeVisible();
    await expect(page.getByTestId("order-detail-total")).toHaveText("$70.00");
    await expect(page.getByRole("cell", { name: "S-1", exact: true })).toBeVisible();
    await expect(page.getByRole("cell", { name: "S-2", exact: true })).toBeVisible();
    const orderHeading = await page.getByRole("heading", { level: 1 }).textContent();

    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: "My orders" })
      .click();
    await expect(page.getByTestId("order-row").first()).toContainText(orderHeading!.trim());

    // the seats are gone from the event
    await page.goto(`/events/${event.id}`);
    await expect(page.getByText("2 seats available")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Seat S-1,/ })).toHaveCount(0);
  });

  test("losing a seat to another buyer is handled cleanly", async ({
    signedInPage: page,
    newEvent,
    bookingApi,
  }) => {
    const event = await newEvent(2);
    await page.goto(`/events/${event.id}`);
    await page.getByRole("button", { name: /^Seat S-1,/ }).click();

    // Someone else buys the same seat while we're deciding.
    const rival = await bookingApi.post("/orders", {
      headers: { "X-API-Key": "key-user-55" },
      data: { seat_ids: [event.seatIds[0]] },
    });
    expect(rival.status()).toBe(201);

    await page.getByRole("button", { name: "Buy 1 seat" }).click();
    await expect(page.getByRole("alert")).toContainText("Someone just took one of those seats");
    await expect(page.getByRole("button", { name: /^Seat S-1,/ })).toHaveCount(0);
    await expect(page.getByTestId("order-total")).toHaveText("$0.00");
  });

  test("a hold keeps seats from another buyer until it's released", async ({
    signedInPage: page,
    newEvent,
    bookingApi,
  }) => {
    const event = await newEvent(3);
    await page.goto(`/events/${event.id}`);
    await page.getByRole("button", { name: /^Seat S-1,/ }).click();
    await page.getByRole("button", { name: "Hold for 10 minutes" }).click();
    await expect(page.getByRole("timer")).toHaveText(/^(10:00|9:\d\d)$/);
    await expect(page.getByText("2 seats available")).toBeVisible();

    // Another buyer can't have it, and sees it as held.
    const rival = await bookingApi.post("/orders", {
      headers: { "X-API-Key": "key-user-56" },
      data: { seat_ids: [event.seatIds[0]] },
    });
    expect(rival.status()).toBe(409);
    expect((await rival.json()).detail).toBe("One or more seats are held by another buyer");

    // The hold survives a reload.
    await page.reload();
    await expect(page.getByRole("timer")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Seat S-1,/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await page.getByRole("button", { name: "Release" }).click();
    await expect(page.getByRole("timer")).toHaveCount(0);
    const afterRelease = await bookingApi.post("/orders", {
      headers: { "X-API-Key": "key-user-56" },
      data: { seat_ids: [event.seatIds[0]] },
    });
    expect(afterRelease.status()).toBe(201);
  });

  test("seats with an add-on and a promo code, priced before you pay", async ({
    signedInPage: page,
    newEvent,
    bookingApi,
  }) => {
    const event = await newEvent(2, 4000);
    const parking = await bookingApi.post("/admin/products", {
      headers: { "X-API-Key": "key-admin" },
      data: {
        event_id: event.id,
        name: "Parking",
        category: "parking",
        price_cents: 1500,
        stock: 5,
        max_per_order: 2,
      },
    });
    expect(parking.status()).toBe(201);

    await page.goto(`/events/${event.id}`);
    await page.getByRole("button", { name: /^Seat S-1,/ }).click();
    await page.getByRole("button", { name: "One more Parking" }).click();
    await expect(page.getByTestId("order-total")).toHaveText("$55.00");
    await page.getByRole("button", { name: "Add a promo code" }).click();
    await page.getByLabel("Promo code").fill("welcome10");
    await page.getByRole("button", { name: "Apply" }).click();
    await expect(page.getByTestId("order-discount")).toContainText("−$5.50");
    await expect(page.getByTestId("order-total")).toHaveText("$49.50");

    await page.getByRole("button", { name: "Buy 1 seat and 1 item" }).click();
    await expect(page.getByRole("heading", { level: 1, name: /^Order #\d+$/ })).toBeVisible();
    await expect(page.getByRole("cell", { name: "Parking × 1" })).toBeVisible();
    await expect(page.getByTestId("order-detail-total")).toHaveText("$49.50");
  });

  // Exploratory find: a code pasted with a hidden character (a zero-width
  // space from a chat app or a PDF) reached the API, which refused it with a
  // 422, and the buyer was told "Something went wrong placing your order".
  test("a promo code pasted with hidden characters still applies", async ({
    signedInPage: page,
  }) => {
    await page.goto("/shop");
    await page.getByRole("button", { name: "One more Tour T-shirt" }).click();
    await page.getByRole("button", { name: "Add a promo code" }).click();
    await page.getByLabel("Promo code").fill("\u200bshop5\u00a0\ufeff");
    await page.getByRole("button", { name: "Apply" }).click();
    await expect(page.getByTestId("order-discount")).toHaveText(
      /^Discount \(SHOP5\)Remove code−\$5\.00$/,
    );
    await expect(page.getByTestId("order-total")).toHaveText("$20.00");
  });

  test("a promo code with characters no code uses is caught before it's sent", async ({
    signedInPage: page,
  }) => {
    const quotes: string[] = [];
    page.on("request", (r) => r.url().endsWith("/quote") && quotes.push(r.postData() ?? ""));
    await page.goto("/shop");
    await page.getByRole("button", { name: "One more Poster" }).click();
    await page.getByRole("button", { name: "Add a promo code" }).click();
    await page.getByLabel("Promo code").fill("SHOP_5!");
    await page.getByRole("button", { name: "Apply" }).click();
    await expect(page.getByRole("alert")).toHaveText(
      "Promo codes use only letters, numbers and dashes. Check the code and try again.",
    );
    await expect(page.getByLabel("Promo code")).toBeFocused();
    expect(quotes.some((body) => body.includes("SHOP_5"))).toBe(false);
  });

  test("merch from the shop, no ticket needed", async ({ signedInPage: page }) => {
    await page.goto("/shop");
    await page.getByRole("button", { name: "One more Poster" }).click();
    await page.getByRole("button", { name: "Buy 1 item" }).click();
    await expect(page.getByRole("cell", { name: "Poster × 1" })).toBeVisible();
  });

  test("cannot read another buyer's order", async ({
    signedInPage: page,
    newEvent,
    bookingApi,
  }) => {
    const event = await newEvent(1);
    const theirs = await bookingApi.post("/orders", {
      headers: { "X-API-Key": "key-user-56" },
      data: { seat_ids: event.seatIds },
    });
    const { id } = (await theirs.json()) as { id: number };
    await page.goto(`/orders/${id}`);
    await expect(page.getByRole("alert")).toHaveText("We couldn't find that.");
  });
});

test("an unknown API key is refused", async ({ page }) => {
  await page.goto("/signin");
  await page.getByText("Use an API key instead (for testers)").click();
  await page.getByLabel("API key").fill("key-not-real");
  await page.getByRole("button", { name: "Sign in with the key" }).click();
  await expect(page.getByRole("alert")).toHaveText("That API key wasn't recognized.");
});
