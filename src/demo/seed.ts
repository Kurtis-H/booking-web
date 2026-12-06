import { cancelBy, db, referenceFor, resetDb, setFlag } from "../test/fakeApi";

/**
 * Sample data for the clickable demo: real-looking events in sectioned
 * venues, a few seats already sold or held, and a past order so the support
 * console has something to find. Same rules as the component tests' fake
 * API, which the demo runs on.
 */
const EVENTS = [
  ["Jazz at the Grand", "The Grand Theater"],
  ["Spring Symphony", "Riverside Hall"],
  ["Comedy Night", "The Blue Room"],
  ["Indie Showcase", "Civic Arena"],
  ["Film Score Live", "The Grand Theater"],
  ["Acoustic Sessions", "The Blue Room"],
  ["Ballet Gala", "Riverside Hall"],
  ["Late Night Blues", "The Blue Room"],
] as const;

const LAYOUT = [
  { section: "Orchestra", rows: 3, perRow: 14, price: 9000 },
  { section: "Mezzanine", rows: 2, perRow: 12, price: 6500 },
  { section: "Balcony", rows: 2, perRow: 10, price: 4000 },
];
const ROW_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const DAY = 24 * 60 * 60 * 1000;

/** Same seats sold on every load, so the demo looks the same each time. */
const isSold = (eventId: number, n: number) => (n * 7 + eventId * 13) % 9 === 0;

export function seedDemo(now = Date.now()): void {
  resetDb({ events: EVENTS.length, seatsPerEvent: 0 });
  // The demo shows checkout as it will be: paying by (test) card.
  setFlag("card_checkout", true);
  // Starting a week out, every four days, at 02:00 UTC: an evening show
  // across the US (9 PM Eastern, 7 PM Mountain, 6 PM Pacific).
  const first = Math.floor(now / DAY) * DAY + 8 * DAY + 2 * 60 * 60 * 1000;
  db.events = EVENTS.map(([name, venue], i) => ({
    id: i + 1,
    name,
    venue,
    starts_at: new Date(first + i * 4 * DAY).toISOString(),
    time_zone: "America/Denver",
  }));

  let seatId = 1;
  for (const event of db.events) {
    const seats = [];
    let letter = 0;
    for (const { section, rows, perRow, price } of LAYOUT) {
      for (let r = 0; r < rows; r++) {
        const row = ROW_LETTERS[letter++]!;
        for (let n = 1; n <= perRow; n++) {
          seats.push({
            id: seatId,
            eventId: event.id,
            label: `${row}-${n}`,
            price_cents: price,
            // Event 4 is sold out, to show what that looks like.
            status: event.id === 4 || isSold(event.id, seatId) ? "sold" : "available",
            section,
            row,
            number: n,
          });
          seatId++;
        }
      }
    }
    db.seats.set(event.id, seats);
  }

  // Another buyer is holding two seats of the first event right now.
  const held = (db.seats.get(1) ?? []).filter((s) => s.status === "available").slice(20, 22);
  for (const seat of held) {
    db.holds.set(seat.id, { owner: "key-user-2", eventId: 1, until: now + 8 * 60 * 1000 });
  }

  // A past order by another buyer, for the support console.
  const bought = (db.seats.get(3) ?? []).filter((s) => s.status === "available").slice(0, 2);
  for (const seat of bought) seat.status = "sold";
  const parking = db.products.find((p) => p.event_id === 3 && p.category === "parking")!;
  const subtotal = bought.reduce((sum, s) => sum + s.price_cents, 0) + parking.price_cents;
  const discount = Math.floor(subtotal / 10);
  db.orders.push({
    id: 1,
    reference: referenceFor(1),
    owner: "key-user-2",
    total_cents: subtotal - discount,
    discount_cents: discount,
    promo_code: "WELCOME10",
    created_at: new Date(now - 2 * DAY).toISOString(),
    items: bought.map((s) => ({ seat_id: s.id, label: s.label, price_cents: s.price_cents })),
    products: [
      { product_id: parking.id, name: parking.name, quantity: 1, price_cents: parking.price_cents },
    ],
    status: "paid",
    cancel_by: cancelBy([3]),
    cancelled_at: null,
    refund_cents: 0,
  });
}
