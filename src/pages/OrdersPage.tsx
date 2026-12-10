import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link, Navigate, useLocation, useParams } from "react-router";
import { api, ORDERS_PER_PAGE, type Order } from "../api/client";
import { required, useAuth } from "../auth";
import { CancelOrder } from "../components/CancelOrder";
import { DateBadge } from "../components/DateBadge";
import { isNotFound, LoadError, Loading, NotThere } from "../components/Status";
import { loadErrorMessage } from "../lib/errors";
import { hueClass } from "../lib/eventStyle";
import { formatCents, formatDateTime, formatEventTime, pluralize } from "../lib/format";
import { usePageTitle } from "../lib/page";
import { parseId } from "../lib/ids";
import { isPlanted } from "../lib/plantedBug";

export function OrdersPage() {
  usePageTitle("My orders");
  const { credential } = useAuth();
  // A page at a time: a buyer with more than one page reaches the older ones
  // with "Show older orders" (it used to stop at the first 50).
  const orders = useInfiniteQuery({
    queryKey: ["orders", credential],
    queryFn: ({ pageParam, signal }) => api.listOrders(required(credential), signal, pageParam),
    initialPageParam: 0,
    getNextPageParam: (last, all) =>
      last.items.length === ORDERS_PER_PAGE ? all.length * ORDERS_PER_PAGE : undefined,
    enabled: Boolean(credential),
  });

  if (!credential) return <Navigate to="/signin?next=/orders" replace />;
  if (orders.isPending) return <Loading label="Loading your orders…" />;
  if (orders.isError) return <LoadError error={orders.error} />;
  const newestFirst = orders.data.pages.flatMap((page) => page.items);
  // Planted for the exploration benchmark (round 2); see plantedBug.ts.
  const items = isPlanted("orders-oldest-first") ? [...newestFirst].reverse() : newestFirst;

  return (
    <>
      <section className="intro">
        <h1>My orders</h1>
        <p className="muted">Every order you've placed, newest first.</p>
      </section>
      {items.length === 0 ? (
        <p>
          You haven't bought anything yet. <Link to="/">Browse events</Link>.
        </p>
      ) : (
        <ul className="order-list">
          {items.map((order) => (
            <li key={order.id} className="card order-card" data-testid="order-row">
              <div>
                <Link to={`/orders/${order.id}`} className="stretched order-link">
                  Order #{order.id}
                </Link>
                {order.status === "cancelled" && (
                  <span className="chip cancelled-chip">Cancelled</span>
                )}
                <p className="muted small">
                  Reference <span className="reference">{order.reference}</span>
                </p>
                {order.items.length > 0 && (
                  <p className="muted">
                    {pluralize(order.items.length, "seat")}:{" "}
                    {order.items.map((i) => i.label).join(", ")}
                  </p>
                )}
                {(order.products ?? []).length > 0 && (
                  <p className="muted">
                    {(order.products ?? []).map((p) => `${p.name} × ${p.quantity}`).join(", ")}
                  </p>
                )}
                <p className="muted small">Placed {formatDateTime(order.created_at)}</p>
              </div>
              <p className={`order-amount${order.status === "cancelled" ? " refunded" : ""}`}>
                {formatCents(order.total_cents)}
                {order.status === "cancelled" && <span className="small muted">refunded</span>}
              </p>
            </li>
          ))}
        </ul>
      )}
      {orders.hasNextPage && (
        <p>
          <button
            type="button"
            onClick={() => void orders.fetchNextPage()}
            disabled={orders.isFetchingNextPage}
          >
            {orders.isFetchingNextPage ? "Loading…" : "Show older orders"}
          </button>
        </p>
      )}
    </>
  );
}

export function OrderPage() {
  const rawId = useParams().orderId;
  const parsedId = parseId(rawId);
  const orderId = parsedId ?? 0;
  usePageTitle(parsedId === null ? undefined : `Order #${orderId}`);
  const { credential } = useAuth();
  const location = useLocation();
  const state = location.state as {
    justBought?: boolean;
    event?: { id: number; name: string; venue: string; starts_at: string; time_zone?: string };
  } | null;
  const justBought = Boolean(state?.justBought);
  const event = state?.event;

  const order = useQuery({
    queryKey: ["orders", credential, orderId],
    queryFn: ({ signal }) => api.getOrder(orderId, required(credential), signal),
    enabled: Boolean(credential) && parsedId !== null,
  });

  const allOrders = { to: "/orders", label: "See all your orders" };
  if (parsedId === null) {
    return (
      <NotThere title="Order not found" back={allOrders}>
        That isn't a valid order.
      </NotThere>
    );
  }
  if (!credential) return <Navigate to={`/signin?next=/orders/${orderId}`} replace />;
  if (order.isPending) return <Loading label="Loading order…" />;
  if (order.isError && isNotFound(order.error)) {
    return (
      <NotThere title="Order not found" back={allOrders}>
        {loadErrorMessage(order.error)}
      </NotThere>
    );
  }
  if (order.isError) return <LoadError error={order.error} />;

  return (
    <>
      {/* Cancelled since: the thanks would contradict "Cancelled on ..." below. */}
      {justBought && order.data.status !== "cancelled" && (
        <p role="status" className="success" data-testid="order-confirmation">
          <svg className="success-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
            <path d="M3.5 8.5l3 3 6-7" />
          </svg>
          Thanks! Your order is confirmed.
        </p>
      )}
      <article className="ticket">
        {event && (
          <div className={`ticket-band ${hueClass(event.id)}`}>
            <DateBadge iso={event.starts_at} timeZone={event.time_zone} />
            <div>
              <p className="ticket-event">{event.name}</p>
              <p className="ticket-meta">
                {event.venue} · {formatEventTime(event.starts_at, event.time_zone)}
              </p>
            </div>
          </div>
        )}
        <div className="ticket-body">
          <h1>Order #{order.data.id}</h1>
          <p className="muted">Placed {formatDateTime(order.data.created_at)}</p>
          <p className="order-reference">
            Reference{" "}
            <strong className="reference" data-testid="order-reference">
              {order.data.reference}
            </strong>
            <span className="muted small"> Quote this if you contact support.</span>
          </p>
          <table className="order-table">
            <caption className="visually-hidden">What's in this order</caption>
            <thead>
              <tr>
                {/* "Seat" only when every row is a seat. */}
                <th scope="col">{(order.data.products ?? []).length > 0 ? "Item" : "Seat"}</th>
                <th scope="col">Price</th>
              </tr>
            </thead>
            <tbody>
              {order.data.items.map((item) => (
                <tr key={item.seat_id}>
                  <td>{item.label}</td>
                  <td>{formatCents(item.price_cents)}</td>
                </tr>
              ))}
              {(order.data.products ?? []).map((line) => (
                <tr key={`product-${line.product_id}`}>
                  <td>
                    {line.name} × {line.quantity}
                  </td>
                  <td>{formatCents(line.price_cents * line.quantity)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              {order.data.discount_cents > 0 && (
                <tr className="discount-row">
                  <th scope="row">Discount ({order.data.promo_code})</th>
                  <td>−{formatCents(order.data.discount_cents)}</td>
                </tr>
              )}
              <tr>
                <th scope="row">Total</th>
                <td data-testid="order-detail-total">{formatCents(order.data.total_cents)}</td>
              </tr>
            </tfoot>
          </table>
          {(order.data.payment || order.data.shipping_address) && (
            <dl className="order-extras">
              {order.data.payment && (
                <>
                  <dt>Paid with</dt>
                  <dd data-testid="order-payment">
                    {cardBrand(order.data.payment.brand)} ending {order.data.payment.last4}
                  </dd>
                </>
              )}
              {order.data.shipping_address && (
                <>
                  <dt>Ships to</dt>
                  <dd data-testid="order-shipping">
                    <Address address={order.data.shipping_address} />
                  </dd>
                </>
              )}
            </dl>
          )}
        </div>
        <div className="ticket-foot">
          <CancelOrder order={order.data} credential={credential} />
        </div>
      </article>
      <p className="after-ticket">
        <Link to="/orders">All my orders</Link> <Link to="/">Find another event</Link>
      </p>
    </>
  );
}

const BRANDS: Record<string, string> = {
  visa: "Visa",
  mastercard: "Mastercard",
  amex: "American Express",
  discover: "Discover",
};

/** "Visa", from the API's "visa". */
function cardBrand(brand: string): string {
  return BRANDS[brand] ?? brand;
}

function Address({ address }: { address: NonNullable<Order["shipping_address"]> }) {
  return (
    <address>
      {address.name}
      <br />
      {address.line1}
      {address.line2 && (
        <>
          <br />
          {address.line2}
        </>
      )}
      <br />
      {address.city}, {address.state} {address.postal_code}
    </address>
  );
}
