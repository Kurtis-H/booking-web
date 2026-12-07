import { delay, http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { server } from "../test/setup";
import {
  api,
  ApiError,
  MAX_MERCH_PAGES,
  nextMerchCursor,
  REQUEST_TIMEOUT_MS,
  RequestTimeoutError,
  request,
  STILL_PLACING_TRIES,
} from "./client";

describe("request", () => {
  it("sends the API key and JSON body", async () => {
    let seen: { key: string | null; type: string | null; body: unknown } | undefined;
    server.use(
      http.post("*/api/echo", async ({ request: r }) => {
        seen = {
          key: r.headers.get("X-API-Key"),
          type: r.headers.get("Content-Type"),
          body: await r.json(),
        };
        return HttpResponse.json({ ok: true });
      }),
    );
    await request("/echo", { method: "POST", body: { a: 1 }, credential: { apiKey: "k" } });
    expect(seen).toEqual({ key: "k", type: "application/json", body: { a: 1 } });
  });

  it("turns the API's error detail into the message", async () => {
    server.use(http.get("*/api/x", () => HttpResponse.json({ detail: "Nope" }, { status: 409 })));
    await expect(request("/x")).rejects.toMatchObject({ status: 409, message: "Nope" });
  });

  it("summarizes validation errors instead of showing raw detail", async () => {
    server.use(
      http.get("*/api/x", () =>
        HttpResponse.json({ detail: [{ loc: ["body"] }] }, { status: 422 }),
      ),
    );
    await expect(request("/x")).rejects.toThrow("Some of the details sent were not valid.");
  });

  it("reads Retry-After on 429", async () => {
    server.use(
      http.get(
        "*/api/x",
        () =>
          new HttpResponse(JSON.stringify({ detail: "slow down" }), {
            status: 429,
            headers: { "Retry-After": "12", "Content-Type": "application/json" },
          }),
      ),
    );
    const error = await request("/x").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).retryAfterSeconds).toBe(12);
  });

  it("gives up on an API that doesn't answer", async () => {
    server.use(
      http.get("*/api/x", async () => {
        await delay("infinite");
        return HttpResponse.json({});
      }),
    );
    const started = Date.now();
    await expect(request("/x", { timeoutMs: 50 })).rejects.toBeInstanceOf(RequestTimeoutError);
    expect(Date.now() - started).toBeLessThan(2_000);
  });

  it("has a time limit by default", () => {
    expect(REQUEST_TIMEOUT_MS).toBe(10_000);
  });

  it("still lets the caller cancel, which isn't a timeout", async () => {
    server.use(
      http.get("*/api/x", async () => {
        await delay("infinite");
        return HttpResponse.json({});
      }),
    );
    const controller = new AbortController();
    const pending = request("/x", { signal: controller.signal });
    controller.abort();
    const error = await pending.catch((e: unknown) => e);
    expect(error).not.toBeInstanceOf(RequestTimeoutError);
    expect((error as Error).name).toBe("AbortError");
  });

  it("copes with an error body that isn't JSON", async () => {
    server.use(http.get("*/api/x", () => new HttpResponse("oops", { status: 502 })));
    await expect(request("/x")).rejects.toMatchObject({ status: 502 });
  });
});

describe("api", () => {
  it("lists events with paging", async () => {
    const page = await api.listEvents(5, 10);
    expect(page.items.map((e) => e.id)).toEqual([11, 12, 13, 14, 15]);
    expect(page.total).toBe(30);
  });
});

describe("merch paging", () => {
  const item = (id: number) => ({
    id,
    event_id: null,
    name: `Item ${id}`,
    description: "",
    category: "merch",
    price_cents: 100,
    stock_left: null,
    max_per_order: 5,
  });

  it("follows the Link header until the last page", async () => {
    const asked: string[] = [];
    server.use(
      http.get("*/api/products", ({ request: r }) => {
        const after = Number(new URL(r.url).searchParams.get("after"));
        asked.push(new URL(r.url).search);
        const page = [after + 1, after + 2].filter((id) => id <= 5).map(item);
        const headers: Record<string, string> =
          after + 2 < 5 ? { Link: `</products?limit=100&after=${after + 2}>; rel="next"` } : {};
        return HttpResponse.json(page, { headers });
      }),
    );
    expect((await api.merch()).map((p) => p.id)).toEqual([1, 2, 3, 4, 5]);
    expect(asked).toEqual(["?limit=100&after=0", "?limit=100&after=2", "?limit=100&after=4"]);
  });

  it("takes only the cursor from the link, never its host", () => {
    expect(nextMerchCursor('<https://evil.example/products?after=9>; rel="next"', 0)).toBe(9);
    expect(nextMerchCursor('</products?limit=100&after=42>; rel="next"', 0)).toBe(42);
    expect(nextMerchCursor('</products?after=42>; rel="prev"', 0)).toBeNull();
    expect(nextMerchCursor(null, 0)).toBeNull();
  });

  it("stops if the cursor doesn't move forward, so a bad server can't loop it", () => {
    expect(nextMerchCursor('</products?after=7>; rel="next"', 7)).toBeNull();
    expect(nextMerchCursor('</products?after=3>; rel="next"', 7)).toBeNull();
    expect(nextMerchCursor('</products?after=1e400>; rel="next"', 7)).toBeNull();
  });

  it("gives up after too many pages instead of loading forever", async () => {
    let calls = 0;
    server.use(
      http.get("*/api/products", ({ request: r }) => {
        calls++;
        const after = Number(new URL(r.url).searchParams.get("after"));
        return HttpResponse.json([item(after + 1)], {
          headers: { Link: `</products?after=${after + 1}>; rel="next"` },
        });
      }),
    );
    await expect(api.merch()).rejects.toThrow("more merch than this app can show");
    expect(calls).toBe(MAX_MERCH_PAGES);
  });
});

describe("an order with an idempotency key", () => {
  it("waits and asks again while an earlier try is still being placed", async () => {
    let tries = 0;
    server.use(
      http.post("*/api/orders", () => {
        tries += 1;
        if (tries < 3) {
          return new HttpResponse(
            JSON.stringify({ detail: "This order is still being placed. Check your orders." }),
            { status: 409, headers: { "Retry-After": "0.01", "Content-Type": "application/json" } },
          );
        }
        return HttpResponse.json({ id: 7 }, { status: 201 });
      }),
    );
    const order = await api.createOrder([1], { apiKey: "k" }, undefined, "key-1");
    expect(order.id).toBe(7);
    expect(tries).toBe(3);
  });

  it("gives up after a few tries", async () => {
    let tries = 0;
    server.use(
      http.post("*/api/orders", () => {
        tries += 1;
        return new HttpResponse(
          JSON.stringify({ detail: "This order is still being placed. Check your orders." }),
          { status: 409, headers: { "Retry-After": "0.01", "Content-Type": "application/json" } },
        );
      }),
    );
    const error = await api
      .createOrder([1], { apiKey: "k" }, undefined, "key-2")
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(tries).toBe(STILL_PLACING_TRIES);
  });

  it("never asks again without a key: a second try could buy twice", async () => {
    let tries = 0;
    server.use(
      http.post("*/api/orders", () => {
        tries += 1;
        return HttpResponse.json({ detail: "still being placed" }, { status: 409 });
      }),
    );
    await api.createOrder([1], { apiKey: "k" }).catch(() => undefined);
    expect(tries).toBe(1);
  });
});

// Found by mutation testing: these request shapes had no test of their own.
describe("request shapes", () => {
  it("an order leaves out what's empty: no seat_ids for merch, no products for seats", async () => {
    const bodies: unknown[] = [];
    server.use(
      http.post("*/api/orders", async ({ request: r }) => {
        bodies.push(await r.json());
        return HttpResponse.json({ id: 1 }, { status: 201 });
      }),
    );
    await api.createOrder(
      { seatIds: [], products: [{ product_id: 9, quantity: 1 }] },
      { apiKey: "k" },
    );
    await api.createOrder({ seatIds: [3], products: [] }, { apiKey: "k" });
    expect(bodies).toEqual([{ products: [{ product_id: 9, quantity: 1 }] }, { seat_ids: [3] }]);
  });

  it("asks for sold or held seats by status, and available ones without it", async () => {
    const urls: string[] = [];
    server.use(
      http.get("*/api/events/:id/seats", ({ request: r }) => {
        urls.push(new URL(r.url).search);
        return HttpResponse.json({ items: [], limit: 10, offset: 0 });
      }),
    );
    await api.listSeats(1, 10, 0);
    await api.listSeats(1, 10, 0, undefined, "sold");
    expect(urls).toEqual(["?limit=10&offset=0", "?limit=10&offset=0&status=sold"]);
  });

  it("a 404 for your hold means you hold nothing; other errors still throw", async () => {
    server.use(
      http.get("*/api/events/1/hold", () =>
        HttpResponse.json({ detail: "No hold" }, { status: 404 }),
      ),
    );
    expect(await api.getHold(1, { apiKey: "k" })).toBeNull();
    server.use(
      http.get("*/api/events/1/hold", () => HttpResponse.json({ detail: "x" }, { status: 500 })),
    );
    await expect(api.getHold(1, { apiKey: "k" })).rejects.toMatchObject({ status: 500 });
  });

  it("a 404 for your waitlist place means you never joined; other errors still throw", async () => {
    const place = { event_id: 1, status: "waiting", position: 2, offer: null };
    server.use(http.get("*/api/events/1/waitlist", () => HttpResponse.json(place)));
    expect(await api.getWaitlist(1, { apiKey: "k" })).toEqual(place);
    server.use(
      http.get("*/api/events/1/waitlist", () =>
        HttpResponse.json({ detail: "Not on it" }, { status: 404 }),
      ),
    );
    expect(await api.getWaitlist(1, { apiKey: "k" })).toBeNull();
    server.use(
      http.get("*/api/events/1/waitlist", () =>
        HttpResponse.json({ detail: "x" }, { status: 500 }),
      ),
    );
    await expect(api.getWaitlist(1, { apiKey: "k" })).rejects.toMatchObject({ status: 500 });
  });

  it("joins with PUT and leaves with DELETE, on the event's waitlist", async () => {
    const calls: string[] = [];
    server.use(
      http.put("*/api/events/3/waitlist", ({ request }) => {
        calls.push(`PUT ${request.headers.get("X-API-Key")}`);
        return HttpResponse.json({ event_id: 3, status: "waiting", position: 1, offer: null });
      }),
      http.delete("*/api/events/3/waitlist", () => {
        calls.push("DELETE");
        return new HttpResponse(null, { status: 204 });
      }),
    );
    expect(await api.joinWaitlist(3, { apiKey: "k" })).toMatchObject({ position: 1 });
    await api.leaveWaitlist(3, { apiKey: "k" });
    expect(calls).toEqual(["PUT k", "DELETE"]);
  });

  it("asks for a buyer's orders a page at a time", async () => {
    const asked: string[] = [];
    server.use(
      http.get("*/api/orders", ({ request }) => {
        asked.push(new URL(request.url).search);
        return HttpResponse.json({ items: [], limit: 50, offset: 0 });
      }),
    );
    await api.listOrders({ apiKey: "k" });
    await api.listOrders({ apiKey: "k" }, undefined, 50);
    expect(asked).toEqual(["?limit=50&offset=0", "?limit=50&offset=50"]);
  });

  it("reads a next link with or without quotes around rel", () => {
    expect(nextMerchCursor('</products?after=7>; rel="next"', 0)).toBe(7);
    expect(nextMerchCursor("</products?after=7>; rel=next", 0)).toBe(7);
    expect(nextMerchCursor('</products?after=7>;rel="next"', 0)).toBe(7);
    expect(nextMerchCursor('</products?after=7>; rel="prev"', 0)).toBeNull();
    expect(nextMerchCursor('</products>; rel="next"', 0)).toBeNull();
  });
});
