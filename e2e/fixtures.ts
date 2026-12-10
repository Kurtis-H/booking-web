import { randomBytes } from "node:crypto";
import { test as base, expect, request, type APIRequestContext, type Page } from "@playwright/test";
import { newTraceparent, summarize, type JaegerTrace } from "./traceSummary";

const API_URL = process.env.API_URL ?? "http://localhost:8000";
// Where the API sends its traces. Set in CI; without it, tests still carry a trace id.
const JAEGER_URL = process.env.JAEGER_URL;
let userCounter = 0;

type Fixtures = {
  /** One W3C trace per test: the page's and the setup's API calls all join it. */
  traceparent: { traceId: string; header: string };
  /** Sends the trace header with every API call, and attaches the trace when a test fails. */
  apiTrace: void;
  /** Talks to the booking API directly (setup and "another buyer"). */
  bookingApi: APIRequestContext;
  /** Creates a fresh event with its own seats, so tests never share seats. */
  newEvent: (seats?: number, priceCents?: number) => Promise<{ id: number; seatIds: number[] }>;
  /** A buyer key no other test in this run uses. */
  buyerKey: string;
  /** Opens the app already signed in as buyerKey. */
  signedInPage: Page;
};

export const test = base.extend<Fixtures>({
  // eslint-disable-next-line no-empty-pattern
  traceparent: async ({}, use) => {
    await use(newTraceparent((n) => randomBytes(n).toString("hex")));
  },
  apiTrace: [
    async ({ page, traceparent }, use, testInfo) => {
      testInfo.annotations.push({ type: "trace", description: traceparent.traceId });
      // The app reaches the API through /api; add the header there and nowhere else.
      await page.route("**/api/**", (route) =>
        route.continue({
          headers: { ...route.request().headers(), traceparent: traceparent.header },
        }),
      );
      await use();
      if (testInfo.status === testInfo.expectedStatus || !JAEGER_URL) return;
      const trace = await fetchTrace(traceparent.traceId);
      if (!trace) {
        await testInfo.attach("api-trace.txt", {
          body: `No trace ${traceparent.traceId} in Jaeger.`,
          contentType: "text/plain",
        });
        return;
      }
      await testInfo.attach("api-trace.txt", { body: summarize(trace), contentType: "text/plain" });
      await testInfo.attach("api-trace.json", {
        body: JSON.stringify(trace, null, 1),
        contentType: "application/json",
      });
    },
    { auto: true },
  ],
  bookingApi: async ({ traceparent }, use) => {
    const ctx = await request.newContext({
      baseURL: API_URL,
      extraHTTPHeaders: { traceparent: traceparent.header },
    });
    await use(ctx);
    await ctx.dispose();
  },
  newEvent: async ({ bookingApi }, use, testInfo) => {
    await use(async (seats = 6, priceCents = 3500) => {
      const created = await bookingApi.post("/admin/events", {
        headers: { "X-API-Key": "key-admin" },
        data: {
          name: `E2E ${testInfo.title.slice(0, 40)}`,
          venue: "Playwright Hall",
          starts_at: "2027-06-01T19:00:00Z",
          seats,
          price_cents: priceCents,
        },
      });
      expect(created.status(), await created.text()).toBe(201);
      const { id } = (await created.json()) as { id: number };
      const page = await bookingApi.get(`/events/${id}/seats?limit=100`);
      const seatIds = ((await page.json()) as { items: { id: number }[] }).items.map((s) => s.id);
      return { id, seatIds };
    });
  },
  // eslint-disable-next-line no-empty-pattern
  buyerKey: async ({}, use, testInfo) => {
    // Spread buyers across seeded users so the API's per-key rate limit never
    // links two tests together.
    userCounter += 1;
    await use(`key-user-${((testInfo.workerIndex * 37 + userCounter) % 50) + 1}`);
  },
  signedInPage: async ({ page, buyerKey }, use) => {
    await page.addInitScript((key) => sessionStorage.setItem("booking.apiKey", key), buyerKey);
    await use(page);
  },
});

/** A test's trace from Jaeger, once the API has exported it (it batches, so wait a little). */
export async function fetchTrace(traceId: string, tries = 20): Promise<JaegerTrace | null> {
  for (let i = 0; i < tries; i++) {
    const res = await fetch(`${JAEGER_URL}/api/traces/${traceId}`).catch(() => null);
    if (res?.ok) {
      const body = (await res.json()) as { data?: JaegerTrace[] };
      if (body.data?.[0]?.spans.length) return body.data[0];
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return null;
}

export { expect };
