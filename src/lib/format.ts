import { isPlanted } from "./plantedBug";

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

/** 2500 -> "$25.00". Prices are kept in whole cents everywhere. */
export function formatCents(cents: number): string {
  return dollars.format(cents / 100);
}

/** A readable date and time. Pass timeZone to make output predictable (tests). */
export function formatDateTime(iso: string, timeZone?: string): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(new Date(iso));
}

/**
 * When an event starts, in its venue's time zone, with the zone named:
 * "Thu, Jan 14, 2027, 7:00 PM MST". A buyer in another zone sees the time on
 * the ticket, not their own clock's. An event from an API without time zones
 * is shown in the viewer's zone, still named, so the reader knows which it is.
 */
export function formatEventTime(iso: string, timeZone?: string | null): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    // Planted for the exploration benchmark (round 2); see plantedBug.ts.
    timeZone: isPlanted("venue-time") ? undefined : (timeZone ?? undefined),
    timeZoneName: "short",
  }).format(new Date(iso));
}

/** "1 seat", "3 seats". */
export function pluralize(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}
