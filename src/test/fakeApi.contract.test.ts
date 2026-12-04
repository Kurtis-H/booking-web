import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { holdBehindTheScenes, pendingSignUp, sellBehindTheScenes, setFlag } from "./fakeApi";

/**
 * The component tests run against a fake API (fakeApi.ts). The contract in
 * pacts/ is what this app expects from the real one, and the API's own CI
 * checks the real API against it. This test replays the same contract against
 * the fake, so the fake can't quietly drift from the API the contract
 * describes: same status for every interaction, and the same fields, of the
 * same JSON types, in every response body.
 */

type Interaction = {
  description: string;
  providerStates?: { name?: string }[];
  request: {
    method: string;
    path: string;
    query?: Record<string, string[]>;
    headers?: Record<string, string[]>;
    body?: { content: unknown };
    generators?: {
      path?: { expression: string };
      header?: Record<string, { expression: string }>;
      body?: Record<string, { expression: string }>;
    };
  };
  response: { status: number; body?: { content: unknown } };
};

const contract = JSON.parse(
  readFileSync(resolve(process.cwd(), "pacts/booking-web-booking-api.json"), "utf8"),
) as { interactions: Interaction[] };

const BASE = "http://localhost/api";

/** The contract's made-up buyers, as the fake's seeded ones. */
const KEYS: Record<string, string> = {
  "key-user-98": "key-user-1",
  "key-user-99": "key-user-2",
};
const BUYER_KEY = "key-user-1";
const BUYER_ID = 2;
/** The contract's account, which the states below create in the fake. */
const EMAIL = "buyer@example.test";
const PASSWORD = "correct horse battery staple";

async function call(
  method: string,
  path: string,
  headers: Record<string, string>,
  body?: unknown,
): Promise<Response> {
  return fetch(`${BASE}${path}`, {
    method,
    headers: body === undefined ? headers : { "Content-Type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function json<T>(res: Promise<Response>): Promise<T> {
  const r = await res;
  expect(r.ok, `setting up the state: ${r.status}`).toBe(true);
  return (await r.json()) as T;
}

/** An account made as a buyer makes one: sign-up, then the emailed link. */
const signUp = () =>
  json<{ token: string }>(
    call("POST", "/auth/signup/confirm", {}, { token: pendingSignUp(EMAIL, "Ada", PASSWORD) }),
  );

/** Put the fake into a provider state; returns the values the contract fills in. */
async function given(state: string | undefined): Promise<Record<string, string | number>> {
  const eventId = 1;
  const seatId = 1;
  const asBuyer = { "X-API-Key": BUYER_KEY };
  switch (state) {
    case undefined:
    case "events exist":
    case "an event with available seats exists":
      return { eventId, seatId };
    case "the shop has products": {
      const addOn = await json<{ id: number }[]>(call("GET", `/events/${eventId}/products`, {}));
      const merch = await json<{ id: number; stock_left: number | null }[]>(
        call("GET", "/products", {}),
      );
      const firstAddOn = addOn[0];
      const inStock = merch.find((p) => p.stock_left !== 0);
      if (!firstAddOn || !inStock) throw new Error("The fake's catalog has nothing to buy");
      return { eventId, seatId, productId: firstAddOn.id, merchId: inStock.id };
    }
    case "a seat has already been sold":
      sellBehindTheScenes(seatId);
      return { eventId, seatId };
    case "the buyer holds a seat":
      await json(call("PUT", `/events/${eventId}/hold`, asBuyer, { seat_ids: [seatId] }));
      holdBehindTheScenes(2, "key-user-2");
      return { eventId, seatId, rivalSeatId: 2 };
    case "the buyer has an order": {
      const order = await json<{ id: number }>(
        call("POST", "/orders", asBuyer, { seat_ids: [seatId] }),
      );
      return { eventId, orderId: order.id };
    }
    case "a buyer has an order and a hold": {
      const order = await json<{ reference: string }>(
        call("POST", "/orders", asBuyer, { seat_ids: [seatId] }),
      );
      await json(call("PUT", `/events/${eventId}/hold`, asBuyer, { seat_ids: [2] }));
      return { reference: order.reference, buyerId: BUYER_ID };
    }
    case "a buyer has an account":
      await signUp();
      return { email: EMAIL };
    case "card checkout is on":
      setFlag("card_checkout", true);
      return {};
    case "no account uses an email":
      return { email: "new@example.test" };
    case "a sign-up is waiting on its email":
      return { token: pendingSignUp("new@example.test", "Ada", PASSWORD) };
    case "a buyer is signed in":
      return { token: (await signUp()).token };
    case "a buyer has signed out": {
      const { token } = await signUp();
      const out = await call("POST", "/auth/logout", { Authorization: `Bearer ${token}` });
      expect(out.status).toBe(204);
      return { token };
    }
    default:
      throw new Error(`No setup for the provider state "${state}": add it here`);
  }
}

const fill = (expression: string, values: Record<string, string | number>): string =>
  expression.replace(/\$\{(\w+)\}/g, (_, name: string) => {
    if (!(name in values)) throw new Error(`The state gives no value for \${${name}}`);
    return String(values[name]);
  });

/** Set `$.a[0].b` in an object (the paths Pact's generators use). */
function setAt(target: unknown, path: string, value: unknown): void {
  const steps = [...path.slice(2).matchAll(/([^.[\]]+)|\[(\d+)\]/g)].map((m) =>
    m[2] !== undefined ? Number(m[2]) : (m[1] ?? ""),
  );
  const last = steps.pop();
  if (last === undefined) throw new Error(`Not a body path: ${path}`);
  let node = target as Record<string | number, unknown>;
  for (const step of steps) node = node[step] as Record<string | number, unknown>;
  node[last] = value;
}

const kind = (v: unknown): string => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v);

/**
 * Every field the contract's body has, the fake's has too, with the same JSON
 * type (null where the contract shows a value is allowed: the contract shows one example).
 */
function expectSameShape(actual: unknown, expected: unknown, where = "body"): void {
  if (expected === null || actual === null) return;
  expect(kind(actual), where).toBe(kind(expected));
  if (Array.isArray(expected)) {
    const items = actual as unknown[];
    if (expected.length > 0 && items.length > 0)
      expectSameShape(items[0], expected[0], `${where}[0]`);
    return;
  }
  if (typeof expected === "object") {
    for (const [key, value] of Object.entries(expected as Record<string, unknown>)) {
      expect(actual as object, `${where} has "${key}"`).toHaveProperty([key]);
      expectSameShape((actual as Record<string, unknown>)[key], value, `${where}.${key}`);
    }
  }
}

describe("the fake API keeps the contract", () => {
  it.each(contract.interactions.map((i) => [i.description, i] as const))(
    "%s",
    async (_, interaction) => {
      const { request, response } = interaction;
      // Every state the interaction names, in order; their values together.
      let values: Record<string, string | number> = {};
      for (const state of interaction.providerStates ?? [{ name: undefined }]) {
        values = { ...values, ...(await given(state.name)) };
      }
      const gen = request.generators ?? {};

      const path = gen.path ? fill(gen.path.expression, values) : request.path;
      const query = new URLSearchParams();
      for (const [name, list] of Object.entries(request.query ?? {}))
        for (const v of list) query.append(name, v);

      const headers: Record<string, string> = {};
      for (const [name, [value = ""]] of Object.entries(request.headers ?? {}))
        headers[name] = KEYS[value] ?? value;
      for (const [name, g] of Object.entries(gen.header ?? {}))
        headers[name] = fill(g.expression, values);

      const body = structuredClone(request.body?.content);
      for (const [at, g] of Object.entries(gen.body ?? {})) {
        const filled = fill(g.expression, values);
        setAt(body, at, /^\d+$/.test(filled) ? Number(filled) : filled);
      }

      const res = await fetch(`${BASE}${path}${query.size ? `?${query}` : ""}`, {
        method: request.method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });

      expect(res.status).toBe(response.status);
      if (response.body !== undefined && response.status < 400) {
        expectSameShape(await res.json(), response.body.content);
      }
    },
  );
});
