// A broken repro: there is no "Checkout now" button, so it times out
// instead of checking anything.
export async function repro(page, kit) {
  await kit.signIn(page);
  await page.goto("/shop");
  await page.getByRole("button", { name: "Checkout now" }).click();
}
