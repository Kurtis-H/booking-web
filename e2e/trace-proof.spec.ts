import { expect, test } from "./fixtures";

// Run only by scripts/prove-trace.mjs: a test that fails on purpose after real API calls,
// so the script can check the failure arrives with the API's trace attached.
test("a failing test attaches what the API did", async ({ signedInPage: page, newEvent }) => {
  test.skip(process.env.PROVE_TRACE !== "1", "only for scripts/prove-trace.mjs");
  const event = await newEvent(4);
  await page.goto(`/events/${event.id}`);
  await expect(page.getByRole("button", { name: /^Seat / }).first()).toBeVisible();
  // The deliberate failure:
  await expect(page.getByRole("heading", { name: "A heading this page never has" })).toBeVisible({
    timeout: 500,
  });
});
