import { http, HttpResponse } from "msw";
import type { EventSummary, Order, Product, Seat, ShippingAddress } from "../api/client";
import { cardProblem, DECLINES, digitsOf, TEST_CARDS, US_STATES, type CardIn } from "./fakeCards";
import { isLineBreakOrControl } from "../lib/text";
import { fakeChat } from "./fakeChat";

/**
 * An in-memory stand-in for the booking API, used by component tests.
 * It follows the real API's rules: 401 for unknown keys, 409 when a seat is
 * taken, 404 for unknown ids. The end-to-end tests use the real API instead.
 */
const VALID_KEYS = new Set(["key-user-1", "key-user-2", "key-support"]);
/** Support staff: may use the support console. */
const SUPPORT_KEYS = new Set(["key-support"]);
/** Buyer ids, as the support console shows them. */
const BUYER_IDS: Record<string, number> = { "key-user-1": 2, "key-user-2": 3 };
const BUYER_NAMES: Record<string, string> = { "key-user-1": "User 1", "key-user-2": "User 2" };

/** BK-7Q4M-2223 for order 1: real references are random; these are predictable in tests. */
export const referenceFor = (id: number): string =>
  `BK-7Q4M-${[...String(id).padStart(4, "0")].map((d) => "23456789AB"[Number(d)]).join("")}`;

type WaitlistEntry = {
  id: number;
  eventId: number;
  owner: string;
  status: "waiting" | "offered" | "bought" | "expired" | "left";
  seatId?: number;
};

type State = {
  events: Omit<EventSummary, "available_seats">[];
  seats: Map<number, (Seat & { eventId: number })[]>;
  orders: (Order & { owner: string })[];
  /** "owner key" -> the order placed with that Idempotency-Key, and its body. */
  orderKeys: Map<string, { signature: string; orderId: number }>;
  /** Seat id -> who holds it and until when (ms since the epoch). */
  holds: Map<number, { owner: string; eventId: number; until: number }>;
  /** Places in sold-out events' lines, oldest first (app/waitlist.py in the API). */
  waitlist: WaitlistEntry[];
  products: Product[];
  promos: Map<string, Promo>;
  flags: Record<FlagName, FakeFlag>;
  /** Refused cards per buyer, for the card-testing limit. */
  cardFailures: Map<string, number>;
  /** Email (lower case) -> account. Seeded accounts sign in as a demo key's buyer. */
  accounts: Map<string, Account>;
  /** Session token -> whose it is. Signing out revokes it. */
  sessions: Map<string, { owner: string; revoked: boolean; expiresAt: number }>;
  /** Email -> failed sign-ins in the current window, for the lock. */
  loginFailures: Map<string, number>;
  /** Sign-up token -> the sign-up waiting on it (one use). */
  signups: Map<string, { email: string; name: string; password: string }>;
  /** Every email the fake API "sent", newest last. */
  mail: SentMail[];
};

/** An email the fake API sent: a sign-up link (with its token), or a note. */
type SentMail = { to: string; subject: string; token?: string };

type Account = { owner: string; name: string; password: string };

type FlagName = "shop" | "promo_codes" | "card_checkout";
/**
 * A flag as the fake API holds it. `onlyFor` stands in for a partial
 * rollout: those buyers have it, and so does no one else (visitors included).
 */
type FakeFlag = { enabled: boolean; onlyFor?: string[] };

/** As the API starts: everything on, except card checkout. */
const DEFAULT_FLAGS = (): Record<FlagName, FakeFlag> => ({
  shop: { enabled: true },
  promo_codes: { enabled: true },
  card_checkout: { enabled: false },
});

/** Whether a flag is on for this caller (null: a visitor), by the API's rules. */
function flagOn(name: FlagName, key: string | null): boolean {
  const flag = db.flags[name];
  if (!flag.enabled) return false;
  if (!flag.onlyFor) return true;
  return key !== null && flag.onlyFor.includes(key);
}

/** Set a flag in the fake API, as an admin would through PUT /admin/flags. */
export function setFlag(name: FlagName, enabled: boolean, onlyFor?: string[]): void {
  db.flags[name] = { enabled, onlyFor };
}

type Promo = {
  percent_off?: number;
  amount_off_cents?: number;
  applies_to: "all" | "seats" | "products";
  min_total_cents?: number;
  max_uses?: number;
  uses: number;
  expired?: boolean;
};

export const db: State = {
  events: [],
  seats: new Map(),
  orders: [],
  orderKeys: new Map(),
  holds: new Map(),
  waitlist: [],
  products: [],
  promos: new Map(),
  flags: DEFAULT_FLAGS(),
  cardFailures: new Map(),
  accounts: new Map(),
  sessions: new Map(),
  loginFailures: new Map(),
  signups: new Map(),
  mail: [],
};

/** The real API's seed data uses this password for every demo account. */
export const DEMO_PASSWORD = "booking-demo-password";
const DEMO_ACCOUNTS: Record<string, string> = {
  "user1@example.test": "key-user-1",
  "user2@example.test": "key-user-2",
  "support@example.test": "key-support",
};
/** The real API's rules and messages (app/auth.py). */
export const LOGIN_FAILED = "Email or password is incorrect";
const FAILURES_ALLOWED = 5;
const SESSION_MS = 12 * 60 * 60 * 1000;
const COMMON_PASSWORDS = new Set(["password1234", "123456789012", "qwerty123456", "000000000000"]);

export const HOLD_MS = 10 * 60 * 1000;

const heldBy = (seatId: number): string | null => {
  const hold = db.holds.get(seatId);
  return hold && hold.until > Date.now() ? hold.owner : null;
};

export function resetDb({ events = 30, seatsPerEvent = 24 } = {}): void {
  db.events = Array.from({ length: events }, (_, i) => ({
    id: i + 1,
    name: `Event ${i + 1}`,
    venue: `Venue ${(i % 3) + 1}`,
    starts_at: new Date(Date.UTC(2027, 0, i + 2, 19)).toISOString(),
    time_zone: "America/Denver",
  }));
  db.seats = new Map();
  let seatId = 1;
  for (const event of db.events) {
    db.seats.set(
      event.id,
      Array.from({ length: seatsPerEvent }, (_, n) => ({
        id: seatId++,
        eventId: event.id,
        label: `R${Math.floor(n / 12) + 1}-${(n % 12) + 1}`,
        price_cents: 2500 + Math.floor(n / 12) * 500,
        status: "available",
        // The real API's seed data: the front rows are the Orchestra.
        section: n < 12 ? "Orchestra" : "Balcony",
        row: `R${Math.floor(n / 12) + 1}`,
        number: (n % 12) + 1,
      })),
    );
  }
  db.orders = [];
  db.orderKeys = new Map();
  db.holds = new Map();
  db.waitlist = [];
  db.accounts = new Map(
    Object.entries(DEMO_ACCOUNTS).map(([email, owner]) => [
      email,
      { owner, name: BUYER_NAMES[owner] ?? "Support", password: DEMO_PASSWORD },
    ]),
  );
  db.sessions = new Map();
  db.loginFailures = new Map();
  db.signups = new Map();
  db.mail = [];
  // The same catalog and demo codes as the real API's seed data.
  let productId = 1;
  db.products = db.events.flatMap((e) => [
    {
      id: productId++,
      event_id: e.id,
      name: "Parking",
      description: "One car, in the venue lot",
      category: "parking",
      price_cents: 1500,
      stock_left: 40,
      max_per_order: 2,
    },
    {
      id: productId++,
      event_id: e.id,
      name: "Drink voucher",
      description: "Any drink at the bar",
      category: "food",
      price_cents: 800,
      stock_left: null,
      max_per_order: 10,
    },
  ]);
  db.products.push(
    {
      id: productId++,
      event_id: null,
      name: "Tour T-shirt",
      description: "Soft cotton, one size",
      category: "merch",
      price_cents: 2500,
      stock_left: 3,
      max_per_order: 4,
    },
    {
      id: productId++,
      event_id: null,
      name: "Poster",
      description: "A2, signed by the house band",
      category: "merch",
      price_cents: 1200,
      stock_left: 0,
      max_per_order: 4,
    },
  );
  db.flags = DEFAULT_FLAGS();
  db.cardFailures = new Map();
  db.promos = new Map<string, Promo>([
    ["WELCOME10", { percent_off: 10, applies_to: "all", uses: 0 }],
    [
      "SHOP5",
      {
        amount_off_cents: 500,
        applies_to: "products",
        min_total_cents: 2000,
        uses: 0,
      },
    ],
    ["SEATS20", { percent_off: 20, applies_to: "seats", max_uses: 500, uses: 0 }],
    ["EXPIRED", { percent_off: 50, applies_to: "all", uses: 0, expired: true }],
  ]);
}

const conflict = (detail: string) => HttpResponse.json({ detail }, { status: 409 });
const forbidden = (detail: string) => HttpResponse.json({ detail }, { status: 403 });

type Body = {
  seat_ids?: number[];
  products?: { product_id: number; quantity: number }[];
  promo_code?: string;
  payment?: CardIn;
  shipping_address?: ShippingAddress;
};

const CARD_FAILURES_ALLOWED = 5;
const badRequest = (detail: string) => HttpResponse.json({ detail }, { status: 400 });

/**
 * The card and address to use, checked the way the API does (app/routes/orders.py):
 * required with card checkout on, refused (403) with it off.
 */
function checkout(owner: string, body: Body) {
  if (!flagOn("card_checkout", owner)) {
    if (body.payment || body.shipping_address) {
      return {
        error: forbidden(
          "Paying by card at checkout, with a shipping address for merch isn't available to you yet",
        ),
      };
    }
    return { card: null, address: null };
  }
  if (!body.payment) return { error: badRequest("Add a card to pay with.") };
  if ((db.cardFailures.get(owner) ?? 0) >= CARD_FAILURES_ALLOWED) {
    return {
      error: HttpResponse.json(
        { detail: "Too many cards were refused. Please wait before trying another." },
        { status: 429, headers: { "Retry-After": "900" } },
      ),
    };
  }
  const problem = cardProblem(body.payment);
  if (problem) return { error: refuseCard(owner, 400, problem) };
  let address: ShippingAddress | null = null;
  if (body.shipping_address) {
    const a = body.shipping_address;
    const state = a.state.trim().toUpperCase();
    if (!US_STATES.has(state)) {
      return { error: badRequest("Enter a two-letter US state code, such as UT.") };
    }
    if (!/^\d{5}(-\d{4})?$/.test(a.postal_code.trim())) {
      return { error: badRequest("Enter a ZIP code: 12345 or 12345-6789.") };
    }
    address = {
      name: a.name.trim(),
      line1: a.line1.trim(),
      line2: a.line2?.trim() || null,
      city: a.city.trim(),
      state,
      postal_code: a.postal_code.trim(),
      country: "US",
    };
  }
  return { card: body.payment, address };
}

function refuseCard(owner: string, status: number, detail: string) {
  db.cardFailures.set(owner, (db.cardFailures.get(owner) ?? 0) + 1);
  return HttpResponse.json({ detail }, { status });
}

/** Price a basket the way the API does. Returns a 4xx response if it can't be bought. */
function price(owner: string, body: Body) {
  // The API checks flags itself; the website hiding a feature isn't enough.
  if (body.products?.length && !flagOn("shop", owner)) {
    return {
      error: forbidden("Buying products (merch and event add-ons) isn't available to you yet"),
    };
  }
  if (body.promo_code && !flagOn("promo_codes", owner)) {
    return { error: forbidden("Using promo codes isn't available to you yet") };
  }
  const all = [...db.seats.values()].flat();
  const seats = (body.seat_ids ?? []).map((id) => all.find((s) => s.id === id));
  if (seats.some((s) => !s)) return { error: notFound("Seat") };
  const lines = (body.products ?? []).map((l) => ({
    ...l,
    product: db.products.find((p) => p.id === l.product_id),
  }));
  if (lines.some((l) => !l.product)) return { error: notFound("Product") };
  for (const { product, quantity } of lines) {
    if (product!.stock_left === 0) return { error: conflict(`${product!.name} is sold out`) };
    if (product!.stock_left !== null && quantity > product!.stock_left) {
      return {
        error: conflict(`Only ${product!.stock_left} of ${product!.name} left`),
      };
    }
  }
  const seatEvents = new Set(seats.map((s) => s!.eventId));
  const owned = new Set(
    db.orders
      .filter((o) => o.owner === owner && o.status === "paid")
      .flatMap((o) => o.items.map((i) => all.find((s) => s.id === i.seat_id)?.eventId)),
  );
  if (
    lines.some(
      (l) =>
        l.product!.event_id !== null &&
        !seatEvents.has(l.product!.event_id) &&
        !owned.has(l.product!.event_id),
    )
  ) {
    return {
      error: conflict(
        "Add-ons need a seat at their event, in this order or one you've already bought",
      ),
    };
  }
  const seatsCents = seats.reduce((sum, s) => sum + s!.price_cents, 0);
  const productsCents = lines.reduce((sum, l) => sum + l.product!.price_cents * l.quantity, 0);
  const priced = promoDiscount(body.promo_code, seatsCents, productsCents);
  if ("error" in priced) return { error: conflict(priced.error) };
  const { discount, code, promo } = priced;
  return {
    seats,
    lines,
    seatsCents,
    productsCents,
    discount,
    code,
    promo,
  };
}

const available = (eventId: number) =>
  (db.seats.get(eventId) ?? []).filter((s) => s.status === "available" && !heldBy(s.id));

/**
 * Settle an event's waitlist as the API does: offers that ended become bought
 * or expired, then each free seat is held for the next buyer in line.
 */
function settleWaitlist(eventId: number): void {
  for (const entry of db.waitlist) {
    if (entry.eventId !== eventId || entry.status !== "offered") continue;
    const bought = db.orders.some(
      (o) =>
        o.owner === entry.owner &&
        o.status !== "cancelled" &&
        o.items.some((i) => i.seat_id === entry.seatId),
    );
    if (bought) entry.status = "bought";
    else if (heldBy(entry.seatId!) !== entry.owner) entry.status = "expired";
  }
  const line = db.waitlist.filter((e) => e.eventId === eventId && e.status === "waiting");
  for (const [seat, entry] of available(eventId).map((s, i) => [s, line[i]] as const)) {
    if (!entry) break;
    db.holds.set(seat.id, { owner: entry.owner, eventId, until: Date.now() + HOLD_MS });
    entry.status = "offered";
    entry.seatId = seat.id;
  }
}

function waitlistOut(entry: WaitlistEntry) {
  const seat = (db.seats.get(entry.eventId) ?? []).find((s) => s.id === entry.seatId);
  const waiting = db.waitlist.filter((e) => e.eventId === entry.eventId && e.status === "waiting");
  return {
    event_id: entry.eventId,
    status: entry.status,
    position: entry.status === "waiting" ? waiting.indexOf(entry) + 1 : null,
    offer:
      entry.status === "offered" && seat
        ? {
            seat_id: seat.id,
            seat_label: seat.label,
            expires_at: new Date(db.holds.get(seat.id)!.until).toISOString(),
          }
        : null,
  };
}

const latestPlace = (eventId: number, owner: string) =>
  db.waitlist.filter((e) => e.eventId === eventId && e.owner === owner).at(-1);

const notFound = (what: string) =>
  HttpResponse.json({ detail: `${what} not found` }, { status: 404 });
const unauthorized = () =>
  HttpResponse.json({ detail: "Your session has ended. Please sign in again." }, { status: 401 });

/** Whose request this is: a live session's owner, or a known API key. */
function caller(request: Request): string | null {
  const authorization = request.headers.get("Authorization");
  if (authorization?.startsWith("Bearer ")) {
    const session = db.sessions.get(authorization.slice("Bearer ".length));
    return session && !session.revoked && session.expiresAt > Date.now() ? session.owner : null;
  }
  const key = request.headers.get("X-API-Key");
  return key && VALID_KEYS.has(key) ? key : null;
}

/** True when the request carries a credential, valid or not. */
const sentCredential = (request: Request): boolean =>
  request.headers.has("Authorization") || request.headers.has("X-API-Key");

const normalizeEmail = (email: unknown): string =>
  typeof email === "string" ? email.trim().toLowerCase() : "";

function passwordProblem(password: string, email: string): string | null {
  if (password.length < 12) return "Use at least 12 characters";
  if (password.length > 128) return "Use at most 128 characters";
  if (COMMON_PASSWORDS.has(password.toLowerCase())) {
    return "That password is too common; choose another";
  }
  if (password.trim().toLowerCase() === email) {
    return "Don't use your email address as your password";
  }
  return null;
}

/** The real API's sign-up answers (app/routes/auth.py). */
const CHECK_EMAIL = "Check your email to finish signing up. The link works for 24 hours.";
export const BAD_LINK = "That sign-up link is wrong, used or expired. Sign up again for a new one.";

/** A sign-up waiting on its email, as /auth/signup leaves it; returns the emailed token. */
export function pendingSignUp(email: string, name: string, password: string): string {
  const token = `fake-signup-${crypto.randomUUID()}`;
  db.signups.set(token, { email: normalizeEmail(email), name, password });
  return token;
}

function startSession(account: Account, email: string) {
  const token = `fake-session-${crypto.randomUUID()}`;
  const expiresAt = Date.now() + SESSION_MS;
  db.sessions.set(token, { owner: account.owner, revoked: false, expiresAt });
  return {
    token,
    expires_at: new Date(expiresAt).toISOString(),
    user: accountOut(account, email),
  };
}

function accountOut(account: Account, email: string | null) {
  return {
    id: BUYER_IDS[account.owner] ?? 1000 + db.accounts.size,
    name: account.name,
    email,
    is_support: SUPPORT_KEYS.has(account.owner),
  };
}

function accountOf(owner: string): [string | null, Account] {
  for (const [email, account] of db.accounts) if (account.owner === owner) return [email, account];
  return [null, { owner, name: BUYER_NAMES[owner] ?? "Support", password: "" }];
}

function pageParams(url: URL) {
  return {
    limit: Number(url.searchParams.get("limit") ?? 20),
    offset: Number(url.searchParams.get("offset") ?? 0),
  };
}

const publicOrder = ({ owner: _owner, ...order }: Order & { owner: string }): Order => order;

export const handlers = [
  http.post("*/api/auth/login", async ({ request }) => {
    const body = (await request.json()) as { email?: unknown; password?: unknown };
    const email = normalizeEmail(body.email);
    if (!email || typeof body.password !== "string" || !body.password) {
      return HttpResponse.json({ detail: "Some fields are missing" }, { status: 422 });
    }
    if ((db.loginFailures.get(email) ?? 0) >= FAILURES_ALLOWED) {
      return HttpResponse.json(
        { detail: "Too many failed sign-ins; try again later" },
        { status: 429, headers: { "Retry-After": "900" } },
      );
    }
    const account = db.accounts.get(email);
    if (!account || account.password !== body.password) {
      // Unknown emails count too, so the lock doesn't tell who has an account.
      db.loginFailures.set(email, (db.loginFailures.get(email) ?? 0) + 1);
      return HttpResponse.json({ detail: LOGIN_FAILED }, { status: 401 });
    }
    return HttpResponse.json(startSession(account, email));
  }),

  http.post("*/api/auth/signup", async ({ request }) => {
    const body = (await request.json()) as { email?: unknown; password?: unknown; name?: unknown };
    const email = normalizeEmail(body.email);
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || typeof body.password !== "string" || !name) {
      return HttpResponse.json({ detail: "Some fields are not valid" }, { status: 422 });
    }
    const problem = passwordProblem(body.password, email);
    if (problem) return HttpResponse.json({ detail: problem }, { status: 400 });
    // The same answer either way; only the email differs (pentest BP-13).
    if (db.accounts.has(email)) {
      db.mail.push({ to: email, subject: "You already have an account" });
    } else {
      const token = pendingSignUp(email, name, body.password);
      db.mail.push({ to: email, subject: "Confirm your email to finish signing up", token });
    }
    return HttpResponse.json({ detail: CHECK_EMAIL }, { status: 202 });
  }),

  http.post("*/api/auth/signup/confirm", async ({ request }) => {
    const body = (await request.json()) as { token?: unknown };
    const pending = typeof body.token === "string" ? db.signups.get(body.token) : undefined;
    if (!pending) return HttpResponse.json({ detail: BAD_LINK }, { status: 400 });
    db.signups.delete(body.token as string);
    if (db.accounts.has(pending.email)) {
      return HttpResponse.json(
        { detail: "That email has an account now. Sign in instead." },
        { status: 409 },
      );
    }
    const account = {
      owner: `account:${pending.email}`,
      name: pending.name,
      password: pending.password,
    };
    db.accounts.set(pending.email, account);
    return HttpResponse.json(startSession(account, pending.email), { status: 201 });
  }),

  http.post("*/api/auth/logout", ({ request }) => {
    const authorization = request.headers.get("Authorization") ?? "";
    const session = db.sessions.get(authorization.replace(/^Bearer /, ""));
    if (!session) {
      return HttpResponse.json(
        { detail: "Your session has ended. Please sign in again." },
        { status: 401 },
      );
    }
    session.revoked = true;
    return new HttpResponse(null, { status: 204 });
  }),

  http.get("*/api/auth/me", ({ request }) => {
    const owner = caller(request);
    if (!owner) return unauthorized();
    const [email, account] = accountOf(owner);
    return HttpResponse.json(accountOut(account, email));
  }),

  http.get("*/api/flags", ({ request }) => {
    const key = caller(request);
    if (sentCredential(request) && !key) return unauthorized();
    return HttpResponse.json({
      shop: flagOn("shop", key),
      promo_codes: flagOn("promo_codes", key),
      card_checkout: flagOn("card_checkout", key),
    });
  }),

  http.get("*/api/events", ({ request }) => {
    const { limit, offset } = pageParams(new URL(request.url));
    const items = db.events
      .slice(offset, offset + limit)
      .map((e) => ({ ...e, available_seats: available(e.id).length }));
    return HttpResponse.json({ items, total: db.events.length, limit, offset });
  }),

  http.get("*/api/events/:id", ({ params }) => {
    const event = db.events.find((e) => e.id === Number(params.id));
    if (!event) return notFound("Event");
    return HttpResponse.json({ ...event, available_seats: available(event.id).length });
  }),

  http.get("*/api/events/:id/seats", ({ params, request }) => {
    const id = Number(params.id);
    if (!db.seats.has(id)) return notFound("Event");
    const url = new URL(request.url);
    const { limit, offset } = pageParams(url);
    const status = url.searchParams.get("status") ?? "available";
    const matches = (s: Seat) =>
      status === "held"
        ? s.status === "available" && heldBy(s.id) !== null
        : status === "available"
          ? s.status === "available" && heldBy(s.id) === null
          : s.status === status;
    const items = (db.seats.get(id) ?? [])
      .filter(matches)
      .slice(offset, offset + limit)
      .map(({ eventId: _e, ...seat }) => ({ ...seat, status }));
    return HttpResponse.json({ items, limit, offset });
  }),

  http.post("*/api/orders", async ({ request }) => {
    const owner = caller(request);
    if (!owner) return unauthorized();
    const body = (await request.json()) as Body;
    // Idempotency-Key, as the API does it (docs/idempotency.md): the same key and
    // body give back the first order; the same key with another body is refused.
    const key = request.headers.get("Idempotency-Key");
    const signature = JSON.stringify(body);
    const earlier = key === null ? undefined : db.orderKeys.get(`${owner} ${key}`);
    if (earlier) {
      if (earlier.signature !== signature) {
        return conflict("This Idempotency-Key was already used for a different order.");
      }
      const placed = db.orders.find((o) => o.id === earlier.orderId)!;
      return HttpResponse.json(publicOrder(placed), {
        status: 201,
        headers: { "Idempotent-Replayed": "true" },
      });
    }
    const paying = checkout(owner, body);
    if ("error" in paying) return paying.error;
    const priced = price(owner, body);
    if ("error" in priced) return priced.error;
    const { seats, lines } = priced;
    if (seats.some((s) => s!.status !== "available")) {
      return conflict("One or more seats are already taken");
    }
    if (seats.some((s) => ![null, owner].includes(heldBy(s!.id)))) {
      return conflict("One or more seats are held by another buyer");
    }
    let payment: { brand: string; last4: string } | null = null;
    if (paying.card) {
      // Merch is shipped; tickets and add-ons aren't.
      const ships = lines.some((l) => l.product!.event_id === null);
      if (ships && !paying.address) return badRequest("Add a shipping address for the merch.");
      if (!ships && paying.address) {
        return badRequest("Only merch is shipped: leave out the shipping address for this order.");
      }
      const digits = digitsOf(paying.card.number);
      const [brand, outcome] = TEST_CARDS[digits]!;
      if (outcome !== "approved") {
        const [status, detail] = DECLINES[outcome];
        return status === 402
          ? refuseCard(owner, status, detail)
          : HttpResponse.json({ detail }, { status });
      }
      payment = { brand, last4: digits.slice(-4) };
    }
    seats.forEach((s) => (s!.status = "sold"));
    for (const { product, quantity } of lines) {
      if (product!.stock_left !== null) product!.stock_left -= quantity;
    }
    if (priced.promo) priced.promo.uses += 1;
    const eventIds = new Set([
      ...seats.map((s) => s!.eventId),
      ...lines.flatMap((l) => (l.product!.event_id === null ? [] : [l.product!.event_id])),
    ]);
    const order: Order & { owner: string } = {
      id: db.orders.length + 1,
      reference: referenceFor(db.orders.length + 1),
      owner,
      total_cents: priced.seatsCents + priced.productsCents - priced.discount,
      discount_cents: priced.discount,
      promo_code: priced.code,
      created_at: new Date().toISOString(),
      items: seats.map((s) => ({
        seat_id: s!.id,
        label: s!.label,
        price_cents: s!.price_cents,
      })),
      products: lines.map((l) => ({
        product_id: l.product!.id,
        name: l.product!.name,
        quantity: l.quantity,
        price_cents: l.product!.price_cents,
      })),
      status: "paid",
      cancel_by: cancelBy([...eventIds]),
      cancelled_at: null,
      refund_cents: 0,
      payment,
      shipping_address: paying.address,
    };
    db.orders.push(order);
    if (key !== null) db.orderKeys.set(`${owner} ${key}`, { signature, orderId: order.id });
    return HttpResponse.json(publicOrder(order), { status: 201 });
  }),

  http.post("*/api/quote", async ({ request }) => {
    const owner = caller(request);
    if (!owner) return unauthorized();
    const body = (await request.json()) as Body;
    // A quote is only a price: its schema has no card or address.
    if (body.payment || body.shipping_address) {
      return HttpResponse.json(
        {
          detail: [
            {
              type: "extra_forbidden",
              loc: ["body", "payment"],
              msg: "Extra inputs are not permitted",
            },
          ],
        },
        { status: 422 },
      );
    }
    const priced = price(owner, body);
    if ("error" in priced) return priced.error;
    return HttpResponse.json({
      seats_cents: priced.seatsCents,
      products_cents: priced.productsCents,
      subtotal_cents: priced.seatsCents + priced.productsCents,
      discount_cents: priced.discount,
      total_cents: priced.seatsCents + priced.productsCents - priced.discount,
      promo_code: priced.code,
    });
  }),

  http.get("*/api/events/:id/products", ({ params }) => {
    const id = Number(params.id);
    if (!db.seats.has(id)) return notFound("Event");
    return HttpResponse.json(db.products.filter((p) => p.event_id === id));
  }),

  // Paged by id like the real API: up to `limit`, and a Link header while there's more.
  http.get("*/api/products", ({ request }) => {
    const params = new URL(request.url).searchParams;
    const limit = Number(params.get("limit") ?? 50);
    const after = Number(params.get("after") ?? 0);
    if (
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100 ||
      !Number.isInteger(after) ||
      after < 0
    ) {
      return HttpResponse.json({ detail: [{ msg: "invalid paging" }] }, { status: 422 });
    }
    const merch = db.products.filter((p) => p.event_id === null && p.id > after);
    const page = merch.slice(0, limit);
    const headers: Record<string, string> =
      merch.length > limit
        ? { Link: `</products?limit=${limit}&after=${page[page.length - 1]!.id}>; rel="next"` }
        : {};
    return HttpResponse.json(page, { headers });
  }),

  http.put("*/api/events/:id/hold", async ({ params, request }) => {
    const owner = caller(request);
    if (!owner) return unauthorized();
    const eventId = Number(params.id);
    const { seat_ids } = (await request.json()) as { seat_ids: number[] };
    const seats = seat_ids.map((id) => (db.seats.get(eventId) ?? []).find((s) => s.id === id));
    if (seats.some((s) => !s)) return notFound("Seat");
    if (seats.some((s) => s!.status !== "available")) {
      return HttpResponse.json({ detail: "One or more seats are already taken" }, { status: 409 });
    }
    if (seats.some((s) => ![null, owner].includes(heldBy(s!.id)))) {
      return HttpResponse.json(
        { detail: "One or more seats are held by another buyer" },
        { status: 409 },
      );
    }
    for (const [seatId, hold] of db.holds) {
      if (hold.owner === owner && hold.eventId === eventId) db.holds.delete(seatId);
    }
    const until = Date.now() + HOLD_MS;
    for (const id of seat_ids) db.holds.set(id, { owner, eventId, until });
    return HttpResponse.json({
      event_id: eventId,
      seat_ids: [...seat_ids].sort((a, b) => a - b),
      expires_at: new Date(until).toISOString(),
    });
  }),

  http.get("*/api/events/:id/hold", ({ params, request }) => {
    const owner = caller(request);
    if (!owner) return unauthorized();
    const eventId = Number(params.id);
    const mine = [...db.holds].filter(
      ([seatId, h]) =>
        h.owner === owner &&
        h.eventId === eventId &&
        h.until > Date.now() &&
        (db.seats.get(eventId) ?? []).some((s) => s.id === seatId && s.status === "available"),
    );
    if (mine.length === 0) {
      return HttpResponse.json(
        { detail: "You don't hold any seats for this event" },
        { status: 404 },
      );
    }
    return HttpResponse.json({
      event_id: eventId,
      seat_ids: mine.map(([id]) => id).sort((a, b) => a - b),
      expires_at: new Date(Math.min(...mine.map(([, h]) => h.until))).toISOString(),
    });
  }),

  http.delete("*/api/events/:id/hold", ({ params, request }) => {
    const owner = caller(request);
    if (!owner) return unauthorized();
    for (const [seatId, hold] of db.holds) {
      if (hold.owner === owner && hold.eventId === Number(params.id)) db.holds.delete(seatId);
    }
    return new HttpResponse(null, { status: 204 });
  }),

  http.post("*/api/chat", async ({ request }) => {
    const owner = caller(request);
    if (!owner) return unauthorized();
    const { message } = (await request.json()) as { message?: unknown };
    if (
      typeof message !== "string" ||
      message.length > 500 ||
      !message.trim() ||
      Array.from(message).some((ch) => isLineBreakOrControl(ch.codePointAt(0) ?? 0))
    ) {
      return HttpResponse.json({ detail: "Invalid message" }, { status: 422 });
    }
    const mine = db.orders
      .filter((o) => o.owner === owner)
      .reverse()
      .slice(0, 5)
      .map(publicOrder);
    return HttpResponse.json(fakeChat(message, mine));
  }),

  http.get("*/api/orders", ({ request }) => {
    const owner = caller(request);
    if (!owner) return unauthorized();
    const items = db.orders
      .filter((o) => o.owner === owner)
      .reverse()
      .map(publicOrder);
    return HttpResponse.json({ items, limit: 50, offset: 0 });
  }),

  http.get("*/api/orders/:id", ({ params, request }) => {
    const owner = caller(request);
    if (!owner) return unauthorized();
    const order = db.orders.find((o) => o.id === Number(params.id) && o.owner === owner);
    return order ? HttpResponse.json(publicOrder(order)) : notFound("Order");
  }),
];

const CANCEL_WINDOW_MS = 24 * 60 * 60 * 1000;

/** 24 hours before the earliest of these events; null for none (merch only). */
export function cancelBy(eventIds: number[]): string | null {
  const starts = db.events
    .filter((e) => eventIds.includes(e.id))
    .map((e) => Date.parse(e.starts_at));
  return starts.length ? new Date(Math.min(...starts) - CANCEL_WINDOW_MS).toISOString() : null;
}

/** Cancel an order as the API does: refund it, and put back seats, stock and the promo use. */
function cancelOrder(order: Order & { owner: string }, enforceDeadline: boolean): Response | null {
  if (order.status === "cancelled") return conflict("This order is already cancelled");
  if (enforceDeadline && order.cancel_by && Date.parse(order.cancel_by) <= Date.now()) {
    return conflict("Cancellations close 24 hours before the event. Contact support for help.");
  }
  const all = [...db.seats.values()].flat();
  const events = new Set<number>();
  for (const item of order.items) {
    const seat = all.find((s) => s.id === item.seat_id);
    if (seat) seat.status = "available";
    if (seat) events.add(seat.eventId);
  }
  // Seats back on sale go to the waitlist first.
  for (const eventId of events) settleWaitlist(eventId);
  for (const line of order.products ?? []) {
    const product = db.products.find((p) => p.id === line.product_id);
    if (product && product.stock_left !== null) product.stock_left += line.quantity;
  }
  const promo = order.promo_code ? db.promos.get(order.promo_code) : undefined;
  if (promo && promo.uses > 0) promo.uses -= 1;
  order.status = "cancelled";
  order.cancelled_at = new Date().toISOString();
  order.refund_cents = order.total_cents;
  return null;
}

handlers.push(
  http.get("*/api/events/:id/waitlist", ({ params, request }) => {
    const owner = caller(request);
    if (!owner) return unauthorized();
    const eventId = Number(params.id);
    settleWaitlist(eventId);
    const place = latestPlace(eventId, owner);
    return place
      ? HttpResponse.json(waitlistOut(place))
      : HttpResponse.json(
          { detail: "You haven't joined the waitlist for this event" },
          { status: 404 },
        );
  }),
  http.put("*/api/events/:id/waitlist", ({ params, request }) => {
    const owner = caller(request);
    if (!owner) return unauthorized();
    const eventId = Number(params.id);
    settleWaitlist(eventId);
    const place = latestPlace(eventId, owner);
    if (place && (place.status === "waiting" || place.status === "offered")) {
      return HttpResponse.json(waitlistOut(place));
    }
    if (available(eventId).length > 0) {
      return conflict(
        "Seats are still on sale for this event: pick one instead of joining the waitlist.",
      );
    }
    const entry: WaitlistEntry = { id: db.waitlist.length + 1, eventId, owner, status: "waiting" };
    db.waitlist.push(entry);
    return HttpResponse.json(waitlistOut(entry));
  }),
  http.delete("*/api/events/:id/waitlist", ({ params, request }) => {
    const owner = caller(request);
    if (!owner) return unauthorized();
    const eventId = Number(params.id);
    const place = latestPlace(eventId, owner);
    if (place && (place.status === "waiting" || place.status === "offered")) {
      if (place.status === "offered" && place.seatId !== undefined) db.holds.delete(place.seatId);
      place.status = "left";
      settleWaitlist(eventId);
    }
    return new HttpResponse(null, { status: 204 });
  }),
  http.post("*/api/orders/:id/cancel", ({ params, request }) => {
    const owner = caller(request);
    if (!owner) return unauthorized();
    const order = db.orders.find((o) => o.id === Number(params.id) && o.owner === owner);
    if (!order) return notFound("Order");
    return cancelOrder(order, true) ?? HttpResponse.json(publicOrder(order));
  }),
  http.post("*/api/support/orders/:reference/cancel", async ({ params, request }) => {
    const who = caller(request);
    if (!who) return unauthorized();
    if (!SUPPORT_KEYS.has(who))
      return HttpResponse.json({ detail: "Support only" }, { status: 403 });
    const { reason } = (await request.json()) as { reason?: string };
    if (!reason || reason.trim().length < 3) {
      return HttpResponse.json(
        { detail: "Some of the details sent were not valid." },
        { status: 422 },
      );
    }
    const wanted = squash(decodeURIComponent(String(params.reference)));
    const order = db.orders.find((o) => squash(o.reference) === wanted);
    if (!order) return notFound("Order");
    return (
      cancelOrder(order, false) ??
      HttpResponse.json({
        ...publicOrder(order),
        buyer: { id: BUYER_IDS[order.owner] ?? 0, name: BUYER_NAMES[order.owner] ?? order.owner },
      })
    );
  }),
);

const squash = (ref: string) => ref.replace(/[\s-]/g, "").toUpperCase();

/** The support console's two lookups, with the API's rules: support staff only. */
handlers.push(
  http.get("*/api/support/orders/:reference", ({ params, request }) => {
    const who = caller(request);
    if (!who) return unauthorized();
    if (!SUPPORT_KEYS.has(who))
      return HttpResponse.json({ detail: "Support only" }, { status: 403 });
    const wanted = squash(decodeURIComponent(String(params.reference)));
    const order = db.orders.find((o) => squash(o.reference) === wanted);
    if (!order) return notFound("Order");
    return HttpResponse.json({
      ...publicOrder(order),
      buyer: { id: BUYER_IDS[order.owner] ?? 0, name: BUYER_NAMES[order.owner] ?? order.owner },
    });
  }),
  http.get("*/api/support/buyers/:id", ({ params, request }) => {
    const who = caller(request);
    if (!who) return unauthorized();
    if (!SUPPORT_KEYS.has(who))
      return HttpResponse.json({ detail: "Support only" }, { status: 403 });
    const owner = Object.keys(BUYER_IDS).find((k) => BUYER_IDS[k] === Number(params.id));
    if (!owner) return notFound("Buyer");
    const orders = db.orders.filter((o) => o.owner === owner).reverse();
    const holds = [...db.holds.entries()]
      .filter(([, h]) => h.owner === owner && h.until > Date.now())
      .map(([seatId, h]) => {
        const seat = (db.seats.get(h.eventId) ?? []).find((s) => s.id === seatId)!;
        const event = db.events.find((e) => e.id === h.eventId)!;
        return {
          event_id: h.eventId,
          event_name: event.name,
          seat_id: seatId,
          label: seat.label,
          expires_at: new Date(h.until).toISOString(),
        };
      });
    return HttpResponse.json({
      id: Number(params.id),
      name: BUYER_NAMES[owner],
      order_count: orders.length,
      orders: orders.slice(0, 20).map((o) => ({
        id: o.id,
        reference: o.reference,
        total_cents: o.total_cents,
        created_at: o.created_at,
        seat_count: o.items.length,
        product_count: (o.products ?? []).reduce((n, p) => n + p.quantity, 0),
        promo_code: o.promo_code ?? null,
        status: o.status,
      })),
      holds,
    });
  }),
);

/** Mark a seat sold behind the UI's back, as if another buyer got it first. */
export function sellBehindTheScenes(seatId: number): void {
  const seat = [...db.seats.values()].flat().find((s) => s.id === seatId);
  if (seat) seat.status = "sold";
}

/** Another buyer holds a seat, behind the UI's back. */
export function holdBehindTheScenes(seatId: number, owner = "key-user-2"): void {
  const seat = [...db.seats.values()].flat().find((s) => s.id === seatId);
  if (seat) db.holds.set(seatId, { owner, eventId: seat.eventId, until: Date.now() + HOLD_MS });
}

/** End every hold now, as if the clock had run out. */
export function expireHolds(): void {
  for (const hold of db.holds.values()) hold.until = Date.now() - 1;
}

/**
 * A promo code's discount, by the API's rules (app/shop.py): codes are
 * case-insensitive, a percentage rounds down to the cent, a fixed amount is
 * never more than what it applies to, and the minimum counts the whole order.
 * pricingCases.test.ts checks this against the API's own pricing cases.
 */
export function promoDiscount(
  rawCode: string | null | undefined,
  seatsCents: number,
  productsCents: number,
): { discount: number; code: string | null; promo: Promo | undefined } | { error: string } {
  if (!rawCode) return { discount: 0, code: null, promo: undefined };
  const code = rawCode.toUpperCase();
  const promo = db.promos.get(code);
  if (!promo) return { error: "That promo code isn't valid" };
  if (promo.expired) return { error: "That promo code has expired" };
  if (promo.max_uses !== undefined && promo.uses >= promo.max_uses) {
    return { error: "That promo code has been used up" };
  }
  const eligible = { all: seatsCents + productsCents, seats: seatsCents, products: productsCents }[
    promo.applies_to
  ];
  if (eligible === 0) {
    return {
      error: `That promo code only applies to ${promo.applies_to === "seats" ? "seats" : "add-ons and merch"}`,
    };
  }
  if (seatsCents + productsCents < (promo.min_total_cents ?? 0)) {
    return {
      error: `That promo code needs an order of at least $${((promo.min_total_cents ?? 0) / 100).toFixed(2)}`,
    };
  }
  const discount = promo.percent_off
    ? Math.floor((eligible * promo.percent_off) / 100)
    : Math.min(promo.amount_off_cents!, eligible);
  return { discount, code, promo };
}
