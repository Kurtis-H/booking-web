import type { Page, Route } from "@playwright/test";
import type {
  EventSummary,
  Order,
  Product,
  Seat,
  SupportBuyer,
  SupportOrder,
} from "../src/api/client";

/**
 * Fixed data for the visual tests. Screenshots compare pixels, so everything on
 * the page must be the same on every run: no live API, no seats bought by other
 * tests, no event ids (which pick each event's color) that change between runs.
 */
const VENUES = ["The Grand Theater", "Riverside Hall", "The Blue Room", "Civic Arena"];
const NAMES = [
  "Jazz at the Grand",
  "Spring Symphony",
  "Comedy Night",
  "Indie Showcase",
  "Film Score Live",
  "Acoustic Sessions",
  "Ballet Gala",
  "Late Night Blues",
];

const events: EventSummary[] = NAMES.map((name, i) => ({
  id: i + 1,
  name,
  venue: VENUES[i % VENUES.length]!,
  starts_at: new Date(Date.UTC(2027, 2, 12 + i * 3, 2, 30)).toISOString(),
  time_zone: "America/Denver",
  available_seats: [86, 40, 12, 0, 64, 3, 120, 25][i]!,
}));

const LAYOUT = [
  { section: "Orchestra", rows: 3, perRow: 14, price: 9000 },
  { section: "Mezzanine", rows: 2, perRow: 12, price: 6500 },
  { section: "Balcony", rows: 2, perRow: 10, price: 4000 },
];
const ROW_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";

/** Event 1's seats: a three-section theater with a few seats already sold. */
const seats: Seat[] = (() => {
  const all: Seat[] = [];
  let letter = 0;
  for (const { section, rows, perRow, price } of LAYOUT) {
    for (let r = 0; r < rows; r++) {
      const row = ROW_LETTERS[letter++]!;
      for (let n = 1; n <= perRow; n++) {
        const sold = (row === "A" && n >= 6 && n <= 8) || (row === "D" && n <= 4);
        all.push({
          id: all.length + 1,
          label: `${row}-${n}`,
          price_cents: price,
          status: sold ? "sold" : "available",
          section,
          row,
          number: n,
        });
      }
    }
  }
  return all;
})();

const products: Product[] = [
  {
    id: 1,
    event_id: 1,
    name: "Parking",
    description: "One car, in the venue lot",
    category: "parking",
    price_cents: 1500,
    stock_left: 6,
    max_per_order: 2,
  },
  {
    id: 2,
    event_id: 1,
    name: "Drink voucher",
    description: "Any drink at the bar",
    category: "food",
    price_cents: 800,
    stock_left: null,
    max_per_order: 10,
  },
  {
    id: 3,
    event_id: 1,
    name: "Program",
    description: "The printed program",
    category: "merch",
    price_cents: 500,
    stock_left: 100,
    max_per_order: 4,
  },
  {
    id: 4,
    event_id: null,
    name: "Tour T-shirt",
    description: "Soft cotton, one size",
    category: "merch",
    price_cents: 2500,
    stock_left: 8,
    max_per_order: 4,
  },
  {
    id: 5,
    event_id: null,
    name: "Poster",
    description: "A2, signed by the house band",
    category: "merch",
    price_cents: 1200,
    stock_left: 0,
    max_per_order: 4,
  },
  {
    id: 6,
    event_id: null,
    name: "Tote bag",
    description: "Canvas, with the season line-up",
    category: "merch",
    price_cents: 1800,
    stock_left: null,
    max_per_order: 4,
  },
];

const order: Order = {
  id: 1042,
  reference: "BK-7Q4M-2X9C",
  status: "paid",
  cancel_by: "2027-03-11T02:30:00Z",
  cancelled_at: null,
  refund_cents: 0,
  total_cents: 27000,
  discount_cents: 0,
  promo_code: null,
  products: [],
  created_at: "2026-11-20T18:05:00Z",
  items: ["B-6", "B-7", "B-8"].map((label) => {
    const seat = seats.find((s) => s.label === label)!;
    return { seat_id: seat.id, label, price_cents: seat.price_cents };
  }),
};

/** What support sees: an order with an add-on and a promo code, and its buyer. */
const supportOrder: SupportOrder = {
  id: 1187,
  reference: "BK-H6RT-W3KP",
  status: "paid",
  cancel_by: "2027-03-17T02:30:00Z",
  cancelled_at: null,
  refund_cents: 0,
  total_cents: 17550,
  discount_cents: 1950,
  promo_code: "WELCOME10",
  created_at: "2026-11-26T20:41:00Z",
  items: ["C-3", "C-4"].map((label) => {
    const seat = seats.find((s) => s.label === label)!;
    return { seat_id: seat.id, label, price_cents: seat.price_cents };
  }),
  products: [{ product_id: 1, name: "Parking", quantity: 1, price_cents: 1500 }],
  buyer: { id: 58, name: "User 57" },
};

const supportBuyer: SupportBuyer = {
  id: 58,
  name: "User 57",
  order_count: 3,
  orders: [
    {
      id: 1187,
      reference: "BK-H6RT-W3KP",
      total_cents: 17550,
      created_at: "2026-11-26T20:41:00Z",
      seat_count: 2,
      product_count: 1,
      promo_code: "WELCOME10",
      status: "paid",
    },
    {
      id: 1093,
      reference: "BK-2NXF-8QDM",
      total_cents: 2500,
      created_at: "2026-11-21T15:12:00Z",
      seat_count: 0,
      product_count: 1,
      promo_code: null,
      status: "cancelled",
    },
    {
      id: 977,
      reference: "BK-VC7J-K4ZB",
      total_cents: 13000,
      created_at: "2026-11-09T02:30:00Z",
      seat_count: 2,
      product_count: 0,
      promo_code: null,
      status: "paid",
    },
  ],
  holds: [
    {
      event_id: 3,
      event_name: "Comedy Night",
      seat_id: 212,
      label: "B-9",
      expires_at: "2026-11-27T17:06:30Z",
    },
    {
      event_id: 3,
      event_name: "Comedy Night",
      seat_id: 213,
      label: "B-10",
      expires_at: "2026-11-27T17:06:30Z",
    },
  ],
};

type Options = {
  /** Make every order request fail with this status, as the real API would. */
  orderFails?: 409 | 503;
  /** Leave the API silent, so the page shows its loading state. */
  hang?: boolean;
  /** An event with no seats left at all. */
  soldOut?: boolean;
  /** The order (1042) has been cancelled and refunded. */
  cancelled?: boolean;
  /** The signed-in buyer holds these seats of event 1 (labels). */
  myHold?: string[];
  /** The shop is switched off by its feature flag. */
  shopClosed?: boolean;
};

/** Someone else holds C-5 of event 1, so the map always shows a held seat. */
const HELD_BY_OTHERS = ["C-5"];

/** Holds end 9:41 after the visual tests' frozen clock (see screens.spec.ts). */
const HOLD_EXPIRES_AT = "2026-11-27T17:09:41Z";

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

/** Answer every /api request from the fixed data above. */
export async function fakeApi(page: Page, options: Options = {}): Promise<void> {
  await page.route("**/api/**", async (route) => {
    if (options.hang) return; // never answered
    const url = new URL(route.request().url());
    const path = url.pathname.replace(/^\/api/, "");
    const limit = Number(url.searchParams.get("limit") ?? 20);
    const offset = Number(url.searchParams.get("offset") ?? 0);

    if (path === "/flags") {
      return json(route, { shop: !options.shopClosed, promo_codes: true });
    }
    if (path === "/events") {
      return json(route, {
        items: events.slice(offset, offset + limit),
        total: events.length,
        limit,
        offset,
      });
    }
    const event = path.match(/^\/events\/(\d+)$/);
    if (event) {
      const found = events.find((e) => e.id === Number(event[1]));
      if (!found) return json(route, { detail: "Event not found" }, 404);
      return json(route, options.soldOut ? { ...found, available_seats: 0 } : found);
    }
    if (/^\/events\/\d+\/hold$/.test(path)) {
      if (!options.myHold) return json(route, { detail: "You don't hold any seats" }, 404);
      return json(route, {
        event_id: 1,
        seat_ids: seats.filter((s) => options.myHold!.includes(s.label)).map((s) => s.id),
        expires_at: HOLD_EXPIRES_AT,
      });
    }
    if (/^\/events\/\d+\/seats$/.test(path)) {
      const status = url.searchParams.get("status") ?? "available";
      const held = [...HELD_BY_OTHERS, ...(options.myHold ?? [])];
      const items = options.soldOut
        ? status === "sold"
          ? seats.map((s) => ({ ...s, status: "sold" }))
          : []
        : status === "held"
          ? seats
              .filter((s) => s.status === "available" && held.includes(s.label))
              .map((s) => ({ ...s, status: "held" }))
          : status === "available"
            ? seats.filter((s) => s.status === "available" && !held.includes(s.label))
            : seats.filter((s) => s.status === status);
      return json(route, { items: items.slice(offset, offset + limit), limit, offset });
    }
    if (/^\/events\/\d+\/products$/.test(path)) {
      return json(
        route,
        products.filter((p) => p.event_id === 1),
      );
    }
    if (path === "/products")
      return json(
        route,
        products.filter((p) => p.event_id === null),
      );
    if (path === "/quote") {
      // WELCOME10, the only code the visual tests apply: 10% off everything.
      const body = route.request().postDataJSON() as {
        seat_ids?: number[];
        products?: { product_id: number; quantity: number }[];
      };
      const seatsCents = (body.seat_ids ?? []).reduce(
        (sum, id) => sum + (seats.find((s) => s.id === id)?.price_cents ?? 0),
        0,
      );
      const productsCents = (body.products ?? []).reduce(
        (sum, l) =>
          sum + (products.find((p) => p.id === l.product_id)?.price_cents ?? 0) * l.quantity,
        0,
      );
      const subtotal = seatsCents + productsCents;
      const discount = Math.floor(subtotal / 10);
      return json(route, {
        seats_cents: seatsCents,
        products_cents: productsCents,
        subtotal_cents: subtotal,
        discount_cents: discount,
        total_cents: subtotal - discount,
        promo_code: "WELCOME10",
      });
    }
    if (path === "/orders" && route.request().method() === "POST") {
      if (options.orderFails === 409) {
        return json(route, { detail: "One or more seats are no longer available" }, 409);
      }
      if (options.orderFails === 503) {
        return route.fulfill({
          status: 503,
          headers: { "Retry-After": "5" },
          contentType: "application/json",
          body: JSON.stringify({ detail: "The booking service is busy" }),
        });
      }
      return json(route, order, 201);
    }
    const shown: Order = options.cancelled
      ? {
          ...order,
          status: "cancelled",
          cancelled_at: "2026-11-27T16:42:00Z",
          refund_cents: order.total_cents,
        }
      : order;
    if (path === "/orders") return json(route, { items: [shown], limit, offset });
    if (path.startsWith("/support/orders/")) {
      const wanted = decodeURIComponent(path.split("/").pop()!).replace(/[\s-]/g, "").toUpperCase();
      return wanted === supportOrder.reference.replace(/-/g, "")
        ? json(route, supportOrder)
        : json(route, { detail: "No order with that reference" }, 404);
    }
    if (path === `/support/buyers/${supportBuyer.id}`) return json(route, supportBuyer);
    if (path === `/orders/${order.id}`) return json(route, shown);
    return json(route, { detail: "Not found" }, 404);
  });
}
