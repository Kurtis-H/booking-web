# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: TC-02.spec.ts >> TC-02 an 11th seat can't be picked, and the page says why
- Location: cases/TC-02.spec.ts:4:1

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByRole('button', { name: 'Buy 10 seats' })
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByRole('button', { name: 'Buy 10 seats' }) with timeout 5000ms
  - waiting for getByRole('button', { name: 'Buy 10 seats' })

```

```yaml
- link "Skip to content":
  - /url: "#main"
- paragraph:
  - strong: Demo.
  - text: Everything runs in your browser with sample data, and reloading starts over. Sign in as a buyer, or as support staff to try the support console.
- banner:
  - link "Booking":
    - /url: /booking-web
  - navigation "Main":
    - link "Events":
      - /url: /booking-web
    - link "Shop":
      - /url: /booking-web/shop
    - link "My orders":
      - /url: /booking-web/orders
    - button "Sign out"
- main:
  - paragraph:
    - link "← All events":
      - /url: /booking-web
  - heading "Jazz at the Grand" [level=1]
  - paragraph: The Grand Theater · Thu, Dec 17, 2026, 7:00 PM MST
  - paragraph: 74 seats available
  - paragraph: From $40.00
  - meter "Seats still for sale"
  - region "Choose your seats":
    - heading "Choose your seats" [level=2]
    - paragraph: Up to 10 seats per order.
    - list "Seat key":
      - listitem: Available
      - listitem: Selected
      - listitem: Held
      - listitem: Sold
    - region "Orchestra":
      - heading "Orchestra" [level=3]
      - paragraph: $90.00
      - group "Row A":
        - text: Row A
        - button "Seat A-1, $90.00" [pressed]: "1"
        - img "Seat A-2, sold": ✕
        - button "Seat A-3, $90.00" [pressed]: "3"
        - button "Seat A-4, $90.00" [pressed]: "4"
        - button "Seat A-5, $90.00" [pressed]: "5"
        - button "Seat A-6, $90.00" [pressed]: "6"
        - button "Seat A-7, $90.00" [pressed]: "7"
        - button "Seat A-8, $90.00" [pressed]: "8"
        - button "Seat A-9, $90.00" [pressed]: "9"
        - button "Seat A-10, $90.00" [pressed]: "10"
        - img "Seat A-11, sold": ✕
        - button "Seat A-12, $90.00" [pressed]: "12"
        - button "Seat A-13, $90.00" [pressed]: "13"
        - button "Seat A-14, $90.00": "14"
      - group "Row B":
        - text: Row B
        - button "Seat B-1, $90.00": "1"
        - button "Seat B-2, $90.00": "2"
        - button "Seat B-3, $90.00": "3"
        - button "Seat B-4, $90.00": "4"
        - button "Seat B-5, $90.00": "5"
        - img "Seat B-6, sold": ✕
        - button "Seat B-7, $90.00": "7"
        - button "Seat B-8, $90.00": "8"
        - button "Seat B-9, $90.00": "9"
        - img "Seat B-10, held by someone else": "10"
        - img "Seat B-11, held by someone else": "11"
        - button "Seat B-12, $90.00": "12"
        - button "Seat B-13, $90.00": "13"
        - button "Seat B-14, $90.00": "14"
      - group "Row C":
        - text: Row C
        - img "Seat C-1, sold": ✕
        - button "Seat C-2, $90.00": "2"
        - button "Seat C-3, $90.00": "3"
        - button "Seat C-4, $90.00": "4"
        - button "Seat C-5, $90.00": "5"
        - button "Seat C-6, $90.00": "6"
        - button "Seat C-7, $90.00": "7"
        - button "Seat C-8, $90.00": "8"
        - button "Seat C-9, $90.00": "9"
        - img "Seat C-10, sold": ✕
        - button "Seat C-11, $90.00": "11"
        - button "Seat C-12, $90.00": "12"
        - button "Seat C-13, $90.00": "13"
        - button "Seat C-14, $90.00": "14"
    - region "Mezzanine":
      - heading "Mezzanine" [level=3]
      - paragraph: $65.00
      - group "Row D":
        - text: Row D
        - button "Seat D-1, $65.00": "1"
        - button "Seat D-2, $65.00": "2"
        - button "Seat D-3, $65.00": "3"
        - button "Seat D-4, $65.00": "4"
        - img "Seat D-5, sold": ✕
        - button "Seat D-6, $65.00": "6"
        - button "Seat D-7, $65.00": "7"
        - button "Seat D-8, $65.00": "8"
        - button "Seat D-9, $65.00": "9"
        - button "Seat D-10, $65.00": "10"
        - button "Seat D-11, $65.00": "11"
        - button "Seat D-12, $65.00": "12"
      - group "Row E":
        - text: Row E
        - button "Seat E-1, $65.00": "1"
        - img "Seat E-2, sold": ✕
        - button "Seat E-3, $65.00": "3"
        - button "Seat E-4, $65.00": "4"
        - button "Seat E-5, $65.00": "5"
        - button "Seat E-6, $65.00": "6"
        - button "Seat E-7, $65.00": "7"
        - button "Seat E-8, $65.00": "8"
        - button "Seat E-9, $65.00": "9"
        - button "Seat E-10, $65.00": "10"
        - img "Seat E-11, sold": ✕
        - button "Seat E-12, $65.00": "12"
    - region "Balcony":
      - heading "Balcony" [level=3]
      - paragraph: $40.00
      - group "Row F":
        - text: Row F
        - button "Seat F-1, $40.00": "1"
        - button "Seat F-2, $40.00": "2"
        - button "Seat F-3, $40.00": "3"
        - button "Seat F-4, $40.00": "4"
        - button "Seat F-5, $40.00": "5"
        - button "Seat F-6, $40.00": "6"
        - button "Seat F-7, $40.00": "7"
        - img "Seat F-8, sold": ✕
        - button "Seat F-9, $40.00": "9"
        - button "Seat F-10, $40.00": "10"
      - group "Row G":
        - text: Row G
        - button "Seat G-1, $40.00": "1"
        - button "Seat G-2, $40.00": "2"
        - button "Seat G-3, $40.00": "3"
        - button "Seat G-4, $40.00": "4"
        - button "Seat G-5, $40.00": "5"
        - button "Seat G-6, $40.00": "6"
        - img "Seat G-7, sold": ✕
        - button "Seat G-8, $40.00": "8"
        - button "Seat G-9, $40.00": "9"
        - button "Seat G-10, $40.00": "10"
  - region "Add-ons":
    - heading "Add-ons" [level=2]
    - paragraph: "For people with a ticket to this event: pick seats, or add these later to a ticket you already have."
    - list "Add-ons for this event":
      - listitem:
        - paragraph: Parking
        - paragraph: One car, in the venue lot
        - paragraph: $15.00
        - group "Parking quantity":
          - button "One less Parking" [disabled]: −
          - 'status "Parking: 0"': "0"
          - button "One more Parking": +
      - listitem:
        - paragraph: Drink voucher
        - paragraph: Any drink at the bar
        - paragraph: $8.00
        - group "Drink voucher quantity":
          - button "One less Drink voucher" [disabled]: −
          - 'status "Drink voucher: 0"': "0"
          - button "One more Drink voucher": +
  - region "Payment":
    - group "Pay by card":
      - text: Pay by card
      - paragraph: "Test cards only: use 4242 4242 4242 4242, any future date and any 3 digits. Never enter a real card."
      - text: Card number
      - textbox "Card number":
        - /placeholder: 4242 4242 4242 4242
      - text: Expiry (MM/YY)
      - textbox "Expiry (MM/YY)":
        - /placeholder: 12/30
      - text: Security code
      - textbox "Security code":
        - /placeholder: "123"
  - complementary "Your order":
    - heading "Your order" [level=2]
    - list:
      - listitem: Seat A-1 · Orchestra · $90.00
      - listitem: Seat A-3 · Orchestra · $90.00
      - listitem: Seat A-4 · Orchestra · $90.00
      - listitem: Seat A-5 · Orchestra · $90.00
      - listitem: Seat A-6 · Orchestra · $90.00
      - listitem: Seat A-7 · Orchestra · $90.00
      - listitem: Seat A-8 · Orchestra · $90.00
      - listitem: Seat A-9 · Orchestra · $90.00
      - listitem: Seat A-10 · Orchestra · $90.00
      - listitem: Seat A-12 · Orchestra · $90.00
      - listitem: Seat A-13 · Orchestra · $90.00
    - button "Add a promo code"
    - paragraph:
      - text: "Total:"
      - strong: $990.00
    - button "Buy 11 seats" [disabled]
    - paragraph: Fill in your card details to buy.
    - button "Hold for 10 minutes"
- contentinfo:
  - paragraph: A demo ticketing app, built and tested as part of a QA portfolio. No real tickets are sold.
  - paragraph:
    - text: Questions?
    - link "Ask the help assistant":
      - /url: /booking-web/help
  - paragraph:
    - link "Support console":
      - /url: /booking-web/support
    - text: (for support staff)
```

# Test source

```ts
  1  | import { expect, test } from "@playwright/test";
  2  | import { checkpoint } from "../evidence";
  3  | import { openEvent, seatNames } from "./_seats";
  4  | test("TC-02 an 11th seat can't be picked, and the page says why", async ({ page }) => {
  5  |   await openEvent(page);
  6  |   const names = await seatNames(page, 11);
  7  |   for (const name of names.slice(0, 10)) await page.getByRole("button", { name, exact: true }).click();
  8  |   await checkpoint(page, "10 seats");
  9  |   const eleventh = page.getByRole("button", { name: names[10], exact: true });
  10 |   if (await eleventh.isEnabled()) await eleventh.click();
  11 |   await checkpoint(page, "after trying an 11th");
> 12 |   await expect(page.getByRole("button", { name: "Buy 10 seats" })).toBeVisible();
     |                                                                    ^ Error: expect(locator).toBeVisible() failed
  13 |   await expect(page.getByText(/up to 10 seats/i).first()).toBeVisible();
  14 | });
  15 | 
```