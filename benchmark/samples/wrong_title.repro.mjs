import { expect } from "@playwright/test";

// Not a bug: the reporter guessed the heading. It fails on the clean build too.
export async function repro(page, kit) {
  await kit.signIn(page);
  await page.goto("/shop");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Merch store");
}
