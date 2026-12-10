import { useId, useState, type ReactNode } from "react";
import type { Card, Payment, ShippingAddress } from "../api/client";

/** The card as typed. Only ever in this page's memory: never stored, never in the URL. */
type CardForm = { number: string; expiry: string; cvc: string };
type AddressForm = {
  name: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  postalCode: string;
};

const EMPTY_CARD: CardForm = { number: "", expiry: "", cvc: "" };
const EMPTY_ADDRESS: AddressForm = {
  name: "",
  line1: "",
  line2: "",
  city: "",
  state: "",
  postalCode: "",
};

/** US states, DC and the territories, as the API takes them. */
const US_STATES = [
  "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "DC", "FL", "GA", "HI", "ID", "IL", "IN",
  "IA", "KS", "KY", "LA", "ME", "MD", "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH",
  "NJ", "NM", "NY", "NC", "ND", "OH", "OK", "OR", "PA", "RI", "SC", "SD", "TN", "TX", "UT",
  "VT", "VA", "WA", "WV", "WI", "WY", "PR", "GU", "VI", "AS", "MP",
]; // prettier-ignore

// ---- tidying what's typed ----

const onlyDigits = (s: string) => s.replace(/\D/g, "");

/** Digits only, at most 19, in groups of four: "4242 4242 4242 4242". */
function formatCardNumber(typed: string): string {
  return onlyDigits(typed)
    .slice(0, 19)
    .replace(/(\d{4})(?=\d)/g, "$1 ");
}

/**
 * MM/YY or MM/YYYY. The slash goes in after two digits; a one-digit month
 * followed by a slash ("1/") becomes "01/".
 */
function formatExpiry(typed: string): string {
  let s = typed.replace(/[^\d/]/g, "");
  if (/^\d\//.test(s)) s = "0" + s;
  const digits = onlyDigits(s).slice(0, 6);
  if (digits.length > 2) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return digits.length === 2 && s.endsWith("/") ? `${digits}/` : digits;
}

const formatCvc = (typed: string) => onlyDigits(typed).slice(0, 4);
const formatZip = (typed: string) => typed.replace(/[^\d-]/g, "").slice(0, 10);

// ---- what's wrong, in words; null when it's fine ----

/** The Luhn checksum: catches most single-digit typos and swapped digits. */
function luhnOk(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

function cardNumberProblem(typed: string): string | null {
  const digits = onlyDigits(typed);
  if (!digits) return "Enter your card number.";
  if (digits.length < 12) return "Enter the full card number.";
  if (!luhnOk(digits)) return "That card number isn't valid. Check the digits.";
  return null;
}

function parseExpiry(typed: string): { month: number; year: number } | null {
  const m = /^\s*(\d{1,2})\s*\/\s*(\d{2}|\d{4})\s*$/.exec(typed);
  if (!m) return null;
  const year = m[2]!.length === 2 ? 2000 + Number(m[2]) : Number(m[2]);
  return { month: Number(m[1]), year };
}

function expiryProblem(typed: string, now = new Date()): string | null {
  const e = parseExpiry(typed);
  if (!e) return "Enter the expiry as MM/YY.";
  if (e.month < 1 || e.month > 12) return "Enter a month from 01 to 12.";
  // A card is good through the end of its expiry month.
  if (e.year * 12 + e.month < now.getFullYear() * 12 + now.getMonth() + 1)
    return "This card has expired.";
  return null;
}

function cvcProblem(typed: string): string | null {
  return /^\d{3,4}$/.test(typed.trim()) ? null : "Enter the 3 or 4 digit security code.";
}

const zipProblem = (typed: string) =>
  /^\d{5}(-\d{4})?$/.test(typed.trim()) ? null : "Enter a 5-digit ZIP code.";
const required = (message: string) => (typed: string) => (typed.trim() ? null : message);

/**
 * The card to send, or null while anything about it is wrong. The API checks
 * it all again (and that it's a test card) and says what's wrong.
 */
function cardFromForm(form: CardForm): Card | null {
  if (cardNumberProblem(form.number) || expiryProblem(form.expiry) || cvcProblem(form.cvc))
    return null;
  const expiry = parseExpiry(form.expiry)!;
  return {
    number: onlyDigits(form.number),
    exp_month: expiry.month,
    exp_year: expiry.year,
    cvc: form.cvc.trim(),
  };
}

/** The address to send, or null while a required part is missing. */
function addressFromForm(form: AddressForm): ShippingAddress | null {
  const name = form.name.trim();
  const line1 = form.line1.trim();
  const city = form.city.trim();
  const postal = form.postalCode.trim();
  if (!name || !line1 || !city || !form.state || !/^\d{5}(-\d{4})?$/.test(postal)) return null;
  const line2 = form.line2.trim();
  return {
    name,
    line1,
    ...(line2 ? { line2 } : {}),
    city,
    state: form.state,
    postal_code: postal,
    country: "US",
  };
}

type Props = {
  card: CardForm;
  onCard: (card: CardForm) => void;
  /** Merch is shipped: the address fields show only when there's merch. */
  address?: AddressForm;
  onAddress?: (address: AddressForm) => void;
};

/**
 * Card and shipping fields for checkout. The demo's card processor takes test
 * cards only, so the fields say so, and which one to use.
 */
function PaymentFields({ card, onCard, address, onAddress }: Props) {
  const id = useId();
  const field = (name: string) => `${id}-${name}`;
  // A field says what's wrong only once you've left it, not while you type.
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
  const leave = (name: string) => () =>
    setLeft((was) => (was.has(name) ? was : new Set(was).add(name)));
  /** Props that mark a field wrong and point to its message; the message itself. */
  const check = (name: string, problem: string | null, describedBy?: string) => {
    const shown = left.has(name) ? problem : null;
    return {
      props: {
        onBlur: leave(name),
        "aria-invalid": shown ? (true as const) : undefined,
        "aria-describedby": shown ? field(`${name}-error`) : describedBy,
      },
      message: shown ? (
        <p className="field-error" id={field(`${name}-error`)}>
          {shown}
        </p>
      ) : null,
    };
  };
  const number = check("number", cardNumberProblem(card.number), field("test-cards"));
  const expiry = check("expiry", expiryProblem(card.expiry));
  const cvc = check("cvc", cvcProblem(card.cvc));
  const name = check("name", required("Enter the name to ship to.")(address?.name ?? ""));
  const line1 = check("line1", required("Enter the street address.")(address?.line1 ?? ""));
  const city = check("city", required("Enter the city.")(address?.city ?? ""));
  const zip = check("zip", zipProblem(address?.postalCode ?? ""));
  return (
    <div className="payment">
      <fieldset className="payment-fields">
        <legend>Pay by card</legend>
        <p className="hint" id={field("test-cards")}>
          Test cards only: use 4242 4242 4242 4242, any future date and any 3 digits. Never enter a
          real card.
        </p>
        <label htmlFor={field("number")}>Card number</label>
        <input
          id={field("number")}
          name="cc-number"
          autoComplete="cc-number"
          inputMode="numeric"
          spellCheck={false}
          maxLength={23}
          placeholder="4242 4242 4242 4242"
          {...number.props}
          value={card.number}
          onChange={(e) => onCard({ ...card, number: formatCardNumber(e.target.value) })}
        />
        {number.message}
        <div className="payment-row">
          <div>
            <label htmlFor={field("expiry")}>Expiry (MM/YY)</label>
            <input
              id={field("expiry")}
              name="cc-exp"
              autoComplete="cc-exp"
              inputMode="numeric"
              maxLength={7}
              placeholder="12/30"
              {...expiry.props}
              value={card.expiry}
              onChange={(e) => onCard({ ...card, expiry: formatExpiry(e.target.value) })}
            />
            {expiry.message}
          </div>
          <div>
            <label htmlFor={field("cvc")}>Security code</label>
            <input
              id={field("cvc")}
              name="cc-csc"
              autoComplete="cc-csc"
              inputMode="numeric"
              maxLength={4}
              placeholder="123"
              {...cvc.props}
              value={card.cvc}
              onChange={(e) => onCard({ ...card, cvc: formatCvc(e.target.value) })}
            />
            {cvc.message}
          </div>
        </div>
      </fieldset>
      {address && onAddress && (
        <fieldset className="payment-fields">
          <legend>Ship merch to</legend>
          <label htmlFor={field("name")}>Full name</label>
          <input
            id={field("name")}
            autoComplete="shipping name"
            maxLength={100}
            {...name.props}
            value={address.name}
            onChange={(e) => onAddress({ ...address, name: e.target.value })}
          />
          {name.message}
          <label htmlFor={field("line1")}>Street address</label>
          <input
            id={field("line1")}
            autoComplete="shipping address-line1"
            maxLength={100}
            {...line1.props}
            value={address.line1}
            onChange={(e) => onAddress({ ...address, line1: e.target.value })}
          />
          {line1.message}
          <label htmlFor={field("line2")}>Apartment, suite (optional)</label>
          <input
            id={field("line2")}
            autoComplete="shipping address-line2"
            maxLength={100}
            value={address.line2}
            onChange={(e) => onAddress({ ...address, line2: e.target.value })}
          />
          <label htmlFor={field("city")}>City</label>
          <input
            id={field("city")}
            autoComplete="shipping address-level2"
            maxLength={60}
            {...city.props}
            value={address.city}
            onChange={(e) => onAddress({ ...address, city: e.target.value })}
          />
          {city.message}
          <div className="payment-row">
            <div>
              <label htmlFor={field("state")}>State</label>
              <select
                id={field("state")}
                autoComplete="shipping address-level1"
                value={address.state}
                onChange={(e) => onAddress({ ...address, state: e.target.value })}
              >
                <option value="">Choose…</option>
                {US_STATES.map((state) => (
                  <option key={state} value={state}>
                    {state}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={field("zip")}>ZIP code</label>
              <input
                id={field("zip")}
                autoComplete="shipping postal-code"
                inputMode="numeric"
                maxLength={10}
                {...zip.props}
                value={address.postalCode}
                onChange={(e) => onAddress({ ...address, postalCode: formatZip(e.target.value) })}
              />
              {zip.message}
            </div>
          </div>
        </fieldset>
      )}
    </div>
  );
}

export type CardCheckout = {
  /** False while the card (and address, for merch) isn't filled in. */
  ready: boolean;
  /** What to send with the order; undefined when card checkout is off or not ready. */
  payment: Payment | undefined;
  /** The fields to show; null when card checkout is off. */
  fields: ReactNode;
};

/**
 * Card checkout for one page: the fields, and what they add up to. `on` is
 * the card_checkout flag for a signed-in buyer; `ships` is whether the
 * basket has merch.
 */
export function useCardCheckout(on: boolean, ships: boolean): CardCheckout {
  const [card, setCard] = useState(EMPTY_CARD);
  const [address, setAddress] = useState(EMPTY_ADDRESS);
  if (!on) return { ready: true, payment: undefined, fields: null };
  const cardIn = cardFromForm(card);
  const shipTo = ships ? addressFromForm(address) : null;
  const ready = cardIn !== null && (!ships || shipTo !== null);
  return {
    ready,
    payment: ready && cardIn ? { card: cardIn, ...(shipTo ? { shipTo } : {}) } : undefined,
    fields: (
      <PaymentFields
        card={card}
        onCard={setCard}
        {...(ships ? { address, onAddress: setAddress } : {})}
      />
    ),
  };
}
