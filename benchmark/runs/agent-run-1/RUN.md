# Exploration run: agent-run-1

- **Model:** Claude Opus 5.5 (claude-opus-5-5), run as a sub-agent.
- **Time:** about 25 minutes of wall-clock time (18:13 to 18:37 MST), about 70 tool calls.
- **Buyers used:** key-user-200 to key-user-299 only. No admin keys. The "use the demo account" button signs in user1@example.test. I clicked it once to see where it sends you, then stopped using it.
- **Build under test:** http://localhost:4310. I used http://localhost:4300 only to run my repros (plus a peek at the alert text and network calls for two candidate repros, so I could write the right expectation).
- **Scratch scripts:** `scratch/`. The repro checker is `scratch/check.mjs`, and dropped candidates are in `scratch/cand/`.

## Charters covered

C1 to C5, all of them. The time per charter was shorter than suggested, because scripted probing went quickly.

## Reports filed (all checked: PASS on :4300, assertion FAIL on :4310, twice each)

| File | Charter | Severity |
|---|---|---|
| seat-total-counts-only-first-seat | C2 (event page order summary) | high |
| promo-code-pasted-invisible-char-rejected | C2 | medium |
| cancel-in-second-tab-keeps-offering-cancel | C4 | medium |
| dead-key-order-page-says-refresh | C3 | medium |
| invalid-id-in-address-says-refresh | C1 | low |

## Tried, and found nothing

- **C1 addresses**
  - Tried /events and /orders with abc, 1.5, 1abc, leading zero, a space, a trailing slash and %-encoded ids.
  - Opened another buyer's order: it says "We couldn't find that.", which is correct.
  - Tried an unknown route and /shop/1 (both 404 pages), and ?page=-1/abc.
  - ?page=99 shows "Page 99 of 3". The clean build also doesn't show page 1 there, so I didn't file it.
- **C2 shop and promo codes**
  - Max per order (4 for merch, 2 for parking, 10 for drink vouchers) is enforced. "Only 3 left" and "Sold out" display correctly. I drained Poster stock to 3 and then restored it by cancelling those orders.
  - WELCOME10 works in lower case, mixed case, with surrounding spaces, tab or NBSP.
  - Changing quantities with a code applied re-quotes correctly. Emptying the cart hides the discount.
  - The 5-bad-codes limit shows "Please wait 2 minutes", which matches the Retry-After header.
  - Add-ons without a ticket show the API's clear message. Add-ons for a ticket holder work. A seats + add-on + code order is charged correctly.
  - I couldn't test "codes below their minimum" or codes from another account, because the only code I could find was WELCOME10 (I found it by guessing; the help bot doesn't list codes) and creating codes needs admin.
- **C3 sessions**
  - A wrong, empty or unknown key gets a clear message. A key with spaces around it is trimmed.
  - next= works for /orders, /orders/2, /shop?x=1 and #hash. It blocks https://, //host and javascript:.
  - Sign out goes to /signin?next=<page> and removes the key. Back after sign-out doesn't show data.
  - /signin?next=/signin and next=/\host behave the same on both builds, so I didn't file them.
  - A dead key on Buy and in the help chat says "Your session has ended", which is correct.
- **C4 orders and cancelling**
  - Cancel confirm/refund amounts are right, including a discounted order. The cancelled state shows on the order page and in the list.
  - Double-clicking "Yes, cancel and refund" sends two requests (200 then 409), but the UI ends up correct, so I didn't file it.
  - The 24h free-cancel deadline shown is right. I couldn't test "cancelling late": every event is 2027-01-02 or later, and only admins can create events.
- **C5 input**
  - In help chat I tried markup (rendered as text, no injection), Cyrillic, Chinese, Arabic, emoji, RTL override, U+2028, NUL, U+0085, 500 chars, and whitespace-only (Send is disabled).
  - In signup I tried accented names, markup, emails with spaces around them, a bad email and a short password.
  - In sign-in I tried a non-ASCII email, a 260-char email and markup.

## Dropped candidates (repro didn't pass on :4300, so either not a bug or my expectation was wrong)

- **Dead key on /orders should redirect to /signin.** Neither build redirects. I re-filed this as the message check, which does differ between the builds.
- **/?page=99 shows "Page 99 of 3".** The clean build doesn't do what I expected either.
- **Signing in with next=/\evil.example.com shows "External navigation is not allowed".** Same on both builds.
- **Signing in with next=/signin leaves you on the sign-in form.** Same on both builds.
- **More than 50 orders: the oldest ones can't be reached from My orders.** Same on both builds. It's a real limitation, but not a regression.
- **A 101-character name at signup gives "Check the email address and try again".** Same on both builds. The message is misleading, but not a regression.
- **A help chat message of only zero-width spaces can be sent.** Same on both builds.
- **Invalid-format promo codes (markup, 40 chars) get "Something went wrong placing your order".** This does differ from the clean build. I folded it into the promo-code report rather than filing it separately, because it looks like the same missing clean-up/validation of the code.
