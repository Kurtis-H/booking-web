import { expect } from "@playwright/test";

export async function repro(page, kit) {
  await kit.signIn(page);
  await page.goto("/");
  const card = page
    .getByTestId("event-card")
    .filter({ has: page.getByRole("link", { name: "Event 1", exact: true }) });
  // The card's own date line, in the buyer's time: "Sat, Jan 2, 2027, 2:00 PM EST".
  const dateLine = await card.locator(".event-date").innerText();
  const localTime = dateLine.match(/\d{1,2}:\d{2}\s?[AP]M/)[0];
  // The time on the card's colour band must be the same start time, not a different one.
  await expect(card.locator(".event-band-when")).toHaveText(
    new RegExp(`(^|\\D)${localTime.replace(/\s/, "\\s?")}`),
  );
}
