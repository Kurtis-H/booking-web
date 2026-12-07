# Mutation testing

Coverage says a line ran; it doesn't say a test would notice if the line were
wrong. [Stryker](https://stryker-mutator.io) changes the app's logic one small
edit at a time (a `>` to `>=`, a string emptied, a condition forced true) and
runs the unit tests against each change. A change no test notices survives,
and that's a gap.

## What runs

`src/lib/**` (basket, errors, formatting, selection, text, flags, page) and
`src/api/client.ts`, against the Vitest suite, with per-test coverage so each
mutant runs only the tests that reach it (`stryker.config.json`). 620 mutants,
about 20 minutes with 4 workers.

    npm run mutation          # report in reports/mutation/index.html

`.github/workflows/mutation.yml` runs it in full weekly and on demand, and
fails below **90%**. On a pull request it mutates only the lines the PR
changed in those files (`scripts/mutate-changed.mjs`, as Stryker line ranges),
so it takes a few minutes instead of 20, and the PR is judged on the code it
wrote: mutating whole files counted every older survivor in them against it.
A PR that only changes tests mutates nothing, since it can't lower the score.
The weekly run still covers everything.

## What it found

The first run (Dec 5, 2026) scored 87.2%. Adding tests for what survived took
it to **95.1%** (559 killed, 28 timed out, 24 survived):

* **Cancel and chat error messages had no tests at all.** Any of them could be
  emptied or swapped. Each now has its exact text checked.
* **The 403 messages for a feature switched off mid-checkout** (promo codes,
  card payment, the shop) were never matched against the API's real wording,
  so the `includes(...)` checks could be broken silently.
* **The line-break and control-character filter** that keeps chat messages on
  one line could move any of its boundaries (U+001F, U+007F, U+009F, U+2028)
  by one without a failure. `text.test.ts` checks both sides of each.
* **Product lines' sort order** and dropping a product set to zero.
* **Request shapes:** an order leaving out empty seat or product lists, the seat
  status filter, a 404 hold meaning "no hold", and `Link` headers with and
  without quotes.

## Survivors that remain

Mostly equivalent mutants or ones that only change wording no test reads: an
error class's `name`, an abort signal's optional chaining when a signal always
exists, the timeout path of the page focus helper. The 90% floor allows for them.
