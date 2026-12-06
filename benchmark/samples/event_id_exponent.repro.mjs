import { expect } from "@playwright/test";

export async function repro(page) {
  await page.goto("/events/1e3");
  await expect(page.getByRole("alert")).toHaveText("That isn't a valid event.");
}
