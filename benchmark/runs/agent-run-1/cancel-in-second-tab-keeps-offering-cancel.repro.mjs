import { expect } from "@playwright/test";
async function body(r) {
  if (r && typeof r.json === "function") {
    try {
      return await r.json();
    } catch {}
  }
  if (r && r.body && typeof r.body === "object" && "id" in r.body) return r.body;
  if (r && r.data && typeof r.data === "object") return r.data;
  return r;
}
export async function repro(page, kit) {
  await kit.signIn(page);
  const order = await body(
    await kit.request("POST", "/orders", { products: [{ product_id: 93, quantity: 1 }] }),
  );
  await page.goto(`/orders/${order.id}`);
  await expect(page.getByRole("button", { name: "Cancel order" })).toBeVisible();
  await kit.request("POST", `/orders/${order.id}/cancel`);
  await page.getByRole("button", { name: "Cancel order" }).click();
  await page.getByRole("button", { name: "Yes, cancel and refund" }).click();
  await expect(page.getByText(/already cancelled/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Yes, cancel and refund" })).toHaveCount(0);
  await expect(page.getByText(/Cancelled on/)).toBeVisible();
}
