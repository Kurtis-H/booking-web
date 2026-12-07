import type { components } from "./schema";

type Schemas = components["schemas"];
export type EventSummary = Schemas["EventOut"];
export type EventPage = Schemas["EventPage"];
export type Seat = Schemas["SeatOut"];
export type SeatPage = Schemas["SeatPage"];
export type EventStats = Schemas["EventStats"];
export type Order = Schemas["OrderOut"];
export type OrderPage = Schemas["OrderPage"];
export type Hold = Schemas["HoldOut"];
export type WaitlistPlace = Schemas["WaitlistOut"];
export type Product = Schemas["ProductOut"];
export type Quote = Schemas["Quote"];
export type SupportOrder = Schemas["SupportOrderOut"];
export type SupportBuyer = Schemas["SupportBuyerOut"];
export type Account = Schemas["AccountOut"];
export type Session = Schemas["SessionOut"];
export type SignupStarted = Schemas["SignupOut"];
/** A card to pay with. Test cards only; only its brand and last four are ever kept. */
export type Card = Schemas["CardIn"];
export type ShippingAddress = Schemas["ShippingAddressIn"];
/** The support assistant's reply, already checked by the API's guardrails. */
export type ChatReply = Schemas["ChatOut"];
/**
 * Who is calling: a session from signing in with an email and password, or an
 * API key. Keys are for test tools and scripts; people sign in.
 */
/** Orders per page in My orders: the API's maximum page is larger. */
export const ORDERS_PER_PAGE = 50;

export type AuthCredential = { token: string } | { apiKey: string };

/** Signed-in sessions whose token the API refused (it ended or expired). */
const sessionEndedListeners = new Set<() => void>();
export function onSessionEnded(listener: () => void): () => void {
  sessionEndedListeners.add(listener);
  return () => sessionEndedListeners.delete(listener);
}

/** Which features are on for the caller (GET /flags). */
export type Flags = { shop: boolean; promo_codes: boolean; card_checkout: boolean };

/** How an order is paid, when card checkout is on: a card, and an address for merch. */
export type Payment = { card: Card; shipTo?: ShippingAddress };

/** What to buy: seats, products, a promo code. Empty parts are left out of the request. */
export type Basket = {
  seatIds: number[];
  products?: { product_id: number; quantity: number }[];
  promoCode?: string | null;
};

function orderBody({ seatIds, products = [], promoCode }: Basket) {
  return {
    ...(seatIds.length > 0 ? { seat_ids: seatIds } : {}),
    ...(products.length > 0 ? { products } : {}),
    ...(promoCode ? { promo_code: promoCode } : {}),
  };
}

/** An error response from the booking API, with the parts the UI needs. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * How long a request may take before the app gives up on it, so a silent
 * API shows an error instead of loading forever (resilience-lab RL-04).
 */
export const REQUEST_TIMEOUT_MS = 10_000;

/**
 * The connection failed (offline, dropped, refused) before an answer arrived.
 * The request may still have reached the API: for an order, the outcome is unknown.
 */
export class NetworkError extends Error {
  constructor() {
    super("The connection to the booking service was lost.");
    this.name = "NetworkError";
  }
}

/** The API didn't answer in time. For an order, the outcome is unknown. */
export class RequestTimeoutError extends Error {
  constructor() {
    super("The booking service took too long to answer.");
    this.name = "RequestTimeoutError";
  }
}

/** Read per request, so the contract tests can point it at Pact's mock server. */
const base = (): string => import.meta.env.VITE_API_BASE ?? "/api";

type RequestOptions = {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: unknown;
  credential?: AuthCredential | null;
  signal?: AbortSignal;
  /** Overrides REQUEST_TIMEOUT_MS; for tests. */
  timeoutMs?: number;
  /**
   * The request is the sign-out itself: a 401 then means the session was
   * already gone, which isn't news to someone signing out.
   */
  signingOut?: boolean;
  /** Called with the response headers of a successful request, for paging. */
  onHeaders?: (headers: Headers) => void;
  /** Marks retries of one order as the same order (docs: api-performance-lab/docs/idempotency.md). */
  idempotencyKey?: string;
};

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  const credential = options.credential;
  if (credential && "token" in credential) headers.Authorization = `Bearer ${credential.token}`;
  else if (credential) headers["X-API-Key"] = credential.apiKey;
  if (options.idempotencyKey) headers["Idempotency-Key"] = options.idempotencyKey;

  const url = new URL(base() + path, window.location.origin);

  // One signal for both reasons to stop: the caller's (a page that's gone)
  // and the time limit, which covers reading the body as well.
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, options.timeoutMs ?? REQUEST_TIMEOUT_MS);
  const forwardAbort = () => controller.abort(options.signal?.reason);
  if (options.signal?.aborted) forwardAbort();
  options.signal?.addEventListener("abort", forwardAbort, { once: true });

  try {
    const response = await fetch(url, {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal,
    });
    if (!response.ok) {
      if (response.status === 401 && credential && "token" in credential && !options.signingOut) {
        sessionEndedListeners.forEach((listener) => listener());
      }
      throw await toApiError(response);
    }
    options.onHeaders?.(response.headers);
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  } catch (error) {
    if (timedOut) throw new RequestTimeoutError();
    // fetch rejects with a TypeError when the network fails; an abort is the caller's.
    if (error instanceof TypeError) throw new NetworkError();
    throw error;
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", forwardAbort);
  }
}

async function toApiError(response: Response): Promise<ApiError> {
  let message = response.statusText || `Request failed (${response.status})`;
  try {
    const body = (await response.json()) as { detail?: unknown };
    if (typeof body.detail === "string") message = body.detail;
    else if (Array.isArray(body.detail)) message = "Some of the details sent were not valid.";
  } catch {
    // Not JSON; keep the status text.
  }
  const retryAfter = Number(response.headers.get("Retry-After"));
  return new ApiError(response.status, message, retryAfter > 0 ? retryAfter : undefined);
}

/** How many times to ask again while an earlier try of the same order is still being placed. */
export const STILL_PLACING_TRIES = 4;

/** The API is still placing an earlier try of this order (same idempotency key). */
export function isStillBeingPlaced(error: ApiError): boolean {
  return error.status === 409 && error.message.includes("still being placed");
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const MERCH_PAGE = 100;
/** A guard against a server that keeps sending "next": 100 pages is 10,000 items. */
export const MAX_MERCH_PAGES = 100;

/**
 * The `after` cursor from a `Link: </products?limit=100&after=42>; rel="next"`
 * header, or null on the last page. Only the cursor is taken: the app builds
 * the next URL itself rather than following a URL from a response. A cursor
 * that doesn't move forward also ends paging, so a bad server can't loop us.
 */
export function nextMerchCursor(link: string | null, current: number): number | null {
  const next = link?.split(",").find((part) => /;\s*rel="?next"?/.test(part));
  const after = Number(next?.match(/[?&]after=(\d+)/)?.[1]);
  return Number.isSafeInteger(after) && after > current ? after : null;
}

export const api = {
  /** Sign in with an email and password; starts a session. */
  login: (email: string, password: string) =>
    request<Session>("/auth/login", { method: "POST", body: { email, password } }),
  /**
   * Start a sign-up. The API answers the same whether or not the email has an
   * account; the account is made when the emailed link is used.
   */
  signUp: (name: string, email: string, password: string) =>
    request<SignupStarted>("/auth/signup", { method: "POST", body: { name, email, password } }),
  /** Finish a sign-up with the token from its email; signs in to the new account. */
  confirmSignUp: (token: string) =>
    request<Session>("/auth/signup/confirm", { method: "POST", body: { token } }),
  /** End the session on the server, so the token stops working everywhere. */
  logout: (token: string) =>
    request<void>("/auth/logout", { method: "POST", credential: { token }, signingOut: true }),
  me: (credential: AuthCredential, signal?: AbortSignal) =>
    request<Account>("/auth/me", { credential, signal }),
  listEvents: (limit: number, offset: number, signal?: AbortSignal) =>
    request<EventPage>(`/events?limit=${limit}&offset=${offset}`, { signal }),
  getEvent: (id: number, signal?: AbortSignal) =>
    request<EventSummary>(`/events/${id}`, { signal }),
  /** Available seats by default; "sold" lists the taken ones, so the map can show them. */
  listSeats: (
    id: number,
    limit: number,
    offset: number,
    signal?: AbortSignal,
    status: "available" | "held" | "sold" = "available",
  ) =>
    request<SeatPage>(
      `/events/${id}/seats?limit=${limit}&offset=${offset}${status === "available" ? "" : `&status=${status}`}`,
      { signal },
    ),
  /** Your hold on this event's seats, or null if you hold none. */
  getHold: async (
    eventId: number,
    credential: AuthCredential,
    signal?: AbortSignal,
  ): Promise<Hold | null> => {
    try {
      return await request<Hold>(`/events/${eventId}/hold`, { credential, signal });
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }
  },
  /** Hold these seats (replacing any you hold for the event) and restart the timer. */
  holdSeats: (eventId: number, seatIds: number[], credential: AuthCredential) =>
    request<Hold>(`/events/${eventId}/hold`, {
      method: "PUT",
      body: { seat_ids: seatIds },
      credential,
    }),
  releaseHold: (eventId: number, credential: AuthCredential) =>
    request<void>(`/events/${eventId}/hold`, { method: "DELETE", credential }),
  /** Your place on this event's waitlist, or null if you never joined. */
  getWaitlist: async (
    eventId: number,
    credential: AuthCredential,
    signal?: AbortSignal,
  ): Promise<WaitlistPlace | null> => {
    try {
      return await request<WaitlistPlace>(`/events/${eventId}/waitlist`, { credential, signal });
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }
  },
  /** Join the waitlist of a sold-out event. Joining again keeps your place. */
  joinWaitlist: (eventId: number, credential: AuthCredential) =>
    request<WaitlistPlace>(`/events/${eventId}/waitlist`, { method: "PUT", credential }),
  /** Leave the waitlist, or turn down an offer, which goes to the next buyer. */
  leaveWaitlist: (eventId: number, credential: AuthCredential) =>
    request<void>(`/events/${eventId}/waitlist`, { method: "DELETE", credential }),
  getStats: (id: number, signal?: AbortSignal) =>
    request<EventStats>(`/events/${id}/stats`, { signal }),
  /**
   * Buy seats, or a whole basket (seats, products and a promo code), paid by
   * card when card checkout is on. The card goes in this request only: it's
   * kept out of the basket, so it never reaches a quote or the query cache.
   *
   * With an idempotency key (see useCheckoutKey), a retry of the same checkout
   * can't place a second order. If the first try is still being placed, this
   * waits as the API asks and tries again, a few times, before giving up.
   */
  createOrder: async (
    basket: number[] | Basket,
    credential: AuthCredential,
    payment?: Payment,
    idempotencyKey?: string,
  ): Promise<Order> => {
    const options: RequestOptions = {
      method: "POST",
      body: {
        ...orderBody(Array.isArray(basket) ? { seatIds: basket } : basket),
        ...(payment ? { payment: payment.card } : {}),
        ...(payment?.shipTo ? { shipping_address: payment.shipTo } : {}),
      },
      credential,
      idempotencyKey,
    };
    for (let attempt = 1; ; attempt++) {
      try {
        return await request<Order>("/orders", options);
      } catch (error) {
        const stillPlacing =
          idempotencyKey !== undefined &&
          error instanceof ApiError &&
          isStillBeingPlaced(error) &&
          attempt < STILL_PLACING_TRIES;
        if (!stillPlacing) throw error;
        await sleep(Math.min(error.retryAfterSeconds ?? 1, 5) * 1000);
      }
    }
  },
  /** What a basket would cost, promo code applied, without buying it. */
  quote: (basket: Basket, credential: AuthCredential, signal?: AbortSignal) =>
    request<Quote>("/quote", { method: "POST", body: orderBody(basket), credential, signal }),
  eventProducts: (eventId: number, signal?: AbortSignal) =>
    request<Product[]>(`/events/${eventId}/products`, { signal }),
  /** All merch, following the API's pages (see nextMerchCursor). */
  merch: async (signal?: AbortSignal): Promise<Product[]> => {
    const items: Product[] = [];
    let after: number | null = 0;
    for (let page = 0; after !== null; page++) {
      if (page >= MAX_MERCH_PAGES)
        throw new Error("The shop has more merch than this app can show.");
      let link: string | null = null;
      items.push(
        ...(await request<Product[]>(`/products?limit=${MERCH_PAGE}&after=${after}`, {
          signal,
          onHeaders: (headers) => (link = headers.get("Link")),
        })),
      );
      after = nextMerchCursor(link, after);
    }
    return items;
  },
  /** Which features are on: for this buyer with a key, for any visitor without. */
  flags: (credential: AuthCredential | null, signal?: AbortSignal) =>
    request<Flags>("/flags", { credential, signal }),
  /** Your orders, newest first, ORDERS_PER_PAGE at a time from offset. */
  listOrders: (credential: AuthCredential, signal?: AbortSignal, offset = 0) =>
    request<OrderPage>(`/orders?limit=${ORDERS_PER_PAGE}&offset=${offset}`, { credential, signal }),
  getOrder: (id: number, credential: AuthCredential, signal?: AbortSignal) =>
    request<Order>(`/orders/${id}`, { credential, signal }),
  /** Cancel your order for a full refund (until 24 hours before its first event). */
  cancelOrder: (id: number, credential: AuthCredential) =>
    request<Order>(`/orders/${id}/cancel`, { method: "POST", credential }),
  /** Support staff only: cancel a buyer's order, with a reason for the audit log. */
  supportCancel: (reference: string, reason: string, credential: AuthCredential) =>
    request<SupportOrder>(`/support/orders/${encodeURIComponent(reference)}/cancel`, {
      method: "POST",
      body: { reason },
      credential,
    }),
  /** Support staff only: any buyer's order, by the reference on their receipt. */
  supportOrder: (reference: string, credential: AuthCredential, signal?: AbortSignal) =>
    request<SupportOrder>(`/support/orders/${encodeURIComponent(reference)}`, {
      credential,
      signal,
    }),
  /** Support staff only: a buyer's recent orders and the seats they hold now. */
  supportBuyer: (buyerId: number, credential: AuthCredential, signal?: AbortSignal) =>
    request<SupportBuyer>(`/support/buyers/${buyerId}`, { credential, signal }),
  /** Ask the support assistant; it answers from the help center and your own orders. */
  chat: (message: string, credential: AuthCredential) =>
    request<ChatReply>("/chat", { method: "POST", body: { message }, credential }),
};
