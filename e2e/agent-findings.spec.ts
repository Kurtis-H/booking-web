import { expect, test } from "./fixtures";

// Real problems the blind exploration run noticed (benchmark/README.md,
// agent-run-1): not planted, present in every build. Each test failed before
// its fix.

test("My orders reaches orders past the first 50", async ({ page, bookingApi }) => {
  const key = "key-user-53";
  const headers = { "X-API-Key": key };
  const merch = (await (await bookingApi.get("/products?limit=100")).json()) as {
    id: number;
    stock_left: number | null;
  }[];
  const unlimited = merch.find((p) => p.stock_left === null) ?? merch[0]!;
  const mine = async () =>
    (
      (await (await bookingApi.get("/orders?limit=100", { headers })).json()) as {
        items: unknown[];
      }
    ).items.length;
  for (let have = await mine(); have < 51; have += 1) {
    const placed = await bookingApi.post("/orders", {
      headers,
      data: { products: [{ product_id: unlimited.id, quantity: 1 }] },
    });
    expect(placed.status()).toBe(201);
  }

  await page.addInitScript((k) => sessionStorage.setItem("booking.apiKey", k), key);
  await page.goto("/orders");
  await expect(page.getByTestId("order-row")).toHaveCount(50);
  await page.getByRole("button", { name: "Show older orders" }).click();
  await expect.poll(() => page.getByTestId("order-row").count()).toBeGreaterThan(50);
});

test("a page of events past the last says so and links to the last one", async ({ page }) => {
  await page.goto("/?page=99");
  await expect(page.getByRole("status")).toContainText("There's no page 99");
  await page.getByRole("link", { name: /Go to page \d+/ }).click();
  await expect(page.getByTestId("event-card").first()).toBeVisible();
  await expect(page.getByText("Page 99 of")).toHaveCount(0);
});

test("a name that's too long is named as the problem at sign-up", async ({ page }) => {
  await page.goto("/signup");
  await page.getByLabel("Name").fill("A".repeat(101));
  await page.getByLabel("Email").fill(`e2e.longname.${Date.now()}@example.test`);
  await page.getByLabel("Password").fill("correct horse battery staple");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("alert")).toHaveText("Your name can be up to 100 characters.");
});

test("a question of only invisible characters can't be sent", async ({ signedInPage: page }) => {
  await page.goto("/help");
  await page.getByLabel("Your question").fill("​​⁠﻿");
  await expect(page.getByRole("button", { name: "Send" })).toBeDisabled();
});

test("a double click on the cancel button cancels once", async ({
  signedInPage: page,
  buyerKey,
  bookingApi,
}) => {
  const placed = await bookingApi.post("/orders", {
    headers: { "X-API-Key": buyerKey, "Idempotency-Key": crypto.randomUUID() },
    data: { products: [{ product_id: 92, quantity: 1 }] },
  });
  expect(placed.status()).toBe(201);
  const { id } = (await placed.json()) as { id: number };
  const cancels: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().endsWith(`/orders/${id}/cancel`)) cancels.push(r.url());
  });

  await page.goto(`/orders/${id}`);
  await page.getByRole("button", { name: "Cancel order" }).click();
  await page.getByRole("button", { name: "Yes, cancel and refund" }).dblclick();
  await expect(page.getByTestId("order-cancelled")).toBeVisible();
  expect(cancels).toHaveLength(1);
});
