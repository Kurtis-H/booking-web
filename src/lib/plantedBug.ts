/**
 * Deliberate, switchable bugs, used to prove that test suites and testers
 * can find them. Off in every normal build: only VITE_PLANTED_BUG turns one
 * on, and the unit tests make sure nothing else does.
 *
 * framework-showdown (github.com/Kurtis-H/framework-showdown) builds this app
 * with VITE_PLANTED_BUG=total and checks every framework's suite catches it.
 * The exploration benchmark (benchmark/README.md) plants the others, which
 * are the bugs found by hand in exploratory testing, and scores whether an
 * exploring agent finds them again. Several can be on at once, comma-separated.
 *
 * Bugs:
 *   total         - the order total counts only the first selected seat.
 *   promo-paste   - a pasted promo code keeps hidden characters and is sent
 *                   as is; the API refuses it and the buyer sees a checkout error.
 *   loose-ids     - ids in the address are read with Number(): "1e3" is event
 *                   1000, and a too-big id reads as an outage.
 *   stale-cancel  - cancelling an order already cancelled in another tab
 *                   leaves the confirm step up and the order looking active.
 *   unknown-key   - a key the API doesn't know says "Please refresh", which
 *                   can never fix it.
 *
 * Round 2, for the second exploration run (benchmark/rounds.json):
 *   seat-cap            - an 11th seat can be picked; the API refuses the order.
 *   venue-time          - event times show in the viewer's time zone, not the venue's.
 *   cancel-deadline     - the order page's free-cancellation deadline is a day late.
 *   hold-countdown      - the hold timer drops the seconds' leading zero (4:5, not 4:05).
 *   orders-oldest-first - My orders lists the oldest first, under "newest first".
 */
export type PlantedBug =
  | "total"
  | "promo-paste"
  | "loose-ids"
  | "stale-cancel"
  | "unknown-key"
  // Round 2 (benchmark/rounds.json): planted fresh, for a run whose charters
  // were written without them in mind.
  | "seat-cap"
  | "venue-time"
  | "cancel-deadline"
  | "hold-countdown"
  | "orders-oldest-first";

function plantedBug(): string | undefined {
  return import.meta.env.VITE_PLANTED_BUG || undefined;
}

export function isPlanted(bug: PlantedBug): boolean {
  const planted = plantedBug();
  return planted !== undefined && planted.split(",").some((name) => name.trim() === bug);
}
