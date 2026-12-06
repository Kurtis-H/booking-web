import { expect } from "@playwright/test";

export async function repro(page, kit) {
  const order = await kit.request("POST", "/orders", {
    products: [{ product_id: 92, quantity: 1 }],
  });
  await kit.signIn(page);
  await page.goto(`/orders/${order.body.id}`);
  await page.getByRole("button", { name: "Cancel order" }).click();
  await kit.request("POST", `/orders/${order.body.id}/cancel`);
  await page.getByRole("button", { name: "Yes, cancel and refund" }).click();
  await expect(page.getByTestId("order-cancelled")).toBeVisible();
}
