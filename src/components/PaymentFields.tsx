import { useId, useState, type ReactNode } from "react";
import type { Card, Payment, ShippingAddress } from "../api/client";

/** The card as typed. Only ever in this page's memory: never stored, never in the URL. */
export type CardForm = { number: string; expiry: string; cvc: string };
export type AddressForm = {
  name: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  postalCode: string;
};

export const EMPTY_CARD: CardForm = { number: "", expiry: "", cvc: "" };
export const EMPTY_ADDRESS: AddressForm = {
  name: "",
  line1: "",
  line2: "",
  city: "",
  state: "",
  postalCode: "",
};

/** US states, DC and the territories, as the API takes them. */
export const US_STATES = [
  "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "DC", "FL", "GA", "HI", "ID", "IL", "IN",
  "IA", "KS", "KY", "LA", "ME", "MD", "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH",
  "NJ", "NM", "NY", "NC", "ND", "OH", "OK", "OR", "PA", "RI", "SC", "SD", "TN", "TX", "UT",
  "VT", "VA", "WA", "WV", "WI", "WY", "PR", "GU", "VI", "AS", "MP",
]; // prettier-ignore

/**
 * The card to send, or null while it isn't filled in. Only the shape is
 * checked here; the API checks the rest (the checksum, that it's a test
 * card, the expiry) and says what's wrong.
 */
export function cardFromForm(form: CardForm): Card | null {
  const digits = form.number.replace(/[\s-]/g, "");
  const expiry = /^\s*(\d{1,2})\s*\/\s*(\d{2}|\d{4})\s*$/.exec(form.expiry);
  const cvc = form.cvc.trim();
  if (!/^\d{12,19}$/.test(digits) || !expiry || !/^\d{3,4}$/.test(cvc)) return null;
  const month = Number(expiry[1]);
  const year = expiry[2]!.length === 2 ? 2000 + Number(expiry[2]) : Number(expiry[2]);
  if (month < 1 || month > 12) return null;
  return { number: digits, exp_month: month, exp_year: year, cvc };
}

/** The address to send, or null while a required part is missing. */
export function addressFromForm(form: AddressForm): ShippingAddress | null {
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
export function PaymentFields({ card, onCard, address, onAddress }: Props) {
  const id = useId();
  const field = (name: string) => `${id}-${name}`;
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
          aria-describedby={field("test-cards")}
          value={card.number}
          onChange={(e) => onCard({ ...card, number: e.target.value })}
        />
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
              value={card.expiry}
              onChange={(e) => onCard({ ...card, expiry: e.target.value })}
            />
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
              value={card.cvc}
              onChange={(e) => onCard({ ...card, cvc: e.target.value })}
            />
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
            value={address.name}
            onChange={(e) => onAddress({ ...address, name: e.target.value })}
          />
          <label htmlFor={field("line1")}>Street address</label>
          <input
            id={field("line1")}
            autoComplete="shipping address-line1"
            maxLength={100}
            value={address.line1}
            onChange={(e) => onAddress({ ...address, line1: e.target.value })}
          />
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
            value={address.city}
            onChange={(e) => onAddress({ ...address, city: e.target.value })}
          />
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
                value={address.postalCode}
                onChange={(e) => onAddress({ ...address, postalCode: e.target.value })}
              />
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
