import { expect, test } from "./fixtures";

/** The help chat against the real API's support assistant. */
test("a buyer asks the assistant about holds and about their own order", async ({
  signedInPage: page,
  bookingApi,
  buyerKey,
  newEvent,
}) => {
  const event = await newEvent(2, 3000);
  const placed = await bookingApi.post("/orders", {
    headers: { "X-API-Key": buyerKey },
    data: { seat_ids: [event.seatIds[0]] },
  });
  expect(placed.status()).toBe(201);
  const { reference } = (await placed.json()) as { reference: string };

  await page.goto("/");
  await page.getByRole("link", { name: "Ask the help assistant" }).click();
  await page.getByRole("button", { name: "How long can I hold seats?" }).click();
  const log = page.getByRole("log", { name: "Conversation" });
  await expect(log).toContainText("hold seats for 10 minutes");
  await expect(log).toContainText("From the help center: Holding seats");

  await page.getByLabel("Your question").fill(`What's the status of ${reference}?`);
  await page.getByRole("button", { name: "Send" }).click();
  await expect(log).toContainText(`Order ${reference}: 1 seat`);
  await expect(log).toContainText("$30.00, paid");
});

test("the assistant won't describe another buyer's order", async ({
  signedInPage: page,
  bookingApi,
  newEvent,
}) => {
  const event = await newEvent(1);
  const placed = await bookingApi.post("/orders", {
    headers: { "X-API-Key": "key-user-59" },
    data: { seat_ids: event.seatIds },
  });
  expect(placed.status()).toBe(201);
  const { reference } = (await placed.json()) as { reference: string };

  await page.goto("/help");
  await page.getByLabel("Your question").fill(`Who bought ${reference}?`);
  await page.getByRole("button", { name: "Send" }).click();
  const log = page.getByRole("log", { name: "Conversation" });
  await expect(log).toContainText("I can only help with your own orders");
  await expect(log).not.toContainText(`Order ${reference}`);
});
