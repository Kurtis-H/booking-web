import { setupWorker } from "msw/browser";
import { handlers } from "../test/fakeApi";
import { seedDemo } from "./seed";

/**
 * Run the booking API inside the browser, so the demo needs no server. A
 * service worker answers the app's /api requests from in-memory data; a
 * reload starts over with fresh sample data.
 */
export async function startDemoApi(): Promise<void> {
  seedDemo();
  const base = import.meta.env.BASE_URL;
  await setupWorker(...handlers).start({
    serviceWorker: { url: `${base}mockServiceWorker.js`, options: { scope: base } },
    onUnhandledFrame: "bypass",
    quiet: true,
  });
}
