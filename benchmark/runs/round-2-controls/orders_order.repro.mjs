import { expect } from "@playwright/test";
export async function repro(page, kit) {
  const event = Number(String(kit.buyer).split("-").pop()) - 200;
  await kit.request("POST", "/orders", { seat_ids: [event + 200 * 20] });
  const newer = await kit.request("POST", "/orders", { seat_ids: [event + 200 * 21] });
  await kit.signIn(page);
  await page.goto("/orders");
  await expect(page.getByTestId("order-row").first()).toContainText(`Order #${newer.body.id}`);
}
