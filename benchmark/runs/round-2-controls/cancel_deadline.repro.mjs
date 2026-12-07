import { expect } from "@playwright/test";
export async function repro(page, kit) {
  const event = Number(String(kit.buyer).split("-").pop()) - 200;
  const order = await kit.request("POST", "/orders", { seat_ids: [event + 200 * 10] });
  await kit.signIn(page);
  await page.goto(`/orders/${order.body.id}`);
  const shown = await page.evaluate(
    (iso) =>
      new Intl.DateTimeFormat("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      }).format(new Date(iso)),
    order.body.cancel_by,
  );
  await expect(page.getByText(`Free cancellation until ${shown}.`)).toBeVisible();
}
