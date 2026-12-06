import { dateParts } from "../lib/eventStyle";

/** A ticket-stub date: month over day. Decorative; the full date is always written out nearby. */
export function DateBadge({ iso, timeZone }: { iso: string; timeZone?: string | null }) {
  // In the venue's zone: a 9 PM show in Utah is still on the 14th in New York's 11 PM.
  const { month, day } = dateParts(iso, timeZone ?? undefined);
  return (
    <span className="date-badge" aria-hidden="true">
      <span className="date-month">{month}</span>
      <span className="date-day">{day}</span>
    </span>
  );
}
