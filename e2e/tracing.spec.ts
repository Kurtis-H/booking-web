import { expect, fetchTrace, test } from "./fixtures";

// The tracing itself, checked against the real API and Jaeger: a test's calls, from the
// page and from setup, land in one trace that a failing test can attach. Needs JAEGER_URL.
test("a test's API calls, from the page and from setup, land in its own trace", async ({
  signedInPage: page,
  newEvent,
  traceparent,
}) => {
  test.skip(!process.env.JAEGER_URL, "JAEGER_URL isn't set");
  const event = await newEvent(4); // setup, through bookingApi
  await page.goto(`/events/${event.id}`); // the page, through /api
  await expect(page.getByRole("button", { name: /^Seat / }).first()).toBeVisible();

  const trace = await fetchTrace(traceparent.traceId);
  expect(trace, `trace ${traceparent.traceId} not found in Jaeger`).not.toBeNull();
  const names = trace!.spans.map((s) => s.operationName);
  expect(names).toContain("POST /admin/events");
  expect(names).toContain("GET /events/{event_id}/seats");
  expect(names.some((n) => /^SELECT/i.test(n))).toBe(true);
});
