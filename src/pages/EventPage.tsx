import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api, ApiError, type Basket, type Payment, type Hold } from "../api/client";
import { required, useAuth } from "../auth";
import { DateBadge } from "../components/DateBadge";
import { HoldTimer } from "../components/HoldTimer";
import { ProductList } from "../components/ProductList";
import { Checkout } from "../components/Checkout";
import { useCardCheckout } from "../components/PaymentFields";
import {
  buyLabel,
  itemCount,
  productLines,
  productsCents,
  setQuantity,
  type Quantities,
} from "../lib/basket";
import { SeatMap } from "../components/SeatMap";
import { isNotFound, LoadError, Loading, NotThere } from "../components/Status";
import { Waitlist } from "../components/Waitlist";
import {
  holdErrorMessage,
  isCheckoutKeyConflict,
  loadErrorMessage,
  orderErrorMessage,
} from "../lib/errors";
import { hueClass, percentLeft } from "../lib/eventStyle";
import { formatCents, formatEventTime, pluralize } from "../lib/format";
import { MAX_SEATS_PER_ORDER, toggleSeat, totalCents } from "../lib/selection";
import { usePageTitle } from "../lib/page";
import { useFlags } from "../lib/flags";
import { useCheckoutKey } from "../lib/checkoutKey";
import { parseId } from "../lib/ids";

export const SEATS_PER_PAGE = 100;
const NOTHING: Quantities = new Map();

export function EventPage() {
  const parsedId = parseId(useParams().eventId);
  // Hooks still run for a bad id; 0 is never sent, as every query is off.
  const eventId = parsedId ?? 0;
  const { credential } = useAuth();
  const flags = useFlags();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<number[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  const event = useQuery({
    queryKey: ["event", eventId],
    queryFn: ({ signal }) => api.getEvent(eventId, signal),
    enabled: parsedId !== null,
  });
  usePageTitle(event.data?.name);

  const seats = useInfiniteQuery({
    queryKey: ["seats", eventId],
    queryFn: ({ pageParam, signal }) => api.listSeats(eventId, SEATS_PER_PAGE, pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: (last, all) =>
      last.items.length === SEATS_PER_PAGE ? all.length * SEATS_PER_PAGE : undefined,
    enabled: event.isSuccess,
  });

  // Sold seats too, so the map shows them greyed out instead of leaving gaps.
  const sold = useInfiniteQuery({
    queryKey: ["seats", eventId, "sold"],
    queryFn: ({ pageParam, signal }) =>
      api.listSeats(eventId, SEATS_PER_PAGE, pageParam, signal, "sold"),
    initialPageParam: 0,
    getNextPageParam: (last, all) =>
      last.items.length === SEATS_PER_PAGE ? all.length * SEATS_PER_PAGE : undefined,
    enabled: event.isSuccess,
  });

  // Seats someone holds (anyone, including you): they're not for sale to others.
  const held = useInfiniteQuery({
    queryKey: ["seats", eventId, "held"],
    queryFn: ({ pageParam, signal }) =>
      api.listSeats(eventId, SEATS_PER_PAGE, pageParam, signal, "held"),
    initialPageParam: 0,
    getNextPageParam: (last, all) =>
      last.items.length === SEATS_PER_PAGE ? all.length * SEATS_PER_PAGE : undefined,
    enabled: event.isSuccess,
  });

  // Your own hold, if you're signed in and have one.
  const holdKey = ["hold", eventId, credential] as const;
  const myHold = useQuery({
    queryKey: holdKey,
    queryFn: ({ signal }) => api.getHold(eventId, required(credential), signal),
    enabled: Boolean(credential) && event.isSuccess,
  });
  const hold = myHold.data ?? null;

  // When a hold arrives (on load, or after holding), select exactly its seats.
  const [syncedHold, setSyncedHold] = useState<string | null>(null);
  const holdVersion = hold ? `${hold.expires_at}:${hold.seat_ids.join(",")}` : null;
  if (holdVersion !== syncedHold) {
    setSyncedHold(holdVersion);
    if (hold) setSelected(hold.seat_ids);
  }

  const refreshSeats = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["seats", eventId] });
    void queryClient.invalidateQueries({ queryKey: ["event", eventId] });
  }, [queryClient, eventId]);

  const [holdNews, setHoldNews] = useState<string | null>(null);
  const placeHold = useMutation({
    mutationFn: (seatIds: number[]) => api.holdSeats(eventId, seatIds, required(credential)),
    onSuccess: (placed: Hold) => {
      queryClient.setQueryData(holdKey, placed);
      setNotice(null);
      setHoldNews(`${pluralize(placed.seat_ids.length, "seat")} held for you for 10 minutes.`);
      refreshSeats();
    },
    onError: (error) => {
      setNotice(holdErrorMessage(error));
      if (error instanceof ApiError && error.status === 409) setSelected(hold?.seat_ids ?? []);
      refreshSeats();
    },
  });
  const release = useMutation({
    mutationFn: () => api.releaseHold(eventId, required(credential)),
    onSuccess: () => {
      queryClient.setQueryData(holdKey, null);
      setSelected([]);
      setHoldNews("Your seats are released.");
      refreshSeats();
    },
    onError: (error) => setNotice(holdErrorMessage(error)),
  });
  const holdRanOut = useCallback(() => {
    queryClient.setQueryData(["hold", eventId, credential], null);
    setSelected([]);
    setHoldNews(null);
    setNotice(
      "Your hold ran out, so those seats are back on sale. Pick them again if they're still free.",
    );
    refreshSeats();
  }, [queryClient, eventId, credential, refreshSeats]);

  // Add-ons for this event, and how many of each are in the basket.
  const products = useQuery({
    queryKey: ["products", eventId],
    queryFn: ({ signal }) => api.eventProducts(eventId, signal),
    enabled: event.isSuccess && flags.shop,
  });
  const [quantities, setQuantities] = useState<Quantities>(new Map());
  const [promoCode, setPromoCode] = useState<string | null>(null);
  // Only what's on goes in the basket: if the shop or promo codes are switched
  // off while the buyer is choosing, what they'd picked drops out with them.
  const chosen = flags.shop ? quantities : NOTHING;
  const code = flags.promo_codes ? promoCode : null;
  const basket: Basket = { seatIds: selected, products: productLines(chosen), promoCode: code };
  const hasItems = selected.length > 0 || chosen.size > 0;

  // With a promo code, the API prices the basket (the same way an order will).
  const quote = useQuery({
    queryKey: ["quote", credential, basket],
    queryFn: ({ signal }) => api.quote(basket, required(credential), signal),
    enabled: Boolean(credential && code && hasItems),
    retry: false,
  });

  // Card checkout: seats and add-ons aren't shipped, so only a card is asked for.
  const card = useCardCheckout(Boolean(credential) && flags.card_checkout, false);

  // Every try of this basket is one purchase to the API: a retry can't buy twice.
  const checkoutKey = useCheckoutKey(basket);

  const order = useMutation({
    mutationFn: ({ bought, payment }: { bought: Basket; payment?: Payment }) =>
      api.createOrder(bought, required(credential), payment, checkoutKey),
    onSuccess: async (created) => {
      void queryClient.invalidateQueries({ queryKey: ["products"] });
      setQuantities(new Map());
      await queryClient.invalidateQueries({ queryKey: ["orders"] });
      queryClient.setQueryData(["hold", eventId, credential], null);
      void queryClient.invalidateQueries({ queryKey: ["seats", eventId] });
      void queryClient.invalidateQueries({ queryKey: ["event", eventId] });
      const bought = event.data;
      navigate(`/orders/${created.id}`, {
        state: {
          justBought: true,
          event: bought && {
            id: bought.id,
            name: bought.name,
            venue: bought.venue,
            starts_at: bought.starts_at,
            time_zone: bought.time_zone,
          },
        },
      });
    },
    onError: (error) => {
      // A feature was switched off since the page loaded: show the page as it now is.
      if (error instanceof ApiError && error.status === 403) {
        void queryClient.invalidateQueries({ queryKey: ["flags"] });
      }
      setNotice(orderErrorMessage(error));
      if (
        error instanceof ApiError &&
        (error.status === 409 || error.status === 404) &&
        !isCheckoutKeyConflict(error)
      ) {
        setSelected([]);
        void queryClient.invalidateQueries({ queryKey: ["seats", eventId] });
        void queryClient.invalidateQueries({ queryKey: ["event", eventId] });
      }
    },
  });

  const allEvents = { to: "/", label: "See all events" };
  if (parsedId === null) {
    return (
      <NotThere title="Event not found" back={allEvents}>
        That isn't a valid event.
      </NotThere>
    );
  }
  if (event.isPending) return <Loading label="Loading event…" />;
  if (event.isError && isNotFound(event.error)) {
    return (
      <NotThere title="Event not found" back={allEvents}>
        {loadErrorMessage(event.error)}
      </NotThere>
    );
  }
  if (event.isError) return <LoadError error={event.error} />;

  // Seats you hold come back as "held"; to you they're seats you can buy.
  const mine = new Set(hold?.seat_ids ?? []);
  const heldSeats = held.data?.pages.flatMap((page) => page.items) ?? [];
  const heldByOthers = heldSeats.filter((seat) => !mine.has(seat.id));
  const allSeats = [
    ...(seats.data?.pages.flatMap((page) => page.items) ?? []),
    ...heldSeats
      .filter((seat) => mine.has(seat.id))
      .map((seat) => ({ ...seat, status: "available" })),
  ];
  const holdMatchesSelection =
    hold !== null &&
    hold.seat_ids.length === selected.length &&
    hold.seat_ids.every((id) => selected.includes(id));
  const soldSeats = sold.data?.pages.flatMap((page) => page.items) ?? [];
  const seatsCents = totalCents(allSeats, selected);
  // With the shop off, add-ons aren't shown or sold (the API refuses them too).
  const addOns = flags.shop ? (products.data ?? []) : [];
  const addOnsCents = productsCents(addOns, quantities);
  const items = itemCount(chosen);
  const total = quote.data?.total_cents ?? seatsCents + addOnsCents;
  const promoProblem = quote.error ? orderErrorMessage(quote.error) : null;
  const capacity = event.data.available_seats + soldSeats.length;
  const prices = allSeats.map((seat) => seat.price_cents);

  const toggle = (seatId: number) => {
    const result = toggleSeat(selected, seatId);
    setSelected(result.selected);
    setNotice(result.error ?? null);
  };

  return (
    <>
      <p className="back">
        <Link to="/">← All events</Link>
      </p>
      <header className={`event-hero ${hueClass(event.data.id)}`}>
        <DateBadge iso={event.data.starts_at} timeZone={event.data.time_zone} />
        <div className="event-hero-text">
          <h1>{event.data.name}</h1>
          <p className="event-hero-meta">
            {event.data.venue} · {formatEventTime(event.data.starts_at, event.data.time_zone)}
          </p>
          <div className="event-hero-stats">
            <p>{pluralize(event.data.available_seats, "seat")} available</p>
            {prices.length > 0 && <p>From {formatCents(Math.min(...prices))}</p>}
          </div>
          {sold.isSuccess && capacity > 0 && (
            <div
              className="meter"
              role="meter"
              aria-label="Seats still for sale"
              aria-valuemin={0}
              aria-valuemax={capacity}
              aria-valuenow={event.data.available_seats}
            >
              <span
                className={`meter-fill w-${percentLeft(event.data.available_seats, capacity)}`}
              />
            </div>
          )}
        </div>
      </header>

      <div className="event-layout">
        <div className="event-main">
          <Waitlist
            eventId={eventId}
            soldOut={event.data.available_seats === 0}
            credential={credential}
            timeZone={event.data.time_zone}
            signInNext={`/events/${eventId}`}
          />
          <section className="card seat-panel" aria-labelledby="seats-heading">
            <h2 id="seats-heading">Choose your seats</h2>
            <p className="muted">Up to {MAX_SEATS_PER_ORDER} seats per order.</p>
            {seats.isPending && <Loading label="Loading seats…" />}
            {seats.isError && <LoadError error={seats.error} />}
            {seats.isSuccess && (
              <>
                <SeatMap
                  seats={allSeats}
                  sold={soldSeats}
                  heldByOthers={heldByOthers}
                  selected={selected}
                  onToggle={toggle}
                />
                {seats.hasNextPage && (
                  <button
                    type="button"
                    onClick={() => void seats.fetchNextPage()}
                    disabled={seats.isFetchingNextPage}
                  >
                    {seats.isFetchingNextPage ? "Loading…" : "Show more seats"}
                  </button>
                )}
              </>
            )}
          </section>

          {addOns.length > 0 && (
            <section className="card add-ons" aria-labelledby="add-ons-heading">
              <h2 id="add-ons-heading">Add-ons</h2>
              <p className="muted">
                For people with a ticket to this event: pick seats, or add these later to a ticket
                you already have.
              </p>
              <ProductList
                products={addOns}
                quantities={quantities}
                label="Add-ons for this event"
                onChange={(product, quantity) =>
                  setQuantities((current) => setQuantity(current, product, quantity))
                }
              />
            </section>
          )}

          {/* In the page, not the summary: on phones the summary is a bar
              pinned to the bottom of the screen, too small for a form. */}
          {credential && hasItems && card.fields && (
            <section className="card payment-section" aria-label="Payment">
              {card.fields}
            </section>
          )}
        </div>

        <aside
          className="card summary"
          aria-labelledby="summary-heading"
          data-testid="order-summary"
        >
          <h2 id="summary-heading">Your order</h2>
          {!hasItems ? (
            <p className="muted">No seats selected yet.</p>
          ) : (
            <ul>
              {allSeats
                .filter((seat) => selected.includes(seat.id))
                .map((seat) => (
                  <li key={seat.id}>
                    Seat {seat.label}
                    {seat.section !== "General" && ` · ${seat.section}`} ·{" "}
                    {formatCents(seat.price_cents)}
                  </li>
                ))}
              {addOns
                .filter((p) => quantities.has(p.id))
                .map((p) => (
                  <li key={`product-${p.id}`}>
                    {p.name} × {quantities.get(p.id)} ·{" "}
                    {formatCents(p.price_cents * (quantities.get(p.id) ?? 0))}
                  </li>
                ))}
            </ul>
          )}
          <Checkout
            signedIn={Boolean(credential)}
            signInNext={`/events/${eventId}`}
            hasItems={hasItems}
            buyLabel={buyLabel(selected.length, items, pluralize)}
            emptyLabel="Select seats to buy"
            totalCents={total}
            notice={notice}
            pending={order.isPending}
            onBuy={() => order.mutate({ bought: basket, payment: card.payment })}
            card={card.fields ? { ready: card.ready } : undefined}
            promo={{
              enabled: flags.promo_codes,
              applied: promoCode,
              discountCents: quote.data?.discount_cents,
              problem: promoProblem,
              onApply: setPromoCode,
              onRemove: () => setPromoCode(null),
            }}
          />
          {credential && selected.length > 0 && !holdMatchesSelection && (
            <button
              type="button"
              className="secondary"
              disabled={placeHold.isPending}
              onClick={() => placeHold.mutate(selected)}
            >
              {placeHold.isPending ? "Holding…" : hold ? "Update hold" : "Hold for 10 minutes"}
            </button>
          )}
          {hold && (
            <div className="hold-banner" data-testid="hold-banner">
              <HoldTimer expiresAt={hold.expires_at} onExpire={holdRanOut} />
              <button
                type="button"
                className="link-button"
                disabled={release.isPending}
                onClick={() => release.mutate()}
              >
                Release
              </button>
            </div>
          )}
          <p role="status" className="hold-news" data-testid="hold-news">
            {holdNews}
          </p>
        </aside>
      </div>
    </>
  );
}
