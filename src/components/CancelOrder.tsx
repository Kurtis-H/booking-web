import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { api, ApiError, type AuthCredential, type Order } from "../api/client";
import { cancelErrorMessage } from "../lib/errors";
import { formatCents, formatDateTime } from "../lib/format";
import { isPlanted } from "../lib/plantedBug";

type Props = { order: Order; credential: AuthCredential };

/**
 * Cancelling an order: what the deadline is, a confirm step that says what
 * happens (refund, seats back on sale), and the outcome. Nothing is cancelled
 * until the buyer confirms.
 */
export function CancelOrder({ order, credential }: Props) {
  const queryClient = useQueryClient();
  // When the page was opened; the API has the final say on the deadline.
  const [now] = useState(() => Date.now());
  const [confirming, setConfirming] = useState(false);
  // Focus follows the flow (WCAG 2.4.3): the button that opened the confirm
  // step disappears, so focus moves to its first choice; backing out returns
  // it to the button; the outcome takes it once the order is cancelled.
  const openButton = useRef<HTMLButtonElement>(null);
  const confirmButton = useRef<HTMLButtonElement>(null);
  const outcome = useRef<HTMLDivElement>(null);
  const backedOut = useRef(false);
  useEffect(() => {
    if (confirming) confirmButton.current?.focus();
    else if (backedOut.current) openButton.current?.focus();
  }, [confirming]);
  const sending = useRef(false);
  const cancel = useMutation({
    mutationFn: () => api.cancelOrder(order.id, credential),
    onSuccess: (cancelled) => {
      backedOut.current = false;
      queryClient.setQueryData(["orders", credential, order.id], cancelled);
      void queryClient.invalidateQueries({ queryKey: ["orders", credential], exact: true });
      setConfirming(false);
    },
    // Already cancelled (another tab, support) or past the deadline: the order
    // on screen is out of date, so fetch it again and close the confirm step.
    onError: (error) => {
      // Planted for the exploration benchmark; see plantedBug.ts.
      if (isPlanted("stale-cancel")) return;
      if (error instanceof ApiError && error.status === 409) {
        setConfirming(false);
        void queryClient.invalidateQueries({ queryKey: ["orders", credential, order.id] });
      }
    },
  });

  if (order.status === "cancelled") {
    return (
      <div
        className="cancel-box cancelled"
        data-testid="order-cancelled"
        ref={(el) => {
          outcome.current = el;
          // Only when it was just cancelled here, not on opening a cancelled order.
          if (el && cancel.isSuccess && document.activeElement !== el) el.focus();
        }}
        tabIndex={-1}
      >
        <p>
          <strong>Cancelled</strong>
          {order.cancelled_at && <> on {formatDateTime(order.cancelled_at)}</>}.{" "}
          {formatCents(order.refund_cents)} refunded to your card.
        </p>
        {cancel.isError && <p role="status">{cancelErrorMessage(cancel.error)}</p>}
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
              ? `Free cancellation until ${formatDateTime(shownDeadline(order.cancel_by))}.`
              : "You can cancel this order for a full refund."}
          </p>
          <button
            type="button"
            className="danger-quiet"
            ref={openButton}
            onClick={() => setConfirming(true)}
          >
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
              ref={confirmButton}
              disabled={cancel.isPending}
              onClick={() => {
                // A double click lands both clicks before the button can
                // re-render as disabled: the ref stops the second.
                if (sending.current) return;
                sending.current = true;
                cancel.mutate(undefined, { onSettled: () => (sending.current = false) });
              }}
            >
              {cancel.isPending ? "Cancelling…" : "Yes, cancel and refund"}
            </button>
            <button
              type="button"
              className="secondary"
              disabled={cancel.isPending}
              onClick={() => {
                cancel.reset();
                backedOut.current = true;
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

/** The deadline as shown; a day late when the round-2 bug is planted (plantedBug.ts). */
function shownDeadline(iso: string): string {
  return isPlanted("cancel-deadline")
    ? new Date(Date.parse(iso) + 24 * 60 * 60 * 1000).toISOString()
    : iso;
}
