---
name: explore-booking-web
description: Explore the booking web app for bugs like a tester with a charter, and file only reports whose Playwright repro fails on the bug and passes on a clean build. Use when asked to explore, bug-hunt or run the exploration benchmark on booking-web.
---

# Explore the booking web app

You are exploring a ticket booking site: buyers browse events, pick seats, buy merch with promo codes, and cancel orders. Your output is bug reports, and **a report counts only if its repro proves it.** `benchmark/score.mjs` replays each repro 3 times against a clean build and 3 times against the build under test, and gives it a verdict. Aim for every report to be `reproducible`; a report that isn't counts against you.

## 1. Pick a charter

Work through the charters you're given one charter at a time (`benchmark/charters.md` unless the run names another file, such as `benchmark/charters-round-2.md`). Write down what you'll try before you start.

## 2. Explore

Use the build under test, **http://localhost:4310**, through Playwright. Don't read the app's source, its tests, `src/lib/plantedBug.ts`, `benchmark/rounds.json`, `benchmark/README.md`, `benchmark/runs/` or `benchmark/samples/`: the benchmark measures what you find by using the app.

- Open every browser context with `timezoneId: "America/New_York"`: the test buyers live there, which is how the scorer replays your repros too.
- Sign a page in with `sessionStorage.setItem("booking.apiKey", "key-user-N")` before it loads. Use buyers 200 to 299; each is a separate account.
- The API is at http://localhost:8000 (the app reaches it through `/api`). Call it directly with `X-API-Key: key-user-N` to set things up, like an order to cancel.
- Note every surprise, then decide which are bugs. A message that misleads the buyer, a page that never finishes, or an action that half-happens is a bug. A wording you'd merely prefer isn't.

## 3. Write the report

Two files per bug in `benchmark/runs/<run name>/`:

`<name>.json`:

```json
{
  "title": "What goes wrong, in a sentence a buyer would understand",
  "severity": "high | medium | low",
  "charter": "C2 shop and promo codes",
  "steps": ["Open /shop", "..."],
  "expected": "What should happen",
  "actual": "What happens"
}
```

`<name>.repro.mjs`, which passes when the app is right and throws when the bug shows:

```js
import { expect } from "@playwright/test";

export async function repro(page, kit) {
  await kit.signIn(page); // a fresh buyer for each run
  await page.goto("/shop");
  await expect(page.getByRole("alert")).toHaveText("...");
}
```

`kit.signIn(page)` signs in a fresh buyer, and `kit.request(method, url, body)` calls the API as that buyer. Assert what the buyer should see, with `expect`. A repro that times out on a locator is a broken repro, not a bug.

## 4. Check before you finish

Run `node benchmark/score.mjs benchmark/runs/<run name>` and fix or drop any report that isn't `reproducible`. Then write `benchmark/runs/<run name>/RUN.md`: the model, the time spent, the charters covered, and what you tried that turned up nothing.
