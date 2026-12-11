// Shared steps for the QA cases. A case's title starts with its id, as the report needs.
import { expect, type Page } from "@playwright/test";
import { checkpoint } from "../evidence";

export async function signIn(page: Page) {
  await page.goto("signin");
  await page.getByRole("button", { name: "use the demo account" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Upcoming events" })).toBeVisible();
}

export async function pickSeat(page: Page) {
  await signIn(page);
  await page.getByRole("link", { name: "Jazz at the Grand" }).click();
  await page
    .getByRole("button", { name: /^Seat B-\d+, \$/ })
    .first()
    .click();
  await expect(page.getByRole("region", { name: "Payment" })).toBeVisible();
  await checkpoint(page, "seat picked");
}

export const field = (page: Page, label: string) => page.getByLabel(label, { exact: true });
export const available = (page: Page) => page.getByRole("button", { name: /^Seat [A-Z]-\d+, \$/ });
export async function openEvent(page: Page) {
  await signIn(page);
  await page.getByRole("link", { name: "Jazz at the Grand" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Jazz at the Grand" })).toBeVisible();
}
/** The names of the first n seats on sale, read before any is picked (picking one changes its name). */
export async function seatNames(page: Page, n: number) {
  await expect(available(page).first()).toBeVisible(); // the seat map loads after the heading
  const names = [];
  for (const seat of (await available(page).all()).slice(0, n))
    names.push((await seat.getAttribute("aria-label")) ?? (await seat.innerText()));
  return names;
}
export async function pickSeats(page: Page, n: number) {
  for (const name of await seatNames(page, n))
    await page.getByRole("button", { name, exact: true }).click();
}
