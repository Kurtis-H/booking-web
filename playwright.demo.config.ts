import { defineConfig, devices } from "@playwright/test";

// The clickable demo, built as it's published (vite build --mode demo) and
// served from the same sub-path as on GitHub Pages. No API: it runs in the
// browser. Set DEMO_URL to test the published site instead.
const port = 4174;
const local = `http://localhost:${port}/booking-web/`;

export default defineConfig({
  testDir: "demo-tests",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI
    ? [["list"], ["html", { open: "never", outputFolder: "demo-report" }]]
    : "list",
  outputDir: "demo-results",
  use: {
    baseURL: process.env.DEMO_URL ?? local,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: process.env.DEMO_URL
    ? undefined
    : {
        command: `npm run build:demo && vite preview --mode demo --port ${port} --strictPort`,
        url: local,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      },
});
