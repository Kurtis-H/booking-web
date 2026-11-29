import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Navigate, useSearchParams } from "react-router";
import {
  ApiError,
  api,
  type AuthCredential,
  type SupportBuyer,
  type SupportOrder,
} from "../api/client";
import { useAuth } from "../auth";
import { Loading } from "../components/Status";
import { cancelErrorMessage, loadErrorMessage } from "../lib/errors";
import { formatCents, formatDateTime, pluralize } from "../lib/format";
import { usePageTitle } from "../lib/page";

/**
 * The support console: an internal page for support staff. Look up an order
 * by the reference a buyer quotes, then the buyer's other orders and the
 * seats they hold. The API records every lookup; this page says so.
 */
export function SupportPage() {
  usePageTitle("Support console");
  const { credential } = useAuth();
  const [params, setParams] = useSearchParams();
  const reference = params.get("ref")?.trim() ?? "";
  const buyerId = Number(params.get("buyer"));

  if (!credential) return <Navigate to="/signin?next=/support" replace />;

  const showOrder = (ref: string) => setParams({ ref });
  const showBuyer = (id: number) => setParams({ buyer: String(id) });

  return (
    <div className="support">
      <section className="intro support-intro">
        <h1>Support console</h1>
        <p className="muted">
          Find a buyer's order by the reference on their order page. Every lookup is recorded with
          your name.
        </p>
      </section>
      <SearchForm key={reference} initial={reference} onSearch={showOrder} />
      {reference && (
        <OrderResult reference={reference} credential={credential} onBuyer={showBuyer} />
      )}
      {!reference && Number.isInteger(buyerId) && buyerId > 0 && (
        <BuyerResult buyerId={buyerId} credential={credential} onOrder={showOrder} />
      )}
    </div>
  );
}

function SearchForm({ initial, onSearch }: { initial: string; onSearch: (ref: string) => void }) {
  const [value, setValue] = useState(initial);
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (value.trim()) onSearch(value.trim());
  };
  return (
    <form className="card support-search" role="search" onSubmit={onSubmit}>
      <label htmlFor="support-ref">Order reference</label>
      <div className="support-search-row">
        <input
          id="support-ref"
          name="ref"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="BK-7Q4M-2X9C"
          autoComplete="off"
          spellCheck={false}
          aria-describedby="support-ref-hint"
        />
        <button type="submit" className="primary">
          Find order
        </button>
      </div>
      <p id="support-ref-hint" className="muted small">
        Case, spaces and dashes don't matter.
      </p>
    </form>
  );
}

/** What went wrong with a lookup, in words support can act on. */
function lookupError(error: unknown, what: string): string {
  if (error instanceof ApiError) {
    if (error.status === 403) return "This page is for support staff. You're signed in as a buyer.";
    if (error.status === 404) return what;
  }
  return loadErrorMessage(error);
}

function OrderResult({
  reference,
  credential,
  onBuyer,
}: {
  reference: string;
  credential: AuthCredential;
  onBuyer: (id: number) => void;
}) {
  const order = useQuery({
    queryKey: ["support", "order", reference, credential],
    queryFn: ({ signal }) => api.supportOrder(reference, credential, signal),
  });
  if (order.isPending) return <Loading label="Looking up the order…" />;
  if (order.isError) {
    return (
      <p role="alert" className="error support-error">
        {lookupError(
          order.error,
          `No order matches ${reference}. Check the reference with the buyer: it's at the top of their order page.`,
        )}
      </p>
    );
  }
  return <OrderCard order={order.data} credential={credential} onBuyer={onBuyer} />;
}

function OrderCard({
  order,
  credential,
  onBuyer,
}: {
  order: SupportOrder;
  credential: AuthCredential;
  onBuyer: (id: number) => void;
}) {
  const products = order.products ?? [];
  return (
    <div className="support-result">
      <article className="card support-order" aria-labelledby="support-order-title">
        <header className="support-order-head">
          <div>
            <p className="muted small">Order #{order.id}</p>
            <h2 id="support-order-title" className="reference" data-testid="support-reference">
              {order.reference}
            </h2>
          </div>
          <div className="support-order-when">
            {order.status === "cancelled" && (
              <span className="chip cancelled-chip" data-testid="support-status">
                Cancelled
              </span>
            )}
            <p className="muted small">Placed {formatDateTime(order.created_at)}</p>
          </div>
        </header>
        <table className="order-table">
          <caption className="visually-hidden">What's in this order</caption>
          <thead>
            <tr>
              <th scope="col">{products.length > 0 ? "Item" : "Seat"}</th>
              <th scope="col">Price</th>
            </tr>
          </thead>
          <tbody>
            {order.items.map((item) => (
              <tr key={item.seat_id}>
                <td>
                  Seat {item.label} <span className="muted small">(seat id {item.seat_id})</span>
                </td>
                <td>{formatCents(item.price_cents)}</td>
              </tr>
            ))}
            {products.map((line) => (
              <tr key={`product-${line.product_id}`}>
                <td>
                  {line.name} × {line.quantity}
                </td>
                <td>{formatCents(line.price_cents * line.quantity)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            {order.discount_cents > 0 && (
              <tr className="discount-row">
                <th scope="row">Discount ({order.promo_code})</th>
                <td>−{formatCents(order.discount_cents)}</td>
              </tr>
            )}
            <tr>
              <th scope="row">Paid</th>
              <td data-testid="support-total">{formatCents(order.total_cents)}</td>
            </tr>
            {order.status === "cancelled" && (
              <tr className="refund-row">
                <th scope="row">
                  Refunded{order.cancelled_at && ` ${formatDateTime(order.cancelled_at)}`}
                </th>
                <td>{formatCents(order.refund_cents)}</td>
              </tr>
            )}
          </tfoot>
        </table>
        {order.status === "paid" && <SupportCancel order={order} credential={credential} />}
      </article>
      <aside className="card support-buyer" aria-labelledby="support-buyer-title">
        <h2 id="support-buyer-title">Buyer</h2>
        <p className="support-buyer-name">{order.buyer.name}</p>
        <p className="muted small">Buyer id {order.buyer.id}</p>
        <button type="button" className="secondary" onClick={() => onBuyer(order.buyer.id)}>
          Orders and holds
        </button>
      </aside>
    </div>
  );
}

/** Support cancels for a buyer: a reason is required, and goes in the audit log. */
function SupportCancel({ order, credential }: { order: SupportOrder; credential: AuthCredential }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [now] = useState(() => Date.now());
  // Opening the form moves focus to the reason, its first field (WCAG 2.4.3).
  const reasonField = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (open) reasonField.current?.focus();
  }, [open]);
  const pastDeadline = order.cancel_by ? Date.parse(order.cancel_by) <= now : false;
  const cancel = useMutation({
    mutationFn: () => api.supportCancel(order.reference, reason.trim(), credential),
    onSuccess: (cancelled) => {
      queryClient.setQueryData(["support", "order", order.reference, credential], cancelled);
      void queryClient.invalidateQueries({ queryKey: ["support", "buyer"] });
    },
  });
  if (!open) {
    return (
      <div className="support-cancel">
        <button type="button" className="danger-quiet" onClick={() => setOpen(true)}>
          Cancel for buyer
        </button>
      </div>
    );
  }
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (reason.trim().length >= 3) cancel.mutate();
  };
  return (
    <form className="support-cancel cancel-confirm" onSubmit={onSubmit}>
      <p>
        <strong>Cancel {order.reference}</strong> and refund {formatCents(order.total_cents)}.
        {pastDeadline && " The buyer's deadline has passed, so this is a goodwill exception."}
      </p>
      <label htmlFor="cancel-reason">Reason (kept in the audit log)</label>
      <textarea
        ref={reasonField}
        id="cancel-reason"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        rows={2}
        maxLength={200}
        required
        minLength={3}
      />
      <div className="cancel-actions">
        <button
          type="submit"
          className="danger"
          disabled={cancel.isPending || reason.trim().length < 3}
        >
          {cancel.isPending ? "Cancelling…" : "Cancel and refund"}
        </button>
        <button type="button" className="secondary" onClick={() => setOpen(false)}>
          Back
        </button>
      </div>
      {cancel.isError && (
        <p role="alert" className="error">
          {cancelErrorMessage(cancel.error)}
        </p>
      )}
    </form>
  );
}

function BuyerResult({
  buyerId,
  credential,
  onOrder,
}: {
  buyerId: number;
  credential: AuthCredential;
  onOrder: (ref: string) => void;
}) {
  const buyer = useQuery({
    queryKey: ["support", "buyer", buyerId, credential],
    queryFn: ({ signal }) => api.supportBuyer(buyerId, credential, signal),
  });
  if (buyer.isPending) return <Loading label="Looking up the buyer…" />;
  if (buyer.isError) {
    return (
      <p role="alert" className="error support-error">
        {lookupError(buyer.error, `There's no buyer with id ${buyerId}.`)}
      </p>
    );
  }
  return <BuyerCard buyer={buyer.data} onOrder={onOrder} />;
}

/** "in 6 min", "in under a minute": how long a hold has left, as of loading. */
export function holdLeft(expiresAt: string, now = Date.now()): string {
  const minutes = Math.floor((Date.parse(expiresAt) - now) / 60_000);
  return minutes < 1 ? "under a minute" : `${minutes} min`;
}

function BuyerCard({ buyer, onOrder }: { buyer: SupportBuyer; onOrder: (ref: string) => void }) {
  return (
    <div className="support-buyer-view">
      <header className="card support-buyer-head">
        <div>
          <h2>{buyer.name}</h2>
          <p className="muted small">Buyer id {buyer.id}</p>
        </div>
        <p className="support-count">
          {pluralize(buyer.order_count, "order")}
          {buyer.order_count > buyer.orders.length && (
            <span className="muted small"> (newest {buyer.orders.length} shown)</span>
          )}
        </p>
      </header>

      <section className="card support-section" aria-labelledby="holds-title">
        <h3 id="holds-title">Seats held right now</h3>
        {buyer.holds.length === 0 ? (
          <p className="muted">None. Seats a buyer holds show here until the hold ends.</p>
        ) : (
          <ul className="support-holds">
            {buyer.holds.map((hold) => (
              <li key={hold.seat_id} data-testid="support-hold">
                <span>
                  <strong>Seat {hold.label}</strong>, {hold.event_name}
                </span>
                <span className="muted small">ends in {holdLeft(hold.expires_at)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card support-section" aria-labelledby="orders-title">
        <h3 id="orders-title">Orders</h3>
        {buyer.orders.length === 0 ? (
          <p className="muted">This buyer hasn't placed an order.</p>
        ) : (
          <div className="table-scroll">
            <table className="order-table support-orders">
              <caption className="visually-hidden">The buyer's orders, newest first</caption>
              <thead>
                <tr>
                  <th scope="col">Reference</th>
                  <th scope="col">Placed</th>
                  <th scope="col">Seats</th>
                  <th scope="col">Items</th>
                  <th scope="col">Promo code</th>
                  <th scope="col">Status</th>
                  <th scope="col">Paid</th>
                </tr>
              </thead>
              <tbody>
                {buyer.orders.map((order) => (
                  <tr key={order.id}>
                    <td>
                      <button
                        type="button"
                        className="link-button reference"
                        onClick={() => onOrder(order.reference)}
                      >
                        {order.reference}
                      </button>
                    </td>
                    <td>{formatDateTime(order.created_at)}</td>
                    <td>{order.seat_count}</td>
                    <td>{order.product_count}</td>
                    <td>{order.promo_code ?? <span className="muted">None</span>}</td>
                    <td>
                      {order.status === "cancelled" ? (
                        <span className="chip cancelled-chip">Cancelled</span>
                      ) : (
                        "Paid"
                      )}
                    </td>
                    <td>{formatCents(order.total_cents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
