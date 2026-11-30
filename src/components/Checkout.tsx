import type { ReactNode } from "react";
import { Link } from "react-router";
import { formatCents } from "../lib/format";
import { PromoField } from "./PromoField";

type Props = {
  /** Signed out, the buy button is a link to sign in that comes back to `signInNext`. */
  signedIn: boolean;
  signInNext: string;
  /** Anything in the basket yet. */
  hasItems: boolean;
  /** The button's words when there is something to buy, such as "Buy 2 seats". */
  buyLabel: string;
  /** The button's words when the basket is empty, such as "Select seats to buy". */
  emptyLabel: string;
  totalCents: number;
  notice: string | null;
  pending: boolean;
  onBuy: () => void;
  /** Card checkout's fields, and whether they're filled in; leave out when it's off. */
  card?: { fields: ReactNode; ready: boolean };
  /** The promo code field, when promo codes are on and there's something to discount. */
  promo: {
    enabled: boolean;
    applied: string | null;
    discountCents: number | undefined;
    problem: string | null;
    onApply: (code: string) => void;
    onRemove: () => void;
  };
};

/**
 * The end of a basket, the same on an event page and in the shop: the promo
 * code, the total, what went wrong, and the button to buy (or to sign in).
 */
export function Checkout({
  signedIn,
  signInNext,
  hasItems,
  buyLabel,
  emptyLabel,
  totalCents,
  notice,
  pending,
  onBuy,
  card,
  promo,
}: Props) {
  const waitingForCard = Boolean(signedIn && hasItems && card && !card.ready);
  return (
    <>
      {signedIn && hasItems && promo.enabled && (
        <PromoField
          applied={promo.applied}
          onApply={promo.onApply}
          onRemove={promo.onRemove}
          problem={promo.problem}
          discountCents={promo.discountCents}
        />
      )}
      {signedIn && hasItems && card?.fields}
      <p className="total">
        Total: <strong data-testid="order-total">{formatCents(totalCents)}</strong>
      </p>
      {notice && (
        <p role="alert" className="error">
          {notice}
        </p>
      )}
      {signedIn ? (
        <button
          type="button"
          className="primary"
          disabled={!hasItems || pending || Boolean(promo.problem) || waitingForCard}
          onClick={onBuy}
        >
          {pending ? "Placing order…" : hasItems ? buyLabel : emptyLabel}
        </button>
      ) : (
        <Link className="button primary" to={`/signin?next=${signInNext}`}>
          Sign in to buy
        </Link>
      )}
      {waitingForCard && (
        <p className="muted checkout-hint" data-testid="card-needed">
          Fill in your card{card?.fields ? " details" : ""} to buy.
        </p>
      )}
    </>
  );
}
