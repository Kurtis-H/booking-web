# Charters, round 2

Explore one charter at a time, and stop when its time is up. Note anything odd as you go, even if it is outside the charter. A tester wrote these after seeing only the list of pages, before seeing the app, so treat them as starting points and not as a map of how the app works.

(Written by a separate agent that was given only the page list and no access to the code or the planted bugs. Kept word for word.)

| Charter | Area | Time |
|---|---|---|
| R1 | **Seat holds and the countdown.** Pick seats on the seat map and let the hold run down. Watch what happens to the seats, the timer and checkout when it expires, when you refresh, when you go back, or when you hold the same seats from a second tab or a second account. | 15 min |
| R2 | **Checkout and payment.** Go from held seats through payment. Try double-clicking pay, going back mid-payment, changing seats after seeing the total, and paying with invalid or declined card details. Check that the order, the seats and the amount charged all match. | 15 min |
| R3 | **Shop quantities and promo codes.** Add products with unusual quantities (zero, negative, very large, decimals). Apply promo codes that are valid, invalid, expired, in a different case or used twice, and stack them. Make sure the totals stay correct as the cart changes. | 15 min |
| R4 | **My orders and cancelling.** Open orders from the list and directly by URL, including another user's order ID. Cancel orders in different states, cancel the same order twice, and check that the order status, the seats or stock, and any refund shown agree afterwards. | 15 min |
| R5 | **Sign-in, waitlist and support.** Sign in with missing, wrong, expired and other users' API keys, and see what each page shows when you are signed out. Join the waitlist for a sold-out event more than once. Send the support form with empty, very long and script-like input, then check how the help center pages and the form handle it. | 15 min |
