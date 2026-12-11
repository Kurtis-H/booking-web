# booking-web

[![CI](https://github.com/Kurtis-H/booking-web/actions/workflows/ci.yml/badge.svg)](https://github.com/Kurtis-H/booking-web/actions/workflows/ci.yml)
[![CodeQL](https://github.com/Kurtis-H/booking-web/actions/workflows/codeql.yml/badge.svg)](https://github.com/Kurtis-H/booking-web/actions/workflows/codeql.yml)

A React and TypeScript web app for buying event seats. It is the front end for the booking API in [api-performance-lab](https://github.com/Kurtis-H/api-performance-lab), and the web target for the Playwright and Cypress side of my test framework comparison.

**Try it: [kurtis-h.github.io/booking-web](https://kurtis-h.github.io/booking-web/).** The demo runs entirely in your browser with sample data, so there's nothing to install and nothing to break. Sign in with the demo account to buy seats, create an account of your own, or sign in with the support account to look up orders. Reloading starts over.

| Browse events | Pick seats | Confirmation |
|---|---|---|
| ![Event list](docs/events.png) | ![Theater seat map with Orchestra, Mezzanine and Balcony sections, three seats selected](docs/seat-map.png) | ![Order confirmed](docs/confirmation.png) |

## What it does

* **Sign in with an email and password**, or create an account (name, email, a password of at least 12 characters). Sign-up sends a confirmation link, and the account is made when the link is opened; the page says "Check your email" whether or not the email already has an account, so it can't be used to find out who has one (pentest BP-13). In the demo, the email shows on the page. A wrong email and a wrong password get the same message, and too many attempts say when to try again. The session lives in this tab only, and signing out ends it on the server too, so a copy of the token stops working. If the session ends elsewhere (it expires, or the password is changed), the app sends you to sign in and says why. Testers can still sign in with an API key.
* Browse upcoming events, a page at a time, with how many seats are left.
* Hold your seats for 10 minutes while you decide. A countdown shows the time left, the hold survives a reload, and you can release it at any time. Seats someone else holds are shown in place, hatched with a dashed outline, and can't be picked. When a hold runs out, the page says so and the seats go back on sale.
* Add parking, drink vouchers or a program to your seats, and buy merch from the Shop with no ticket needed. Steppers show what's left and stop at each item's limit. A promo code (behind "Add a promo code", since most buyers don't have one) is priced by the API before you pay, and an order shows its items and discount.
* Venues are laid out in sections (Orchestra, Mezzanine, Balcony), each a price tier with its own color and price. Rows stay on one line and are centered, so the map tapers like a real theater; on a phone a wide section scrolls sideways. A plain block of seats has no section heading.
* Pick up to 10 seats on a seat map and see the running total. Sold seats stay on the map as darker seats marked with an ✕ (not just a different color) and can't be picked, so rows keep their shape; a key shows available, selected and sold.
* Buy them and get a ticket-style confirmation with the event, seats and total; see your past orders. Each order shows a reference such as `BK-7Q4M-2X9C` to quote to support.
* **Waitlist** for a sold-out event: join the line and see your place. When a seat comes back (a cancellation, or a hold that runs out), the API holds it for whoever is first in line, so it appears already selected with the usual countdown and is bought with the usual Buy. You can turn it down, and it goes to the next person. The page checks for an offer every 15 seconds while you wait ([api-performance-lab docs/waitlist.md](https://github.com/Kurtis-H/api-performance-lab/blob/main/docs/waitlist.md)).
* **Cancel an order** for a full refund, until 24 hours before its first event (merch has no deadline). The order page shows the deadline, and a confirm step says what happens (the refund, seats back on sale, can't be undone) before anything changes. Cancelled orders are marked in My orders. After the deadline, the page says to contact support and quote the reference.
* **Pay by card**, when the API's `card_checkout` flag is on: test cards only (such as 4242 4242 4242 4242, from a fake processor), with a US shipping address when the order has merch. A declined card, a wrong security code or an expired card each get their own message, the card number is never repeated back, and too many refused cards say when to try again. Orders show the card's brand and last 4 digits and where the merch is going.
* **Help chat** (`/help`, linked in the footer): ask the API's support assistant about holds, refunds, payments or your own orders. Each answer names the help articles it drew on, and the assistant won't describe anyone else's order.
* **Support console** (`/support`, linked in the footer) for support staff: find any buyer's order by its reference, typed in any case and with or without dashes, then see that buyer's other orders (with their status) and the seats they hold right now. Support can cancel an order for a buyer, with a reason that goes in the API's audit log, including after the deadline as a goodwill exception. Buyers who open it are told it's for staff, and the page says that every lookup is recorded. Sign in as `support@example.test` to try it.
* **Feature flags:** when the API switches off the shop or promo codes, or rolls them out to some buyers, the app hides them for those who don't have them (see [Feature flags](#feature-flags)).
* On a phone, the order total and the Buy button stay pinned to the bottom of the screen while you pick seats.
* Handle the things that go wrong in real ticketing:
  * **Someone else buys your seat first (409):** explain, refresh the seat map and clear the selection.
  * **Someone else is holding a seat (409):** say that it's held rather than sold, and refresh the map.
  * **The buyer limit (409):** explain the 10-seat limit (counting seats you own and hold). Before holds, this showed "someone just took one of those seats", which sent buyers hunting for seats they could never have.
  * **Rate limited (429):** say how long to wait (from `Retry-After`) and keep the selection.
  * **Session ended (401)**, **missing event or order (404)**, **network failure**: a clear message every time, never a blank screen.
* Keyboard and screen-reader friendly: every seat is a labeled toggle button ("Seat R2-5, $30.00", `aria-pressed`), sold seats are read out as "Seat R2-6, sold", rows are grouped, errors are announced.
* Each event has its own color, used on its card, its page and its ticket. All six colors are checked for contrast on every run.

## Every screen

These are the visual regression baselines (desktop), so they always match the current build. Phone versions are in [`visual/__screenshots__/mobile`](visual/__screenshots__/mobile).

| | |
|---|---|
| **Browse events**<br>![Event list with dates and seats left](visual/__screenshots__/desktop/event-list.png) | **Pick seats**<br>![Theater seat map in sections, seats selected](visual/__screenshots__/desktop/seat-map.png) |
| **Hold seats**<br>![Seats held for you, with the countdown and Release button](visual/__screenshots__/desktop/seat-map-held.png) | **Add-ons and a promo code**<br>![Parking and drinks added to seats, with a promo code applied](visual/__screenshots__/desktop/event-with-add-ons.png) |
| **The shop**<br>![Merch in the basket, no ticket needed](visual/__screenshots__/desktop/shop.png) | **Shop switched off**<br>![The shop closed by its feature flag](visual/__screenshots__/desktop/shop-closed.png) |
| **Seat taken first**<br>![Someone else bought a seat first, with the message](visual/__screenshots__/desktop/seat-taken.png) | **Service busy**<br>![The API is unavailable, with advice to check My orders](visual/__screenshots__/desktop/service-busy.png) |
| **Sold out**<br>![An event with no seats left](visual/__screenshots__/desktop/sold-out.png) | **Loading**<br>![The loading state](visual/__screenshots__/desktop/loading.png) |
| **Confirmation**<br>![Order confirmed, with its reference](visual/__screenshots__/desktop/order-confirmation.png) | **My orders**<br>![A buyer's orders, one of them cancelled](visual/__screenshots__/desktop/my-orders.png) |
| **Cancel: confirm**<br>![The confirm step before cancelling, with the refund](visual/__screenshots__/desktop/cancel-confirm.png) | **Cancelled**<br>![A cancelled and refunded order](visual/__screenshots__/desktop/order-cancelled.png) |
| **Sign in**<br>![Sign in with an email and password](visual/__screenshots__/desktop/sign-in.png) | **Create an account**<br>![Creating an account, with the password rule broken](visual/__screenshots__/desktop/create-account.png) |
| **Support: an order**<br>![Support staff looking up an order by reference](visual/__screenshots__/desktop/support-order.png) | **Support: a buyer**<br>![A buyer's orders and holds in the support console](visual/__screenshots__/desktop/support-buyer.png) |

## How it's tested

| Layer | Tool | What it checks |
|---|---|---|
| Unit | Vitest | Seat selection rules (10-seat limit, totals, rows), money and date formatting, error messages, the API client and its 10 second time limit |
| Component | Vitest + Testing Library + MSW | Every page through the whole app, including the help chat, against an in-memory fake of the API that follows the real API's rules (401, 404, 409). A test replays the Pact contract against the fake, so the fake can't drift from the API |
| End to end | Playwright, desktop and mobile | The built app against the **real** API and Postgres: buy seats, lose a seat to another buyer, can't read someone else's order. Sign-in: sign up and confirm from the email (a real inbox, Mailpit), a taken email gets the same page, create an account and buy with it, a wrong password and an unknown email look the same, Enter submits, signing out ends the session on the server, a session ended elsewhere sends you to sign in. Help chat: answers from the help center, and nothing about another buyer's order |
| Accessibility | axe-core in Playwright, plus keyboard and focus checks | No WCAG 2.2 A/AA violations on any screen or state, in every event color; reflow at 320 px, signed in and out; a visible focus outline everywhere; a title per page; focus that follows each action; keyboard-only journeys. `prove-a11y.mjs` plants six accessibility bugs and requires each to be caught. See [ACCESSIBILITY.md](ACCESSIBILITY.md) |
| Visual regression | Playwright screenshots, desktop and mobile | 18 key screens, including the shop, add-ons with a promo code, a seat hold and the error and empty states, match their approved screenshots. A fixed fake API keeps every pixel the same between runs |
| Visual triage | Image analysis, no model | A failed screenshot is named as a color change (with a WCAG contrast check), a shift, a size change or a content change, with the evidence. Measured on 66 screenshots from six planted changes: 66 right. See [docs/visual-triage.md](docs/visual-triage.md) |
| Security headers | Playwright | CSP and framing protection are sent, and a whole purchase causes no policy violation |
| Contract | openapi-typescript | Types are generated from the API's OpenAPI spec. CI regenerates them from the live API and fails if the API has changed shape |
| Consumer contract | Pact | What this app needs from the API: 41 interactions recorded through the app's own client, including the 400, 401, 404 and 409 it handles, and sign-in, sign-up and its confirmation, sign-out and an ended session. The API's CI replays them (see below) |
| Static | TypeScript strict, ESLint (incl. jsx-a11y), Prettier, knip, CodeQL, npm audit | knip fails the build on unused files, exports and dependencies |

Unit and component tests need 80% coverage to pass (currently about 96% of lines). Tests use roles and accessible names first (`getByRole("button", { name: "Buy 2 seats" })`), and `data-testid` only for things with no natural role, like the order summary.

Each end-to-end test creates its own event through the API's admin endpoint, so tests can run in parallel and never fight over seats.

## Run it

You need Node 22 and the booking API running. From a checkout of api-performance-lab:

```bash
scripts/serve.sh   # seeds Postgres and starts the API on :8000
```

Then here:

```bash
npm ci
npm run dev                  # http://localhost:5173, /api is proxied to :8000
npm test                     # unit + component tests
npx playwright install chromium
npm run e2e                  # builds, serves on :4173 and runs Playwright
npm run api:types            # regenerate src/api/schema.d.ts from the API
```

Sign in as `user1@example.test` ... `user200@example.test` with the password `booking-demo-password`, or use the demo account button. Testers can open "Use an API key instead" and use `key-user-1` ... `key-user-200`. All of these are public test data.

## CI

Every push and pull request runs:

* **Lint, types and unit tests:** ESLint, Prettier, `tsc`, Vitest with coverage, the Pact consumer contract (and a check that the committed contract is current), build, `npm audit`
* **Contract holds against the current API:** this branch's Pact contract, verified by api-performance-lab's provider test
* **End-to-end against the real API:** installs api-performance-lab, starts Postgres, the API and Jaeger, and runs Playwright on desktop and mobile. Each test is one OpenTelemetry trace (below).
* **Visual regression:** compares every screen with its approved screenshot, then plants four small styling changes one at a time and requires the suite to catch each
* **Types match the API's OpenAPI spec:** regenerates the types from the running API and fails on any difference
* **CodeQL** for the TypeScript and the workflows; Dependabot for npm and Actions

## Layout

```
src/api/        typed client; schema.d.ts is generated from the API spec
src/lib/        pure logic: seat selection, formatting, error messages
src/pages/      one file per screen, each with its .test.tsx
src/components/ layout, seat map, loading and error states
src/test/       MSW fake API and test helpers
e2e/            Playwright specs and fixtures
contract/       the Pact consumer test; pacts/ holds the contract file it writes
docs/           screenshots for this README
```

## Consumer contract

[`contract/booking-api.pact.test.ts`](contract/booking-api.pact.test.ts) records each call the app makes, through `src/api/client.ts`, against Pact's mock server, and writes [`pacts/booking-web-booking-api.json`](pacts/booking-web-booking-api.json). It holds only the fields the app reads, so the API can add fields or change ones the app ignores.

It's checked from both sides:

* [api-performance-lab](https://github.com/Kurtis-H/api-performance-lab) checks out this repo and replays the committed file against the real API on every change, so an API change that would break this app fails the API's own pull request.
* This repo's **Contract holds against the current API** job generates the contract from the branch and runs the API's own provider test on it, so a contract change here is verified before it's merged.

Provider states such as "an event with available seats exists" create their data on the API side and hand back the real ids. The sign-in states make a fresh account each time and hand back its email or session token, which the contract puts in the request (`Authorization: Bearer ${token}`).

```bash
npm run test:contract     # regenerates pacts/; CI fails if the committed file differs
```

## Mutation testing

[Stryker](https://stryker-mutator.io) mutates the app's logic (`src/lib`, the API client) and runs the unit tests against each change; a change no test notices is a gap. The first run scored 87.2%: the cancel and chat error messages had no tests at all, and the filter that keeps chat on one line could move any boundary by one unnoticed. New tests took it to 95.1%. A weekly and per-PR workflow fails below 90%. See [docs/mutation-testing.md](docs/mutation-testing.md).

## Resilience

[resilience-lab](https://github.com/Kurtis-H/resilience-lab) found that a silent API left pages loading forever (RL-04). Every request now has a 10 second limit (`REQUEST_TIMEOUT_MS` in [`src/api/client.ts`](src/api/client.ts)), covering both the response and its body:

- A page that times out shows its usual load error, after one retry.
- An order that times out may still have gone through, so the message says so. Trying again is safe: every try of the same basket carries the same `Idempotency-Key` ([`src/lib/checkoutKey.ts`](src/lib/checkoutKey.ts)), so the API returns the first order instead of charging twice ([api-performance-lab docs/idempotency.md](https://github.com/Kurtis-H/api-performance-lab/blob/main/docs/idempotency.md)). A new basket gets a new key.
- A connection that drops mid-order (or a browser that's offline) gets its own message, since the order may still have reached the API: check you're online, then try again, safely. Orders used to pause silently while the browser was offline and go through by themselves when it came back; they now fail at once (`src/lib/queryClient.ts`). `e2e/network.spec.ts` cuts, drops and slows the browser's requests against the real API.
- If the API answers that an earlier try is still being placed, the app waits as it asks and tries again, up to 4 times. Nothing else about an order is retried automatically, and an order without a key never is.

## Time zones

Event times are shown in the venue's time zone, with the zone named: "Thu, Jan 14, 2027, 7:00 PM MST" ([`formatEventTime`](src/lib/format.ts)). They used to be shown in the viewer's own zone with no zone named, so a 7 PM show in Utah read as 9 PM to a buyer in New York. The date badge uses the venue's day too. Tests cover both 2027 daylight saving changes, Arizona's year-round standard time, and a page rendered in a machine zone other than the venue's (`TZ=Asia/Tokyo` passes the same as Denver).

## Feature flags

The API can switch off the shop or promo codes, or roll them out to a share of buyers ([api-performance-lab](https://github.com/Kurtis-H/api-performance-lab#feature-flags)). The app asks `GET /flags` which are on, with the buyer's key when signed in, since a rollout answers per buyer, and again when they sign in or out ([`src/lib/flags.ts`](src/lib/flags.ts)).

* **Shop off:** no Shop link, no add-ons on event pages, and `/shop` says the shop is closed. Seats still sell.
* **Promo codes off:** no promo code field.
* **Switched off while the buyer is choosing:** the order is refused with a message saying what to remove, the page catches up, and anything hidden drops out of the basket, so the seats can be bought. A test found that the hidden add-ons stayed in the basket at first, so every retry was refused with no way to remove them.
* **Fails open.** Until the flags load, or if they can't, everything shows as on. That's safe because the API enforces its flags too: hiding a feature in the website is a convenience, not the control.

Tested in component tests for each state and a rollout, in the consumer contract (`GET /flags` with and without a key), and end to end against the real API with the shop turned off. That test runs in its own Playwright project after the others, since it changes the shared API, and also checks that a direct API call is refused.

## Clickable demo

The published demo is this app built with `npm run build:demo`. In that build, a service worker ([Mock Service Worker](https://mswjs.io)) answers the app's API requests in the browser, using the same in-memory fake that the component tests use. That fake follows the real API's rules: 409 for a taken or held seat, stock and promo-code limits, 403 on the support console for buyers. The sample data (`src/demo/seed.ts`) adds named events in sectioned venues, some seats already sold, two held by another buyer, and a past order for the support console to find.

* **Tested as published.** `npm run demo:test` builds the demo, serves it from the same `/booking-web/` sub-path as GitHub Pages, and clicks through buying with an add-on and a promo code, following a deep link, and a support lookup, on desktop and a phone (CI job "Clickable demo works").
* **Kept out of the real build.** The demo code is only imported when `VITE_DEMO` is set, and CI fails if the normal build contains any of it.
* **A live preview of every pull request** at `https://kurtis-h.github.io/booking-web/pr/<number>/`. It is rebuilt when the pull request's CI finishes, dropped at the next publish after it closes, and linked by a comment on the pull request. The banner names the pull request. A preview is the QA skill's test target: `APP_URL=<preview>` ([test-and-report-on-pr](https://github.com/Kurtis-H/qa-agent-skills/tree/main/skills/test-and-report-on-pr)). Only branches of this repository get one, never forks. Pages has one 404 page for the whole site, so a link deep into a preview first loads the main demo, which hands it on (`src/lib/previewPath.ts`).
* **Published** by `.github/workflows/demo.yml` on every push to `main`, once GitHub Pages is set to deploy from GitHub Actions. GitHub Pages can't send response headers, so the demo has the Content-Security-Policy from its `<meta>` tag but not `frame-ancestors`; that only matters for the real deployment, which sends the headers listed below.
* **QA on every preview** ([`qa-previews.yml`](.github/workflows/qa-previews.yml)). After each publish, the 11 saved QA cases in [`qa/`](qa) rerun against every open pull request's preview, on a desktop and a phone screen, with video, screenshots and a trace of each. The QA report goes on the pull request as a comment, and the verdict as a "QA on preview" status on its commit. A failure is marked as needing triage rather than filed as a bug, since an automated run can't tell a product bug from a broken test. The cases came from two real QA runs of the skill (the card form and seat holds), and run from main, so nothing from a pull request runs in CI except in the browser. Against a preview with two planted bugs (`seat-cap,hold-countdown`), the pack failed exactly those two cases, on both screens.

### Found by trying the demo

Clicking through the published demo by hand, the way a buyer would, found five bugs the automated suites had missed. Each fix went in test first: the test was pushed on its own and failed in CI, then the fix.

| Bug | How it was found | Fix |
|---|---|---|
| The card fields had no padding, and said nothing about a mistyped number, a bad or past expiry, or a short code: Buy just stayed grey | A friend trying the demo ([#74](https://github.com/Kurtis-H/booking-web/pull/74)) | The fields tidy what's typed (groups of four, the expiry's slash) and name each mistake when you leave the field, Luhn check included |
| Cancelling straight after buying left "Thanks! Your order is confirmed." above "Cancelled on ..." | Exploratory testing ([#75](https://github.com/Kurtis-H/booking-web/pull/75)) | The thanks goes once the order is cancelled |
| Signed in at 320 px, "Sign out" was cut off and every page scrolled sideways | Exploratory testing | A narrower header; the reflow test now checks signed-in pages too |
| Signed in at 320 px, the help page scrolled sideways by up to 73 px | The new signed-in reflow test | The chat panel's column may shrink |
| `/events/abc` or `/orders/999` showed one line of red text and no way on | Exploratory testing | A heading, the reason and a link back |

## Every test is a trace

A failing end-to-end test used to mean reading `api.log`. Now each test sends a W3C `traceparent` with all its API calls, from the page (through `/api`) and from its setup. The API continues the trace (api-performance-lab's OpenTelemetry), and Jaeger collects it in CI.

- The trace id is in the report as the test's `trace` annotation.
- A failing test fetches its trace and attaches `api-trace.json`, plus `api-trace.txt`: the requests in order, what failed in the API, and the slowest spans. This is from a real run:

```
Trace e4776e1d...: 11 API requests, 25 SQL queries
Requests: POST /admin/events, GET /events/{event_id}/seats, GET /flags, GET /events/{event_id}, ...
Slowest:
    33.8 ms  GET /events/{event_id}/seats
    25.7 ms  GET /events/{event_id}/hold
```

Two checks keep it honest:
- `e2e/tracing.spec.ts`: a test's page and setup calls land in one trace in Jaeger.
- `scripts/prove-trace.mjs` (CI): a test that fails on purpose arrives with its summary.

That first real summary also found a bug in the summary itself: a SQL query starting with `WITH` was listed as a request.

## Performance budgets

The website has budgets of its own, separate from the API's load tests, set in [`budgets.json`](budgets.json):

| Budget | Limit | Now |
|---|---|---|
| JavaScript loaded first (gzip) | 110 KB | about 100 KB |
| All JavaScript (gzip) | 135 KB | about 103 KB |
| CSS (gzip) | 8 KB | about 6 KB |
| Staff-only pages kept out of the first download | required | yes |
| Lighthouse score, mobile profile | at least 0.90 | 0.98 to 1.00 |
| Largest Contentful Paint (LCP) | 3,000 ms | about 1,800 to 2,200 ms |
| Total Blocking Time (TBT) | 300 ms | under 100 ms |
| Cumulative Layout Shift (CLS) | 0.05 | 0 to 0.013 |

* **The bundle check is exact**, so it runs on every build ([`check-bundle.mjs`](scripts/check-bundle.mjs)).
* **Lighthouse runs on the home page, an event and the shop**, with its mobile profile (slow 4G, 4x slower CPU), three times each, and the median is checked ([`lighthouse.mjs`](scripts/lighthouse.mjs)). The real API is behind the pages, as for a visitor, and the script refuses to run if it isn't reachable: a page waiting on a missing API is an error page, and it can look fast.
* **The budgets are proven** by [`prove-perf.mjs`](scripts/prove-perf.mjs), which plants three regressions that pass every functional test and requires each to fail a budget: the staff-only support console bundled for every buyer, a 400 ms task at startup, and a banner that pushes the events down after they load.
* **What the budgets found.** The home page shifted by 0.129 CLS as the event cards loaded and pushed the footer down; the main area is now at least a screen tall, and it's 0. The support console, which only staff use, was in every buyer's download; it's now loaded on first visit.
* **A measured trade-off.** Loading every page except the event list on demand made the home page about 240 ms faster, but a direct visit to an event or the shop 290 to 440 ms slower, an extra round trip before the page can render. Shared links go straight to events, so only the support console is split off.

## Visual regression

`npm run visual` builds the app and compares 13 screens with approved screenshots, on desktop (1280x800) and a Pixel 7. Covered: the event list, the seat map with seats selected, seats held for you (with a seat someone else holds), add-ons with a promo code applied, the shop, a seat taken by someone else (409), a busy service (503), a sold-out event, loading, the order confirmation, my orders, sign in and creating an account (with a password rule broken).

The screenshots must be identical from run to run, so the tests don't use the real API. Every request is answered from fixed data (`visual/fakeApi.ts`), and the clock and time zone are fixed. The only thing that can change a screenshot is the app.

**Proving it catches regressions.** `node scripts/prove-visual.mjs` plants four changes in the stylesheet, one at a time, and requires the suite to fail on each:
* seats 2px further apart
* the accent color one shade lighter
* card corners 4px less rounded
* error text in the body color

With Playwright's default tolerance (a per-pixel color threshold of 0.2), the accent color and the corners both **passed**. A rebrand or a design-token slip would have gone unnoticed. The suite now allows a 0.05 color difference and at most 10 differing pixels per screenshot. That works because the baselines come from the same CI runner image every time.

**Where baselines come from.** The CI runner makes them. Its font rendering differs from other Linux machines by 1 to 3% of pixels, so baselines made anywhere else would always fail. Across separate CI runs, the screenshots come out byte-identical.

**Changing the look on purpose.** Run the CI workflow by hand with "Make new visual baselines" ticked. Then download the `visual-baselines` artifact, look at the images, and commit them to `visual/__screenshots__/`. The job also prints them to its log as a base64 tar.gz, for environments that can read logs but not artifacts. The diff in the pull request shows exactly what changed. When a comparison fails, the `visual-diffs` artifact has the expected, actual and diff image for each screen.

**It found a bug on its first run.** The first CI baseline of the phone seat map showed row labels scrolled out of view ("ow A") after the map scrolled sideways to a selected seat. Row labels now stay pinned to the left edge.

## Security headers

The production build ships a Content-Security-Policy, both in `index.html` and as a header from `vite preview`, plus framing protection (from [booking-pentest](https://github.com/Kurtis-H/booking-pentest) finding BP-07). Wherever the built files are hosted, send these headers (they're defined once, in [`vite.config.ts`](vite.config.ts)):

| Header | Value | Why |
|---|---|---|
| `Content-Security-Policy` | `default-src 'self'` and the rest of `CSP`, plus `frame-ancestors 'none'` | Only this origin's scripts, styles and API; no framing |
| `X-Frame-Options` | `DENY` | Framing protection for older browsers |
| `X-Content-Type-Options` | `nosniff` | No MIME sniffing |
| `Referrer-Policy` | `no-referrer` | Event and order ids in URLs stay on this site |

`frame-ancestors` only works as a header, not in the `<meta>` tag, so a host that serves the files without these headers is still frameable. [`e2e/security-headers.spec.ts`](e2e/security-headers.spec.ts) checks the headers and that a whole purchase runs without a single policy violation. As a control, it also checks that an inline script *is* blocked.

## Planted bug for test-sensitivity runs

[framework-showdown](https://github.com/Kurtis-H/framework-showdown) needs to prove its suites can fail. Building with `VITE_PLANTED_BUG=total` switches on one bug in [`src/lib/plantedBug.ts`](src/lib/plantedBug.ts): the order total counts only the first seat. It's off unless that variable is set at build time, and a unit test covers both settings.
