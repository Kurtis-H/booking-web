# Accessibility report: booking-web

| | |
|---|---|
| Standard | WCAG 2.2, levels A and AA |
| Date | 28 November 2026 |
| Tested | `main` of booking-web, against the booking API, in Chromium on a desktop window and a phone (Pixel 7 profile) |
| Prepared by | Kurtis H |

## Summary

Automated checks found no violations on any screen, but checks of behavior found **5 problems, all fixed in [booking-web#31](https://github.com/Kurtis-H/booking-web/pull/31)**. Four were about where keyboard focus goes, or what a page is called, which axe can't see: every page had the same title, following a link left focus behind, and two confirm steps dropped focus to the top of the page. One was a reflow failure: at 320 px wide, the sign-in page scrolled sideways.

Each fix is held in place by a test, and a script plants six common accessibility bugs and proves the tests catch every one.

This is a test of the WCAG criteria listed below, not a full audit. [What wasn't tested](#what-wasnt-tested) says what's left.

## Findings

| ID | Problem | WCAG | Found by | Fix |
|---|---|---|---|---|
| A11Y-01 | Every page was titled "Booking", so screen readers announced the same thing on every page, and tabs and history couldn't be told apart | 2.4.2 Page Titled (A) | `keyboard.spec.ts` | Each page sets its own title, such as "Jazz at the Grand \| Booking" (`usePageTitle`) |
| A11Y-02 | Following a link changed the page but left focus on the link, so a screen-reader user wasn't told anything happened | 2.4.3 Focus Order (A) | `keyboard.spec.ts` | After a navigation, focus moves to the new page's heading, waiting for it to load (`focusPageHeading`) |
| A11Y-03 | Pressing "Cancel order" replaced the button with the confirm step, and focus fell back to the top of the page | 2.4.3 Focus Order (A) | `keyboard.spec.ts` | Focus moves to "Yes, cancel and refund"; "Keep my order" returns it to "Cancel order"; once cancelled, the outcome takes focus |
| A11Y-04 | Support's "Cancel for buyer" opened a form without focusing it | 2.4.3 Focus Order (A) | `keyboard.spec.ts` | Focus moves to the reason field |
| A11Y-05 | At 320 px wide, the sign-in page scrolled sideways by 12 px: the text field's default width set the card's minimum | 1.4.10 Reflow (AA) | `accessibility.spec.ts` | The field and the card's column may shrink (`min-width: 0`, `minmax(0, 420px)`) |
| A11Y-06 | Signed in at 320 px wide, the header's four links didn't fit: "Sign out" was cut off and every page scrolled sideways by 16 px. The reflow check only covered signed-out pages, which have two links | 1.4.10 Reflow (AA) | Exploring the demo by hand ([#75](https://github.com/Kurtis-H/booking-web/pull/75)) | At 400 px and narrower the header shows the logo mark without the word "Booking", which stays the link's name; the links don't wrap |
| A11Y-07 | Signed in at 320 px wide, the help page scrolled sideways by 47 to 73 px: the chat panel's grid column grew to fit its input and suggestions | 1.4.10 Reflow (AA) | The new signed-in reflow test, in every browser ([#75](https://github.com/Kurtis-H/booking-web/pull/75)) | The column may shrink (`minmax(0, 1fr)`), and a long suggestion wraps |
| A11Y-08 | Card fields said nothing about a mistake: Buy just stayed grey | 3.3.1 Error Identification (A) | A friend trying the demo ([#74](https://github.com/Kurtis-H/booking-web/pull/74)) | Leaving a field with a mistake names it beside the field, linked with `aria-describedby` and marked `aria-invalid` |

## How it was tested

| Check | What it covers | WCAG |
|---|---|---|
| axe-core, WCAG 2.2 A/AA rules, on 14 screens and states plus all six event colors, desktop and phone | Events, an event with seats selected, holds (yours and someone else's), add-ons, every event color, the shop with a promo code, sign-in with an error, an order, cancelling and a cancelled order, My orders, the support console (an order, the cancel form, a buyer), not found, and a failed lookup | Names, roles, labels, contrast (1.4.3), target size (2.5.8), and the rest of axe's WCAG rules |
| Reflow at 320 px | No sideways scrolling on the main pages, signed out and signed in (events, an event, the shop, My orders, help). The seat map scrolls inside itself, as WCAG allows for content that needs two dimensions | 1.4.10 |
| Focus visible | Tabs through an event page and requires every focused control to draw a visible outline | 2.4.7 |
| Page titles | Six pages, six different titles | 2.4.2 |
| Focus after actions | Navigation, the cancel confirm step and its outcome, the support cancel form, the promo field | 2.4.3 |
| Keyboard-only journeys | Buying a seat, applying a promo code, cancelling an order, and support finding and cancelling an order, with no mouse | 2.1.1 |
| Planted bugs ([`prove-a11y.mjs`](scripts/prove-a11y.mjs)) | A field losing its label, pale text, no focus outline, identical titles, a confirm step that drops focus, a card that can't shrink. Each must make the checks fail | Proves the checks above have teeth |

All of it runs in CI on every pull request ("End-to-end against the real API").

## What's done well

- Every seat is a labeled toggle ("Seat R2-5, $30.00", `aria-pressed`); sold and held seats are read out as sold or held, and differ by more than color.
- Rows are grouped, sections have headings, and the seat key is a labeled list.
- Errors are announced (`role="alert"`), and status changes such as a hold or a discount use live regions.
- The hold countdown uses `role="timer"` and isn't announced every second.
- Each event's color is checked for contrast in every run.
- ESLint's `jsx-a11y` rules run on every change.

## What wasn't tested

- **Real screen readers.** NVDA, JAWS, VoiceOver and TalkBack weren't run. The accessible names, roles and live regions are checked, but not how each screen reader announces them.
- **Browsers other than Chromium**, and Windows High Contrast (forced colors).
- **200% text-only zoom and text spacing** (1.4.4, 1.4.12) beyond what the 320 px reflow check implies.
- **Cognitive and content criteria**, such as plain language and consistent help, which need a person's judgment.
- **The Android app** is covered by its own tests: Flutter's tap-target and text-contrast guidelines run in its widget tests, and every seat has a semantic label. TalkBack itself wasn't run.

## Reproducing it

```sh
npx playwright test e2e/accessibility.spec.ts e2e/keyboard.spec.ts   # needs the booking API (see README)
node scripts/prove-a11y.mjs                                          # plants each bug, requires a failure
```
