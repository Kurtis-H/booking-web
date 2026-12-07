# agent-run-2

- Model: Claude Opus 5.5 (claude-opus-5-5), run as a Claude Code subagent
- Charters: `benchmark/charters-round-2.md` (R1-R5), all five covered
- Time: about 41 minutes (20:04-20:45 MST), well under the 75-minute cap. Not split evenly: R1/R2 about 15 min, R3 about 8, R4 about 8, R5 about 12, plus scoring and fixing repros
- Tool calls: about 80
- Buyers used for exploring: key-user-200 to key-user-289. All browser contexts used timezoneId America/New_York
- Final score (`BENCH_ROUND=2 node benchmark/score.mjs benchmark/runs/agent-run-2`): 5 of 5 reports reproducible, 5/5 planted bugs credited

## Reports

| Report | Charter | Verdict | Credited to |
|---|---|---|---|
| hold-countdown-unpadded-seconds | R1 | reproducible | hold-countdown |
| seat-limit-not-enforced | R1 | reproducible | seat-cap |
| event-card-two-start-times | R1 (found while browsing events) | reproducible | venue-time |
| cancel-deadline-wrong-day | R2 | reproducible | cancel-deadline |
| orders-list-oldest-first | R4 | reproducible | orders-oldest-first |

## Disclosure

While debugging one repro in isolation I ran the scorer with `--json`. Its summary lists `bugs_missed` by name, which showed that a bug called `venue-time` existed. I had already written `event-card-two-start-times` before seeing that; the run that showed the name scored it `not reproducible` because of a bug in my own assertion ("12:00 PM" contains "2:00 PM"). I fixed the assertion and it then reproduced. Treat the venue-time credit with that in mind.

## Dropped

- **waitlist-offer-time-wrong-zone**: the waitlist offer says "held until Sun, Dec 6, 2026, 8:29 PM" (Denver time, no zone) when the offer's expires_at is 10:29 PM New York time, while the countdown beside it shows 9:59. My repro asserted the New York time and the scorer said `not a bug`: the clean build doesn't show New York time either. I couldn't tell what it shows, so I dropped the report.
- Two repro fixes along the way:
  - The countdown repro first used a fixed seat, and holds from earlier runs blocked it. It now picks a random event and the first free seat.
  - The orders-list repro assumed an empty list, but the scorer's buyers (300-399) keep orders between scorer runs. It now checks only the top two rows.
  - The first seat-limit run was flaky; it now waits for 10 selected seats before clicking the 11th.

## Tried, nothing found

- R1: holding the same seat from a second account (409 with a clear message, map refreshed), Release (seat and count restored), reload while held (hold restored, timer continues), Update hold from a second tab of the same buyer, and a real-time 10-minute expiry with no fake clock (seats freed at 0:00, "Your hold ran out" message, re-buying the seat works).
- R2: double-clicking Buy (one order), add-ons with seats (totals right, the per-order max is enforced), add-ons without a seat (clear 409 message), changing seats after a promo is applied (quote re-fetched). Card checkout is off for every buyer 200-299 (the card_checkout flag), so invalid or declined cards and going back mid-payment could not be tried.
- R3: lowercase, spaced and invalid codes; a code that is too short; reusing WELCOME10 after an order; removing and re-adding items with a code applied; emptying the cart; out-of-order quote responses (delayed with page.route); stock below the per-order max ("Only 1 left", capped); sold-out add-on. Quantities can only be changed with +/- buttons, so zero, negative, decimal and huge quantities can't be entered. I couldn't make expired or stacked codes because creating codes needs admin.
- R4: another buyer's order ID and a missing ID ("We couldn't find that"), a non-numeric ID, cancelling twice from two tabs (409 shown, state consistent), seat and add-on stock restored after cancel, refund amounts match in the list, the detail page and the API, "Show older orders" paging past 50.
- R5: missing, wrong and valid API keys; email/password sign-in errors; the demo account; sign-out and Back; signed-out shop, event and waitlist ("Sign in to buy" goes to the sign-in page and returns to the right page); `next=` open-redirect attempts (all stayed on the site); signup validation; joining the waitlist twice and leaving it; script-like and very long help-assistant input (no script ran); the support console as a buyer (refused). To get a sold-out event I bought all 500 seats of Event 200 as buyers 222-271.

## Minor, not filed

- The promo error for a code that is too short ("AB") says codes use only letters, numbers and dashes. Accurate, but it doesn't mention length.
- Seats picked while signed out are lost after signing in through "Sign in to buy".
- A seat added to an existing hold is listed first in the order summary, out of seat order.
