import { defineConfig, devices } from "@playwright/test";

// End-to-end tests run the built app (vite preview) against the real booking
// API from api-performance-lab. Start the API first (see README), or point
// API_URL at one.
const port = 4173;

export default defineConfig({
  testDir: "e2e",
  // e2e/*.test.ts are Vitest unit tests of the e2e helpers, not Playwright tests.
  testMatch: "**/*.spec.ts",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  // In sharded CI each shard writes a blob, merged into one HTML report afterwards.
  reporter: process.env.PW_BLOB
    ? [["list"], ["blob"]]
    : process.env.CI
      ? [["list"], ["html", { open: "never" }]]
      : "list",
  use: {
    baseURL: process.env.BASE_URL ?? `http://localhost:${port}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: process.env.PW_VIDEO === "off" ? "off" : "retain-on-failure",
  },
  projects: [
    // Firefox, desktop Safari's engine and an iPhone: the same tests as
    // chromium, run by .github/workflows/browsers.yml (PW_BROWSERS=all).
    ...(process.env.PW_BROWSERS === "all"
      ? [
          {
            name: "firefox",
            use: { ...devices["Desktop Firefox"] },
            // axe crashes headless Firefox's page on some of its scans ("Page
            // crashed" in frame.evaluate): three every time, and since Dec 6
            // two more now and then (a rerun passed). axe reads the DOM and
            // computed styles, which don't depend on the engine; chromium and
            // WebKit run all five, and Firefox runs the other scans.
            grepInvert:
              /event page with a hold, and a seat someone else holds|shop, with something added and a promo code applied|every event color passes contrast|event page with add-ons|support console: an order, the cancel form, and a buyer/,
          },
          { name: "webkit", use: { ...devices["Desktop Safari"] } },
          { name: "iphone", use: { ...devices["iPhone 15"] } },
        ].map((p) => ({ ...p, testIgnore: ["flags.spec.ts", "checkout.spec.ts"] }))
      : []),
    {
      name: "chromium",
      testIgnore: ["flags.spec.ts", "checkout.spec.ts"],
      use: { ...devices["Desktop Chrome"], channel: process.env.PW_CHANNEL },
    },
    {
      name: "mobile",
      testIgnore: ["flags.spec.ts", "checkout.spec.ts"],
      use: { ...devices["Pixel 7"], channel: process.env.PW_CHANNEL },
    },
    {
      // Turns the shop off in the shared API, so it runs alone, after the
      // others have finished (they buy add-ons and merch).
      name: "flags",
      testMatch: "flags.spec.ts",
      dependencies: ["chromium", "mobile"],
      fullyParallel: false,
      use: { ...devices["Desktop Chrome"], channel: process.env.PW_CHANNEL },
    },
    {
      // Turns card checkout on in the shared API, which makes a card part of
      // every order: it runs alone, after everything else.
      name: "checkout",
      testMatch: "checkout.spec.ts",
      dependencies: ["flags"],
      fullyParallel: false,
      use: { ...devices["Desktop Chrome"], channel: process.env.PW_CHANNEL },
    },
  ],
  webServer: process.env.BASE_URL
    ? undefined
    : {
        command: "npm run build && npm run preview",
        url: `http://localhost:${port}`,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      },
});
