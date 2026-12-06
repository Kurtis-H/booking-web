import { expect } from "@playwright/test";

// Not reproducible: words were refused before the bug and still are.
export async function repro(page) {
  await page.goto("/events/abc");
  await expect(page.getByRole("alert")).toHaveText("That isn't a valid event.");
}
