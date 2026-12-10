import { describe, expect, it } from "vitest";
import { newTraceparent, summarize, type JaegerSpan } from "./traceSummary";

const span = (
  name: string,
  start: number,
  duration: number,
  tags: JaegerSpan["tags"] = [],
): JaegerSpan => ({
  spanID: name,
  operationName: name,
  startTime: start,
  duration,
  tags,
});

describe("summarize", () => {
  it("counts requests and queries, names what failed and lists the slowest", () => {
    const text = summarize({
      traceID: "abc",
      spans: [
        span("GET /events/{event_id}", 0, 12_000, [
          { key: "http.response.status_code", value: 200 },
        ]),
        span("SELECT seats", 1_000, 9_000),
        span("POST /orders", 20_000, 340_000, [{ key: "http.response.status_code", value: 500 }]),
        span("INSERT orders", 21_000, 2_000, [{ key: "otel.status_code", value: "ERROR" }]),
      ],
    });
    expect(text).toContain("Trace abc: 2 API requests, 2 SQL queries");
    expect(text).toContain("Requests: GET /events/{event_id}, POST /orders");
    expect(text).toContain(
      "Failed in the API:\n  POST /orders -> 500 (340.0 ms)\n  INSERT orders (2.0 ms)",
    );
    expect(text.split("Slowest:\n")[1]!.split("\n")[0]).toContain("POST /orders");
  });

  it("a 4xx answer isn't an API failure: the test may expect it", () => {
    const text = summarize({
      traceID: "t",
      spans: [span("POST /orders", 0, 1, [{ key: "http.status_code", value: 409 }])],
    });
    expect(text).not.toContain("Failed in the API");
  });

  it("counts a query that starts with WITH as SQL, not as a request", () => {
    // Found in CI's first real trace: "WITH order_items" was listed among the requests.
    const text = summarize({
      traceID: "t",
      spans: [span("GET /orders", 0, 5), span("WITH order_items", 1, 2)],
    });
    expect(text).toContain("1 API requests, 1 SQL queries");
    expect(text).toContain("Requests: GET /orders\n");
  });

  it("says so when the trace is empty", () => {
    expect(summarize({ traceID: "t", spans: [] })).toMatch(/no spans/);
  });
});

describe("newTraceparent", () => {
  it("builds a W3C traceparent around the trace id", () => {
    const hex = (n: number) => "a".repeat(n * 2);
    const { traceId, header } = newTraceparent(hex);
    expect(traceId).toHaveLength(32);
    expect(header).toMatch(/^00-a{32}-a{16}-01$/);
  });
});
