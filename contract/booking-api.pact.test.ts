/**
 * Consumer contract: what booking-web needs from the booking API.
 *
 * Each test records one interaction the app really makes, through the app's own
 * API client, against Pact's mock server. The recorded contract is written to
 * pacts/booking-web-booking-api.json and committed. api-performance-lab's CI
 * replays it against the real API, so a change there that would break this app
 * fails the API's build, before anything is deployed.
 *
 * Only fields the app reads are in the contract. The API can add fields or
 * change ones the app ignores without breaking it.
 */
import path from "node:path";
import { MatchersV3, PactV3, SpecificationVersion } from "@pact-foundation/pact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, ApiError } from "../src/api/client";
import { EVENTS_PER_PAGE } from "../src/pages/EventsPage";
import { SEATS_PER_PAGE } from "../src/pages/EventPage";

const { atLeastLike, boolean, eachLike, integer, string, datetime, fromProviderState, regex } =
  MatchersV3;

const BUYER_KEY = "key-user-98";
const BUYER = { apiKey: BUYER_KEY };
const SUPPORT_KEY = "key-support";
const SUPPORT = { apiKey: SUPPORT_KEY };
const REFERENCE = "^BK-[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$";
const OTHER_BUYER = "key-user-99";
// api-performance-lab's provider states make a fresh account with this password.
const PASSWORD = "correct horse battery staple";
const bearer = (example: string) => fromProviderState("Bearer ${token}", `Bearer ${example}`);

const provider = new PactV3({
  consumer: "booking-web",
  provider: "booking-api",
  dir: path.resolve(__dirname, "../pacts"),
  spec: SpecificationVersion.SPECIFICATION_VERSION_V4,
  logLevel: "warn",
});

// The shapes the app reads.
const event = {
  id: integer(1),
  name: string("Summer concert"),
  venue: string("Main hall"),
  starts_at: datetime("yyyy-MM-dd'T'HH:mm:ssXXX", "2027-06-01T19:00:00+00:00"),
  available_seats: integer(4),
};
const order = {
  id: integer(1),
  reference: regex(REFERENCE, "BK-7Q4M-2X9C"),
  total_cents: integer(3500),
  created_at: datetime("yyyy-MM-dd'T'HH:mm:ss.SSSSSSXXX", "2026-11-27T16:00:00.000000+00:00"),
  // Zero or more: a merch-only order has no seats. The example still shows one.
  items: atLeastLike(
    { seat_id: integer(1), label: string("R1-1"), price_cents: integer(3500) },
    0,
    1,
  ),
};
const hold = {
  event_id: integer(1),
  seat_ids: eachLike(integer(1)),
  expires_at: datetime("yyyy-MM-dd'T'HH:mm:ss.SSSSSSXXX", "2026-11-28T16:10:00.000000+00:00"),
};
const product = {
  id: integer(7),
  event_id: integer(1),
  name: string("Parking"),
  description: string("One car, in the venue lot"),
  category: string("parking"),
  price_cents: integer(1500),
  // stock_left is left out: it's a number, or null for no limit, and Pact's
  // matchers can't say "integer or null". The app handles both.
  max_per_order: integer(2),
};
const errorBody = { detail: string("Something went wrong") };

/** Point the app's client at the mock server for one interaction. */
async function asApp<T>(call: () => Promise<T>, mockUrl: string): Promise<T> {
  vi.stubEnv("VITE_API_BASE", mockUrl);
  return call();
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("booking-web needs from the booking API", () => {
  it("a page of upcoming events", () => {
    provider
      .given("events exist")
      .uponReceiving("a request for the first page of events")
      .withRequest({
        method: "GET",
        path: "/events",
        query: { limit: String(EVENTS_PER_PAGE), offset: "0" },
        headers: { Accept: "application/json" },
      })
      .willRespondWith({
        status: 200,
        headers: { "Content-Type": regex("application/json.*", "application/json") },
        body: { items: eachLike(event), total: integer(30), offset: integer(0) },
      });
    return provider.executeTest(async (mock) => {
      const page = await asApp(() => api.listEvents(EVENTS_PER_PAGE, 0), mock.url);
      expect(page.items[0]?.name).toBe("Summer concert");
      expect(page.total).toBe(30);
    });
  });

  it("one event", () => {
    provider
      .given("an event with available seats exists")
      .uponReceiving("a request for an event")
      .withRequest({
        method: "GET",
        path: fromProviderState("/events/${eventId}", "/events/1"),
        headers: { Accept: "application/json" },
      })
      .willRespondWith({ status: 200, body: event });
    return provider.executeTest(async (mock) => {
      const found = await asApp(() => api.getEvent(1), mock.url);
      expect(found.available_seats).toBe(4);
    });
  });

  it("the seat map for an event", () => {
    provider
      .given("an event with available seats exists")
      .uponReceiving("a request for an event's seats")
      .withRequest({
        method: "GET",
        path: fromProviderState("/events/${eventId}/seats", "/events/1/seats"),
        query: { limit: String(SEATS_PER_PAGE), offset: "0" },
        headers: { Accept: "application/json" },
      })
      .willRespondWith({
        status: 200,
        body: {
          items: eachLike({
            id: integer(1),
            label: string("R1-1"),
            price_cents: integer(3500),
            status: regex("available|sold", "available"),
            // The map lays seats out by section and row, and shows the number.
            section: string("Orchestra"),
            row: string("R1"),
            number: integer(1),
          }),
          offset: integer(0),
        },
      });
    return provider.executeTest(async (mock) => {
      const page = await asApp(() => api.listSeats(1, SEATS_PER_PAGE, 0), mock.url);
      expect(page.items[0]?.status).toBe("available");
    });
  });

  it("the sold seats of an event, so the map can show them as taken", () => {
    provider
      .given("a seat has already been sold")
      .uponReceiving("a request for an event's sold seats")
      .withRequest({
        method: "GET",
        path: fromProviderState("/events/${eventId}/seats", "/events/1/seats"),
        query: { limit: String(SEATS_PER_PAGE), offset: "0", status: "sold" },
        headers: { Accept: "application/json" },
      })
      .willRespondWith({
        status: 200,
        body: {
          items: eachLike({
            id: integer(1),
            label: string("R1-1"),
            price_cents: integer(3500),
            status: regex("sold", "sold"),
            // The map lays seats out by section and row, and shows the number.
            section: string("Orchestra"),
            row: string("R1"),
            number: integer(1),
          }),
          offset: integer(0),
        },
      });
    return provider.executeTest(async (mock) => {
      const page = await asApp(
        () => api.listSeats(1, SEATS_PER_PAGE, 0, undefined, "sold"),
        mock.url,
      );
      expect(page.items[0]?.status).toBe("sold");
    });
  });

  it("buying a seat", () => {
    provider
      .given("an event with available seats exists")
      .uponReceiving("an order for an available seat")
      .withRequest({
        method: "POST",
        path: "/orders",
        headers: { "X-API-Key": BUYER_KEY, "Content-Type": "application/json" },
        body: { seat_ids: [fromProviderState("${seatId}", 1)] },
      })
      .willRespondWith({ status: 201, body: order });
    return provider.executeTest(async (mock) => {
      const placed = await asApp(() => api.createOrder([1], BUYER), mock.url);
      expect(placed.items[0]?.label).toBe("R1-1");
    });
  });

  it("a 409 with a reason when someone else bought the seat first", () => {
    provider
      .given("a seat has already been sold")
      .uponReceiving("an order for a seat that is already sold")
      .withRequest({
        method: "POST",
        path: "/orders",
        headers: { "X-API-Key": BUYER_KEY, "Content-Type": "application/json" },
        body: { seat_ids: [fromProviderState("${seatId}", 1)] },
      })
      .willRespondWith({ status: 409, body: errorBody });
    return provider.executeTest(async (mock) => {
      const failure = await asApp(() => api.createOrder([1], BUYER), mock.url).catch((e) => e);
      expect(failure).toBeInstanceOf(ApiError);
      expect(failure.status).toBe(409);
      expect(failure.message).toBe("Something went wrong");
    });
  });

  it("holding a seat for a while", () => {
    provider
      .given("an event with available seats exists")
      .uponReceiving("a hold on an available seat")
      .withRequest({
        method: "PUT",
        path: fromProviderState("/events/${eventId}/hold", "/events/1/hold"),
        headers: { "X-API-Key": BUYER_KEY, "Content-Type": "application/json" },
        body: { seat_ids: [fromProviderState("${seatId}", 1)] },
      })
      .willRespondWith({ status: 200, body: hold });
    return provider.executeTest(async (mock) => {
      const placed = await asApp(() => api.holdSeats(1, [1], BUYER), mock.url);
      expect(placed.seat_ids).toEqual([1]);
    });
  });

  it("the buyer's hold, so the page can pick it up again", () => {
    provider
      .given("the buyer holds a seat")
      .uponReceiving("a request for the buyer's hold")
      .withRequest({
        method: "GET",
        path: fromProviderState("/events/${eventId}/hold", "/events/1/hold"),
        headers: { "X-API-Key": BUYER_KEY, Accept: "application/json" },
      })
      .willRespondWith({ status: 200, body: hold });
    return provider.executeTest(async (mock) => {
      const found = await asApp(() => api.getHold(1, BUYER), mock.url);
      expect(found?.seat_ids).toEqual([1]);
    });
  });

  it("a 404 when the buyer holds nothing, which the app reads as no hold", () => {
    provider
      .given("an event with available seats exists")
      .uponReceiving("a request for a hold the buyer doesn't have")
      .withRequest({
        method: "GET",
        path: fromProviderState("/events/${eventId}/hold", "/events/1/hold"),
        headers: { "X-API-Key": BUYER_KEY, Accept: "application/json" },
      })
      .willRespondWith({ status: 404, body: errorBody });
    return provider.executeTest(async (mock) => {
      expect(await asApp(() => api.getHold(1, BUYER), mock.url)).toBeNull();
    });
  });

  it("the seats someone holds, so the map can show them", () => {
    provider
      .given("the buyer holds a seat")
      .uponReceiving("a request for an event's held seats")
      .withRequest({
        method: "GET",
        path: fromProviderState("/events/${eventId}/seats", "/events/1/seats"),
        query: { limit: String(SEATS_PER_PAGE), offset: "0", status: "held" },
        headers: { Accept: "application/json" },
      })
      .willRespondWith({
        status: 200,
        body: {
          items: eachLike({
            id: integer(1),
            label: string("R1-1"),
            price_cents: integer(3500),
            status: regex("held", "held"),
            section: string("Orchestra"),
            row: string("R1"),
            number: integer(1),
          }),
          offset: integer(0),
        },
      });
    return provider.executeTest(async (mock) => {
      const page = await asApp(
        () => api.listSeats(1, SEATS_PER_PAGE, 0, undefined, "held"),
        mock.url,
      );
      expect(page.items[0]?.status).toBe("held");
    });
  });

  it("a 409 with a reason when another buyer holds the seat", () => {
    provider
      .given("the buyer holds a seat")
      .uponReceiving("an order for a seat another buyer holds")
      .withRequest({
        method: "POST",
        path: "/orders",
        headers: { "X-API-Key": BUYER_KEY, "Content-Type": "application/json" },
        body: { seat_ids: [fromProviderState("${rivalSeatId}", 2)] },
      })
      .willRespondWith({ status: 409, body: errorBody });
    return provider.executeTest(async (mock) => {
      const failure = await asApp(() => api.createOrder([2], BUYER), mock.url).catch((e) => e);
      expect(failure.status).toBe(409);
    });
  });

  it("releasing a hold", () => {
    provider
      .given("the buyer holds a seat")
      .uponReceiving("a request to release the buyer's hold")
      .withRequest({
        method: "DELETE",
        path: fromProviderState("/events/${eventId}/hold", "/events/1/hold"),
        headers: { "X-API-Key": BUYER_KEY, Accept: "application/json" },
      })
      .willRespondWith({ status: 204 });
    return provider.executeTest(async (mock) => {
      await asApp(() => api.releaseHold(1, BUYER), mock.url);
    });
  });

  it("an event's add-ons", () => {
    provider
      .given("the shop has products")
      .uponReceiving("a request for an event's add-ons")
      .withRequest({
        method: "GET",
        path: fromProviderState("/events/${eventId}/products", "/events/1/products"),
        headers: { Accept: "application/json" },
      })
      .willRespondWith({ status: 200, body: eachLike(product) });
    return provider.executeTest(async (mock) => {
      const products = await asApp(() => api.eventProducts(1), mock.url);
      expect(products[0]?.name).toBe("Parking");
    });
  });

  it("the merch", () => {
    provider
      .given("the shop has products")
      .uponReceiving("a request for the first page of merch")
      .withRequest({
        method: "GET",
        path: "/products",
        query: { limit: "100", after: "0" },
        headers: { Accept: "application/json" },
      })
      .willRespondWith({
        status: 200,
        body: eachLike({
          ...product,
          event_id: null,
          name: string("Poster"),
          category: string("merch"),
        }),
      });
    return provider.executeTest(async (mock) => {
      const products = await asApp(() => api.merch(), mock.url);
      expect(products[0]?.event_id).toBeNull();
    });
  });

  it("a quote with a promo code, before buying", () => {
    provider
      .given("the shop has products")
      .uponReceiving("a quote for merch with a promo code")
      .withRequest({
        method: "POST",
        path: "/quote",
        headers: { "X-API-Key": BUYER_KEY, "Content-Type": "application/json" },
        body: {
          products: [{ product_id: fromProviderState("${merchId}", 8), quantity: 2 }],
          promo_code: "WELCOME10",
        },
      })
      .willRespondWith({
        status: 200,
        body: {
          seats_cents: integer(0),
          products_cents: integer(2400),
          subtotal_cents: integer(2400),
          discount_cents: integer(240),
          total_cents: integer(2160),
          promo_code: string("WELCOME10"),
        },
      });
    return provider.executeTest(async (mock) => {
      const quoted = await asApp(
        () =>
          api.quote(
            { seatIds: [], products: [{ product_id: 8, quantity: 2 }], promoCode: "WELCOME10" },
            BUYER,
          ),
        mock.url,
      );
      expect(quoted.discount_cents).toBe(240);
    });
  });

  it("a 409 with a reason for a promo code that can't be used", () => {
    provider
      .given("the shop has products")
      .uponReceiving("a quote with an expired promo code")
      .withRequest({
        method: "POST",
        path: "/quote",
        headers: { "X-API-Key": BUYER_KEY, "Content-Type": "application/json" },
        body: {
          products: [{ product_id: fromProviderState("${merchId}", 8), quantity: 1 }],
          promo_code: "EXPIRED",
        },
      })
      .willRespondWith({ status: 409, body: errorBody });
    return provider.executeTest(async (mock) => {
      const failure = await asApp(
        () =>
          api.quote(
            { seatIds: [], products: [{ product_id: 8, quantity: 1 }], promoCode: "EXPIRED" },
            BUYER,
          ),
        mock.url,
      ).catch((e) => e);
      expect(failure.status).toBe(409);
    });
  });

  it("buying seats with an add-on and a promo code", () => {
    provider
      .given("the shop has products")
      .uponReceiving("an order for a seat, an add-on and a promo code")
      .withRequest({
        method: "POST",
        path: "/orders",
        headers: { "X-API-Key": BUYER_KEY, "Content-Type": "application/json" },
        body: {
          seat_ids: [fromProviderState("${seatId}", 1)],
          products: [{ product_id: fromProviderState("${productId}", 7), quantity: 1 }],
          promo_code: "WELCOME10",
        },
      })
      .willRespondWith({
        status: 201,
        body: {
          ...order,
          products: eachLike({
            product_id: integer(7),
            name: string("Parking"),
            quantity: integer(1),
            price_cents: integer(1500),
          }),
          discount_cents: integer(500),
          promo_code: string("WELCOME10"),
        },
      });
    return provider.executeTest(async (mock) => {
      const placed = await asApp(
        () =>
          api.createOrder(
            { seatIds: [1], products: [{ product_id: 7, quantity: 1 }], promoCode: "WELCOME10" },
            BUYER,
          ),
        mock.url,
      );
      expect(placed.products?.[0]?.name).toBe("Parking");
      expect(placed.discount_cents).toBe(500);
    });
  });

  // Card checkout: the provider turns it on for these ("card checkout is on").
  const VISA = { number: "4242424242424242", exp_month: 12, exp_year: 2034, cvc: "123" };
  const paidByCard = { brand: string("visa"), last4: string("4242") };

  it("paying for a seat by card", () => {
    provider
      .given("an event with available seats exists")
      .given("card checkout is on")
      .uponReceiving("an order for a seat paid by card")
      .withRequest({
        method: "POST",
        path: "/orders",
        headers: { "X-API-Key": BUYER_KEY, "Content-Type": "application/json" },
        body: { seat_ids: [fromProviderState("${seatId}", 1)], payment: VISA },
      })
      .willRespondWith({ status: 201, body: { ...order, payment: paidByCard } });
    return provider.executeTest(async (mock) => {
      const placed = await asApp(
        () => api.createOrder({ seatIds: [1] }, BUYER, { card: VISA }),
        mock.url,
      );
      expect(placed.payment).toEqual({ brand: "visa", last4: "4242" });
    });
  });

  it("paying for merch by card, shipped to an address", () => {
    const shipTo = {
      name: "Ada Lovelace",
      line1: "1 Main St",
      line2: "Apt 2",
      city: "Eagle Mountain",
      state: "UT",
      postal_code: "84005",
      country: "US" as const,
    };
    provider
      .given("the shop has products")
      .given("card checkout is on")
      .uponReceiving("a merch order paid by card and shipped")
      .withRequest({
        method: "POST",
        path: "/orders",
        headers: { "X-API-Key": BUYER_KEY, "Content-Type": "application/json" },
        body: {
          products: [{ product_id: fromProviderState("${merchId}", 9), quantity: 1 }],
          payment: VISA,
          shipping_address: shipTo,
        },
      })
      .willRespondWith({
        status: 201,
        body: {
          id: integer(1),
          reference: regex(REFERENCE, "BK-7Q4M-2X9C"),
          total_cents: integer(1200),
          payment: paidByCard,
          shipping_address: {
            name: string("Ada Lovelace"),
            line1: string("1 Main St"),
            line2: string("Apt 2"),
            city: string("Eagle Mountain"),
            state: string("UT"),
            postal_code: string("84005"),
          },
        },
      });
    return provider.executeTest(async (mock) => {
      const placed = await asApp(
        () =>
          api.createOrder({ seatIds: [], products: [{ product_id: 9, quantity: 1 }] }, BUYER, {
            card: VISA,
            shipTo,
          }),
        mock.url,
      );
      expect(placed.shipping_address?.state).toBe("UT");
    });
  });

  it("a 402 with a reason for a declined card", () => {
    const declined = { ...VISA, number: "4000000000000002" };
    provider
      .given("an event with available seats exists")
      .given("card checkout is on")
      .uponReceiving("an order with a declined card")
      .withRequest({
        method: "POST",
        path: "/orders",
        headers: { "X-API-Key": BUYER_KEY, "Content-Type": "application/json" },
        body: { seat_ids: [fromProviderState("${seatId}", 1)], payment: declined },
      })
      .willRespondWith({ status: 402, body: errorBody });
    return provider.executeTest(async (mock) => {
      const refused = await asApp(
        () => api.createOrder({ seatIds: [1] }, BUYER, { card: declined }).catch((e: unknown) => e),
        mock.url,
      );
      expect(refused).toBeInstanceOf(ApiError);
      expect((refused as ApiError).status).toBe(402);
    });
  });

  it("the buyer's orders", () => {
    provider
      .given("the buyer has an order")
      .uponReceiving("a request for the buyer's orders")
      .withRequest({
        method: "GET",
        path: "/orders",
        query: { limit: "50", offset: "0" },
        headers: { "X-API-Key": BUYER_KEY, Accept: "application/json" },
      })
      .willRespondWith({ status: 200, body: { items: eachLike(order) } });
    return provider.executeTest(async (mock) => {
      const page = await asApp(() => api.listOrders(BUYER), mock.url);
      expect(page.items[0]?.total_cents).toBe(3500);
    });
  });

  it("a 401 for a key that isn't valid (the sign-in check)", () => {
    provider
      .uponReceiving("a request for orders with an unknown key")
      .withRequest({
        method: "GET",
        path: "/orders",
        query: { limit: "50", offset: "0" },
        headers: { "X-API-Key": "key-does-not-exist", Accept: "application/json" },
      })
      .willRespondWith({ status: 401, body: errorBody });
    return provider.executeTest(async (mock) => {
      const failure = await asApp(
        () => api.listOrders({ apiKey: "key-does-not-exist" }),
        mock.url,
      ).catch((e) => e);
      expect(failure.status).toBe(401);
    });
  });

  it("one of the buyer's orders", () => {
    provider
      .given("the buyer has an order")
      .uponReceiving("a request for one of the buyer's orders")
      .withRequest({
        method: "GET",
        path: fromProviderState("/orders/${orderId}", "/orders/1"),
        headers: { "X-API-Key": BUYER_KEY, Accept: "application/json" },
      })
      .willRespondWith({ status: 200, body: order });
    return provider.executeTest(async (mock) => {
      const found = await asApp(() => api.getOrder(1, BUYER), mock.url);
      expect(found.id).toBe(1);
    });
  });

  it("cancelling one of the buyer's orders", () => {
    provider
      .given("the buyer has an order")
      .uponReceiving("a request from the buyer to cancel their order")
      .withRequest({
        method: "POST",
        path: fromProviderState("/orders/${orderId}/cancel", "/orders/1/cancel"),
        headers: { "X-API-Key": BUYER_KEY, Accept: "application/json" },
      })
      .willRespondWith({
        status: 200,
        body: {
          ...order,
          status: "cancelled",
          cancelled_at: datetime(
            "yyyy-MM-dd'T'HH:mm:ss.SSSSSSXXX",
            "2026-11-28T16:00:00.000000+00:00",
          ),
          refund_cents: integer(3500),
        },
      });
    return provider.executeTest(async (mock) => {
      const cancelled = await asApp(() => api.cancelOrder(1, BUYER), mock.url);
      expect(cancelled.status).toBe("cancelled");
      expect(cancelled.refund_cents).toBe(3500);
    });
  });

  it("support cancels a buyer's order with a reason", () => {
    provider
      .given("a buyer has an order and a hold")
      .uponReceiving("a support cancellation with a reason")
      .withRequest({
        method: "POST",
        path: fromProviderState(
          "/support/orders/${reference}/cancel",
          "/support/orders/BK-7Q4M-2X9C/cancel",
        ),
        headers: {
          "X-API-Key": SUPPORT_KEY,
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: { reason: "Buyer asked by phone" },
      })
      .willRespondWith({
        status: 200,
        body: {
          ...order,
          status: "cancelled",
          refund_cents: integer(4700),
          buyer: { id: integer(99), name: string("User 98") },
        },
      });
    return provider.executeTest(async (mock) => {
      const cancelled = await asApp(
        () => api.supportCancel("BK-7Q4M-2X9C", "Buyer asked by phone", SUPPORT),
        mock.url,
      );
      expect(cancelled.status).toBe("cancelled");
    });
  });

  it("support finds an order by its reference", () => {
    provider
      .given("a buyer has an order and a hold")
      .uponReceiving("a support lookup of an order by reference")
      .withRequest({
        method: "GET",
        path: fromProviderState("/support/orders/${reference}", "/support/orders/BK-7Q4M-2X9C"),
        headers: { "X-API-Key": SUPPORT_KEY, Accept: "application/json" },
      })
      .willRespondWith({
        status: 200,
        body: {
          ...order,
          products: eachLike({
            product_id: integer(7),
            name: string("Poster"),
            quantity: integer(1),
            price_cents: integer(1200),
          }),
          discount_cents: integer(0),
          buyer: { id: integer(99), name: string("User 98") },
        },
      });
    return provider.executeTest(async (mock) => {
      const found = await asApp(() => api.supportOrder("BK-7Q4M-2X9C", SUPPORT), mock.url);
      expect(found.buyer.name).toBe("User 98");
      expect(found.products?.[0]?.name).toBe("Poster");
    });
  });

  it("support sees a buyer's orders and holds", () => {
    provider
      .given("a buyer has an order and a hold")
      .uponReceiving("a support lookup of a buyer")
      .withRequest({
        method: "GET",
        path: fromProviderState("/support/buyers/${buyerId}", "/support/buyers/99"),
        headers: { "X-API-Key": SUPPORT_KEY, Accept: "application/json" },
      })
      .willRespondWith({
        status: 200,
        body: {
          id: integer(99),
          name: string("User 98"),
          order_count: integer(1),
          orders: eachLike({
            id: integer(1),
            reference: regex(REFERENCE, "BK-7Q4M-2X9C"),
            total_cents: integer(4700),
            created_at: datetime(
              "yyyy-MM-dd'T'HH:mm:ss.SSSSSSXXX",
              "2026-11-27T16:00:00.000000+00:00",
            ),
            seat_count: integer(1),
            product_count: integer(1),
            // promo_code is left out: a string, or null for no code.
          }),
          holds: eachLike({
            event_id: integer(1),
            event_name: string("Contract test"),
            seat_id: integer(2),
            label: string("R1-2"),
            expires_at: datetime(
              "yyyy-MM-dd'T'HH:mm:ss.SSSSSSXXX",
              "2026-11-28T16:10:00.000000+00:00",
            ),
          }),
        },
      });
    return provider.executeTest(async (mock) => {
      const buyer = await asApp(() => api.supportBuyer(99, SUPPORT), mock.url);
      expect(buyer.orders[0]?.seat_count).toBe(1);
      expect(buyer.holds[0]?.label).toBe("R1-2");
    });
  });

  it("a 403 when a buyer tries the support console", () => {
    provider
      .given("a buyer has an order and a hold")
      .uponReceiving("a support lookup made with a buyer's key")
      .withRequest({
        method: "GET",
        path: fromProviderState("/support/orders/${reference}", "/support/orders/BK-7Q4M-2X9C"),
        headers: { "X-API-Key": BUYER_KEY, Accept: "application/json" },
      })
      .willRespondWith({ status: 403, body: errorBody });
    return provider.executeTest(async (mock) => {
      const failure = await asApp(() => api.supportOrder("BK-7Q4M-2X9C", BUYER), mock.url).catch(
        (e) => e,
      );
      expect(failure).toBeInstanceOf(ApiError);
      expect(failure.status).toBe(403);
    });
  });

  // Flags are matched by type: on or off, the app reads a boolean for each.
  const flags = { shop: boolean(true), promo_codes: boolean(true), card_checkout: boolean(false) };

  it("which features are on for a visitor", () => {
    provider
      .uponReceiving("a request for the flags without a key")
      .withRequest({ method: "GET", path: "/flags", headers: { Accept: "application/json" } })
      .willRespondWith({ status: 200, body: flags });
    return provider.executeTest(async (mock) => {
      const answer = await asApp(() => api.flags(null), mock.url);
      expect(answer).toEqual({ shop: true, promo_codes: true, card_checkout: false });
    });
  });

  it("which features are on for a buyer (a rollout answers per buyer)", () => {
    provider
      .uponReceiving("a request for the flags with the buyer's key")
      .withRequest({
        method: "GET",
        path: "/flags",
        headers: { "X-API-Key": BUYER_KEY, Accept: "application/json" },
      })
      .willRespondWith({ status: 200, body: flags });
    return provider.executeTest(async (mock) => {
      const answer = await asApp(() => api.flags(BUYER), mock.url);
      expect(answer.shop).toBe(true);
    });
  });

  it("a 404, not someone else's order", () => {
    provider
      .given("the buyer has an order")
      .uponReceiving("a request from another buyer for that order")
      .withRequest({
        method: "GET",
        path: fromProviderState("/orders/${orderId}", "/orders/1"),
        headers: { "X-API-Key": OTHER_BUYER, Accept: "application/json" },
      })
      .willRespondWith({ status: 404, body: errorBody });
    return provider.executeTest(async (mock) => {
      const failure = await asApp(() => api.getOrder(1, { apiKey: OTHER_BUYER }), mock.url).catch(
        (e) => e,
      );
      expect(failure.status).toBe(404);
    });
  });

  it("signing in with an email and password", () => {
    provider
      .given("a buyer has an account")
      .uponReceiving("a sign-in with the right password")
      .withRequest({
        method: "POST",
        path: "/auth/login",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: { email: fromProviderState("${email}", "buyer@example.test"), password: PASSWORD },
      })
      .willRespondWith({
        status: 200,
        body: {
          token: string("a-session-token"),
          expires_at: datetime(
            "yyyy-MM-dd'T'HH:mm:ss.SSSSSSXXX",
            "2026-11-30T04:00:00.000000+00:00",
          ),
        },
      });
    return provider.executeTest(async (mock) => {
      const session = await asApp(() => api.login("buyer@example.test", PASSWORD), mock.url);
      expect(session.token).toBe("a-session-token");
    });
  });

  it("a 401 for a wrong password, with a message for people", () => {
    provider
      .given("a buyer has an account")
      .uponReceiving("a sign-in with the wrong password")
      .withRequest({
        method: "POST",
        path: "/auth/login",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: {
          email: fromProviderState("${email}", "buyer@example.test"),
          password: "not the right password",
        },
      })
      .willRespondWith({ status: 401, body: errorBody });
    return provider.executeTest(async (mock) => {
      const failure = await asApp(
        () => api.login("buyer@example.test", "not the right password"),
        mock.url,
      ).catch((e) => e);
      expect(failure).toBeInstanceOf(ApiError);
      expect(failure.status).toBe(401);
    });
  });

  // Sign-up answers the same whether or not the email has an account (pentest
  // BP-13), so both interactions expect this exact body.
  const CHECK_EMAIL = "Check your email to finish signing up. The link works for 24 hours.";

  it("starting a sign-up says to check your email", () => {
    provider
      .given("no account uses an email")
      .uponReceiving("a sign-up with a new email")
      .withRequest({
        method: "POST",
        path: "/auth/signup",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: {
          name: "Ada",
          email: fromProviderState("${email}", "new@example.test"),
          password: PASSWORD,
        },
      })
      .willRespondWith({ status: 202, body: { detail: CHECK_EMAIL } });
    return provider.executeTest(async (mock) => {
      const started = await asApp(() => api.signUp("Ada", "new@example.test", PASSWORD), mock.url);
      expect(started.detail).toBe(CHECK_EMAIL);
    });
  });

  it("a taken email gets the same answer", () => {
    provider
      .given("a buyer has an account")
      .uponReceiving("a sign-up with an email that has an account")
      .withRequest({
        method: "POST",
        path: "/auth/signup",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: {
          name: "Ada",
          email: fromProviderState("${email}", "buyer@example.test"),
          password: PASSWORD,
        },
      })
      .willRespondWith({ status: 202, body: { detail: CHECK_EMAIL } });
    return provider.executeTest(async (mock) => {
      const started = await asApp(
        () => api.signUp("Ada", "buyer@example.test", PASSWORD),
        mock.url,
      );
      expect(started.detail).toBe(CHECK_EMAIL);
    });
  });

  it("the emailed link makes the account and signs you in", () => {
    provider
      .given("a sign-up is waiting on its email")
      .uponReceiving("confirming a sign-up with its token")
      .withRequest({
        method: "POST",
        path: "/auth/signup/confirm",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: { token: fromProviderState("${token}", "a-signup-token-from-the-email") },
      })
      .willRespondWith({
        status: 201,
        body: {
          token: string("a-session-token"),
          expires_at: datetime(
            "yyyy-MM-dd'T'HH:mm:ss.SSSSSSXXX",
            "2026-11-30T04:00:00.000000+00:00",
          ),
        },
      });
    return provider.executeTest(async (mock) => {
      const session = await asApp(
        () => api.confirmSignUp("a-signup-token-from-the-email"),
        mock.url,
      );
      expect(session.token).toBe("a-session-token");
    });
  });

  it("a wrong or used link gets a 400", () => {
    provider
      .uponReceiving("confirming a sign-up with a token that was never issued")
      .withRequest({
        method: "POST",
        path: "/auth/signup/confirm",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: { token: "not-a-real-sign-up-token-at-all" },
      })
      .willRespondWith({ status: 400, body: errorBody });
    return provider.executeTest(async (mock) => {
      const failure = await asApp(
        () => api.confirmSignUp("not-a-real-sign-up-token-at-all"),
        mock.url,
      ).catch((e) => e);
      expect(failure.status).toBe(400);
    });
  });

  it("a signed-in buyer's session works on the buyer's endpoints", () => {
    provider
      .given("a buyer is signed in")
      .uponReceiving("a request for the buyer's orders with a session")
      .withRequest({
        method: "GET",
        path: "/orders",
        query: { limit: "50", offset: "0" },
        headers: { Authorization: bearer("a-session-token"), Accept: "application/json" },
      })
      .willRespondWith({ status: 200, body: { items: [] } });
    return provider.executeTest(async (mock) => {
      const page = await asApp(() => api.listOrders({ token: "a-session-token" }), mock.url);
      expect(page.items).toEqual([]);
    });
  });

  it("signing out ends the session", () => {
    provider
      .given("a buyer is signed in")
      .uponReceiving("a sign-out")
      .withRequest({
        method: "POST",
        path: "/auth/logout",
        headers: { Authorization: bearer("a-session-token"), Accept: "application/json" },
      })
      .willRespondWith({ status: 204 });
    return provider.executeTest(async (mock) => {
      await asApp(() => api.logout("a-session-token"), mock.url);
    });
  });

  it("a 401 for a session that has ended", () => {
    provider
      .given("a buyer has signed out")
      .uponReceiving("a request for the buyer's orders with an ended session")
      .withRequest({
        method: "GET",
        path: "/orders",
        query: { limit: "50", offset: "0" },
        headers: { Authorization: bearer("an-ended-token"), Accept: "application/json" },
      })
      .willRespondWith({ status: 401, body: errorBody });
    return provider.executeTest(async (mock) => {
      const failure = await asApp(
        () => api.listOrders({ token: "an-ended-token" }),
        mock.url,
      ).catch((e) => e);
      expect(failure.status).toBe(401);
    });
  });

  it("asking the support assistant", () => {
    provider
      .given("the buyer has an order")
      .uponReceiving("a question for the support assistant")
      .withRequest({
        method: "POST",
        path: "/chat",
        headers: { "X-API-Key": BUYER_KEY, "Content-Type": "application/json" },
        body: { message: "How long can I hold seats?" },
      })
      .willRespondWith({
        status: 200,
        body: {
          reply: string("Holding seats: You can hold seats for 10 minutes while you decide."),
          sources: eachLike({ id: string("holds"), title: string("Holding seats") }),
          guarded: boolean(false),
        },
      });
    return provider.executeTest(async (mock) => {
      const answer = await asApp(() => api.chat("How long can I hold seats?", BUYER), mock.url);
      expect(answer.sources?.[0]?.title).toBe("Holding seats");
    });
  });
});
