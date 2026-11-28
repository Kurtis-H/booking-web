import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api, type Order } from "../api/client";
import { cancelErrorMessage } from "../lib/errors";
import { formatCents, formatDateTime } from "../lib/format";

type Props = { order: Order; apiKey: string };

/**
 * Cancelling an order: what the deadline is, a confirm step that says what
 * happens (refund, seats back on sale), and the outcome. Nothing is cancelled
 * until the buyer confirms.
 */
export function CancelOrder({ order, apiKey }: Props) {
  const queryClient = useQueryClient();
  // When the page was opened; the API has the final say on the deadline.
  const [now] = useState(() => Date.now());
  const [confirming, setConfirming] = useState(false);
  const cancel = useMutation({
    mutationFn: () => api.cancelOrder(order.id, apiKey),
    onSuccess: (cancelled) => {
      queryClient.setQueryData(["orders", apiKey, order.id], cancelled);
      void queryClient.invalidateQueries({ queryKey: ["orders", apiKey], exact: true });
      setConfirming(false);
    },
  });

  if (order.status === "cancelled") {
    return (
      <div className="cancel-box cancelled" data-testid="order-cancelled">
        <p>
          <strong>Cancelled</strong>
          {order.cancelled_at && <> on {formatDateTime(order.cancelled_at)}</>}.{" "}
          {formatCents(order.refund_cents)} refunded to your card.
        </p>
        {cancel.isSuccess && (
          <p role="status" className="visually-hidden">
            Order cancelled. {formatCents(order.refund_cents)} will be refunded.
          </p>
        )}
      </div>
    );
  }

  const deadline = order.cancel_by ? Date.parse(order.cancel_by) : null;
  if (deadline !== null && deadline <= now) {
    return (
      <div className="cancel-box">
        <p className="muted">
          Cancellations closed {formatDateTime(order.cancel_by!)}, 24 hours before the event. If
          something's wrong, contact support and quote your reference.
        </p>
      </div>
    );
  }

  const items =
    order.items.length > 0 ? "Your seats go back on sale" : "The items go back in stock";
  return (
    <div className="cancel-box">
      {!confirming ? (
        <div className="cancel-row">
          <p className="muted">
            {order.cancel_by
              ? `Free cancellation until ${formatDateTime(order.cancel_by)}.`
              : "You can cancel this order for a full refund."}
          </p>
          <button type="button" className="danger-quiet" onClick={() => setConfirming(true)}>
            Cancel order
          </button>
        </div>
      ) : (
        <div className="cancel-confirm" role="group" aria-labelledby="cancel-question">
          <p id="cancel-question">
            <strong>Cancel this order?</strong> You'll be refunded {formatCents(order.total_cents)}.{" "}
            {items}, and this can't be undone.
          </p>
          <div className="cancel-actions">
            <button
              type="button"
              className="danger"
              disabled={cancel.isPending}
              onClick={() => cancel.mutate()}
            >
              {cancel.isPending ? "Cancelling…" : "Yes, cancel and refund"}
            </button>
            <button
              type="button"
              className="secondary"
              disabled={cancel.isPending}
              onClick={() => {
                cancel.reset();
                setConfirming(false);
              }}
            >
              Keep my order
            </button>
          </div>
        </div>
      )}
      {cancel.isError && (
        <p role="alert" className="error">
          {cancelErrorMessage(cancel.error)}
        </p>
      )}
    </div>
  );
}
