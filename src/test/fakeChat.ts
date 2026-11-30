import type { ChatReply, Order } from "../api/client";

/**
 * A stand-in for the API's support assistant (app/chat.py in
 * api-performance-lab) for the component tests and the demo. Same help
 * articles, same answers for a buyer's own orders and for anyone else's.
 * The guardrails themselves are tested in the API.
 */
const ARTICLES = [
  {
    id: "cancel-refund",
    title: "Cancelling an order",
    body: "You can cancel an order yourself for a full refund until 24 hours before its earliest event, from My orders. An order of merch only can be cancelled at any time. The refund goes back to how you paid.",
    keywords: "cancel cancelling cancellation refund refunds money back return deadline",
  },
  {
    id: "holds",
    title: "Holding seats",
    body: "You can hold seats for 10 minutes while you decide, and renew the hold, up to 20 minutes from your first hold on that event. After that, holds for that event are paused for 10 minutes.",
    keywords: "hold holds holding reserve reserved timer minutes keep",
  },
  {
    id: "seat-limit",
    title: "How many seats you can buy",
    body: "Each buyer can have at most 10 seats for one event, counting seats bought and held.",
    keywords: "limit maximum max many seats tickets buy",
  },
  {
    id: "promo-codes",
    title: "Promo codes",
    body: "One promo code per order. Codes are not case sensitive. After 5 codes that can't be used, wait 10 minutes before trying another.",
    keywords: "promo code codes discount coupon voucher",
  },
  {
    id: "card-payment",
    title: "Paying by card",
    body: "This demo takes test cards only, such as 4242 4242 4242 4242, with any future expiry date. Never enter a real card. Only the card's brand and last 4 digits are kept.",
    keywords: "card pay payment paying credit debit visa declined charge charged",
  },
  {
    id: "shipping",
    title: "Shipping merch",
    body: "Merch is shipped to a US address you give at checkout. Tickets and add-ons such as parking aren't shipped.",
    keywords: "ship shipping shipped deliver delivery address merch poster shirt",
  },
  {
    id: "contact",
    title: "Contacting support",
    body: "Support can look up an order by its reference, such as BK-7Q4M-2X9C, which is on your order page. Include it when you contact support.",
    keywords: "contact support human agent person reference help phone email",
  },
  {
    id: "sign-in",
    title: "Signing in",
    body: "Sign in with your email and password. A session lasts 12 hours, and signing out ends it. Passwords are 12 to 128 characters.",
    keywords: "sign signin login log password account session",
  },
];

export const NOT_YOURS =
  "I can only help with your own orders, and I couldn't find that one on your account. Check the reference on your order page.";
export const OFF_TOPIC =
  "I can help with tickets, orders, payments and your account. For anything else, contact support and include your order reference.";

const REFERENCE = /\bBK-[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}\b/gi;

const money = (cents: number) =>
  `$${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;

function describe(order: Order): string {
  const parts: string[] = [];
  if (order.items.length > 0) {
    const n = order.items.length;
    parts.push(`${n} seat${n > 1 ? "s" : ""} (${order.items.map((i) => i.label).join(", ")})`);
  }
  for (const p of order.products ?? []) parts.push(`${p.name} x ${p.quantity}`);
  return `Order ${order.reference}: ${parts.join(", ") || "nothing"}, ${money(order.total_cents)}, ${order.status ?? "paid"}, placed ${order.created_at.slice(0, 10)}.`;
}

/** The buyer's orders, newest first, as the API gives them. */
export function fakeChat(message: string, orders: Order[]): ChatReply {
  const words = new Set(message.toLowerCase().match(/[a-z]+/g) ?? []);
  const sources = ARTICLES.map((a) => ({
    a,
    score: a.keywords.split(" ").filter((k) => words.has(k)).length,
  }))
    .filter((x) => x.score > 0)
    .sort((x, y) => y.score - x.score)
    .slice(0, 2)
    .map((x) => x.a);
  const out = (reply: string): ChatReply => ({
    reply,
    sources: sources.map(({ id, title }) => ({ id, title })),
    guarded: false,
  });

  const mentioned = new Set((message.match(REFERENCE) ?? []).map((r) => r.toUpperCase()));
  if (mentioned.size > 0) {
    const mine = orders.filter((o) => mentioned.has(o.reference.toUpperCase()));
    return out(mine.length > 0 ? mine.map(describe).join(" ") : NOT_YOURS);
  }
  if (/\bmy\b.*\border|\blast order\b/i.test(message)) {
    return out(
      orders.length === 0
        ? "You don't have any orders yet."
        : `Your latest orders: ${orders.slice(0, 3).map(describe).join(" ")}`,
    );
  }
  const top = sources[0];
  return out(top ? `${top.title}: ${top.body}` : OFF_TOPIC);
}
