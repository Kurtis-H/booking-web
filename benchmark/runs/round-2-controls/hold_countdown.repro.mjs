import { expect } from "@playwright/test";
export async function repro(page, kit) {
  await page.clock.install();
  await kit.signIn(page);
  await page.goto(`/events/${Number(String(kit.buyer).split("-").pop()) - 200}`);
  await page.getByTestId("seat-R3-6").click();
  await page.getByRole("button", { name: "Hold for 10 minutes" }).click();
  const timer = page.getByTestId("hold-time-left");
  await expect(timer).toBeVisible();
  for (let s = 0; s < 70; s++) {
    const text = await timer.textContent();
    expect(text).toMatch(/^\d+:\d\d$/);
    await page.clock.runFor(1000);
  }
}
