/**
 * The booking API's card checkout rules (app/payments.py), for the fake API.
 * The contract replay test (fakeApi.contract.test.ts) keeps the two in step.
 */

type Outcome =
  | "approved"
  | "declined"
  | "insufficient_funds"
  | "incorrect_cvc"
  | "expired_card"
  | "processor_error";

export const TEST_CARDS: Record<string, [brand: string, outcome: Outcome]> = {
  "4242424242424242": ["visa", "approved"],
  "5555555555554444": ["mastercard", "approved"],
  "378282246310005": ["amex", "approved"],
  "6011111111111117": ["discover", "approved"],
  "4000000000000002": ["visa", "declined"],
  "4000000000009995": ["visa", "insufficient_funds"],
  "4000000000000127": ["visa", "incorrect_cvc"],
  "4000000000000069": ["visa", "expired_card"],
  "4000000000000119": ["visa", "processor_error"],
};

export const DECLINES: Record<Exclude<Outcome, "approved">, [status: number, detail: string]> = {
  declined: [402, "Your card was declined. Try another card."],
  insufficient_funds: [402, "Your card has insufficient funds. Try another card."],
  incorrect_cvc: [402, "The security code is incorrect. Check it and try again."],
  expired_card: [402, "Your card has expired. Try another card."],
  processor_error: [
    502,
    "The payment service had a problem and you were not charged. Please try again.",
  ],
};

export const TEST_CARDS_ONLY =
  "This demo only takes test cards, such as 4242 4242 4242 4242. Never enter a real card.";

export type CardIn = { number: string; exp_month: number; exp_year: number; cvc: string };

function luhnOk(digits: string): boolean {
  let total = 0;
  [...digits].reverse().forEach((ch, i) => {
    let d = Number(ch);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    total += d;
  });
  return total % 10 === 0;
}

export const digitsOf = (number: string) => number.replace(/[ -]/g, "");

/** Why the card can't be used, in the API's words; null if it can. */
export function cardProblem(card: CardIn, now = new Date()): string | null {
  const digits = digitsOf(card.number);
  if (!/^[0-9]{12,19}$/.test(digits)) return "Enter the card number: 12 to 19 digits.";
  if (!luhnOk(digits)) return "That card number isn't valid. Check it and try again.";
  const known = TEST_CARDS[digits];
  if (!known) return TEST_CARDS_ONLY;
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1;
  if (card.exp_year < year || (card.exp_year === year && card.exp_month < month)) {
    return "That card has expired. Check the expiry date.";
  }
  if (card.exp_year > year + 20) return "Check the expiry year.";
  const wanted = known[0] === "amex" ? 4 : 3;
  if (!new RegExp(`^[0-9]{${wanted}}$`).test(card.cvc)) {
    return `Enter the ${wanted}-digit security code.`;
  }
  return null;
}

export const US_STATES = new Set(
  (
    "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH " +
    "NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY PR GU VI AS MP"
  ).split(" "),
);
