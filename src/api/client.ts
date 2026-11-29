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
export type Product = Schemas["ProductOut"];
export type Quote = Schemas["Quote"];
export type SupportOrder = Schemas["SupportOrderOut"];
export type SupportBuyer = Schemas["SupportBuyerOut"];
/** Which features are on for the caller (GET /flags). */
export type Flags = { shop: boolean; promo_codes: boolean };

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
  apiKey?: string | null;
  signal?: AbortSignal;
  /** Overrides REQUEST_TIMEOUT_MS; for tests. */
  timeoutMs?: number;
};

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.apiKey) headers["X-API-Key"] = options.apiKey;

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
      throw await toApiError(response);
    }
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  } catch (error) {
    if (timedOut) throw new RequestTimeoutError();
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

export const api = {
  listEvents: (limit: number, offset: number, signal?: AbortSignal) =>
    request<EventPage>(`/events?limit=${limit}&offset=${offset}`, { signal }),
  getEvent: (id: number, signal?: AbortSignal) => request<EventSummary>(`/events/${id}`, { signal }),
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
  getHold: async (eventId: number, apiKey: string, signal?: AbortSignal): Promise<Hold | null> => {
    try {
      return await request<Hold>(`/events/${eventId}/hold`, { apiKey, signal });
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }
  },
  /** Hold these seats (replacing any you hold for the event) and restart the timer. */
  holdSeats: (eventId: number, seatIds: number[], apiKey: string) =>
    request<Hold>(`/events/${eventId}/hold`, { method: "PUT", body: { seat_ids: seatIds }, apiKey }),
  releaseHold: (eventId: number, apiKey: string) =>
    request<void>(`/events/${eventId}/hold`, { method: "DELETE", apiKey }),
  getStats: (id: number, signal?: AbortSignal) =>
    request<EventStats>(`/events/${id}/stats`, { signal }),
  /** Buy seats, or a whole basket (seats, products and a promo code). */
  createOrder: (basket: number[] | Basket, apiKey: string) =>
    request<Order>("/orders", {
      method: "POST",
      body: orderBody(Array.isArray(basket) ? { seatIds: basket } : basket),
      apiKey,
    }),
  /** What a basket would cost, promo code applied, without buying it. */
  quote: (basket: Basket, apiKey: string, signal?: AbortSignal) =>
    request<Quote>("/quote", { method: "POST", body: orderBody(basket), apiKey, signal }),
  eventProducts: (eventId: number, signal?: AbortSignal) =>
    request<Product[]>(`/events/${eventId}/products`, { signal }),
  merch: (signal?: AbortSignal) => request<Product[]>("/products", { signal }),
  /** Which features are on: for this buyer with a key, for any visitor without. */
  flags: (apiKey: string | null, signal?: AbortSignal) =>
    request<Flags>("/flags", { apiKey, signal }),
  listOrders: (apiKey: string, signal?: AbortSignal) =>
    request<OrderPage>("/orders?limit=50", { apiKey, signal }),
  getOrder: (id: number, apiKey: string, signal?: AbortSignal) =>
    request<Order>(`/orders/${id}`, { apiKey, signal }),
  /** Cancel your order for a full refund (until 24 hours before its first event). */
  cancelOrder: (id: number, apiKey: string) =>
    request<Order>(`/orders/${id}/cancel`, { method: "POST", apiKey }),
  /** Support staff only: cancel a buyer's order, with a reason for the audit log. */
  supportCancel: (reference: string, reason: string, apiKey: string) =>
    request<SupportOrder>(`/support/orders/${encodeURIComponent(reference)}/cancel`, {
      method: "POST",
      body: { reason },
      apiKey,
    }),
  /** Support staff only: any buyer's order, by the reference on their receipt. */
  supportOrder: (reference: string, apiKey: string, signal?: AbortSignal) =>
    request<SupportOrder>(`/support/orders/${encodeURIComponent(reference)}`, { apiKey, signal }),
  /** Support staff only: a buyer's recent orders and the seats they hold now. */
  supportBuyer: (buyerId: number, apiKey: string, signal?: AbortSignal) =>
    request<SupportBuyer>(`/support/buyers/${buyerId}`, { apiKey, signal }),
};
