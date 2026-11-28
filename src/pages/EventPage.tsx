import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api, ApiError, type Hold } from "../api/client";
import { useAuth } from "../auth";
import { DateBadge } from "../components/DateBadge";
import { HoldTimer } from "../components/HoldTimer";
import { SeatMap } from "../components/SeatMap";
import { LoadError, Loading } from "../components/Status";
import { holdErrorMessage, orderErrorMessage } from "../lib/errors";
import { hueClass, percentLeft } from "../lib/eventStyle";
import { formatCents, formatDateTime, pluralize } from "../lib/format";
import { MAX_SEATS_PER_ORDER, toggleSeat, totalCents } from "../lib/selection";

export const SEATS_PER_PAGE = 100;

export function EventPage() {
  const eventId = Number(useParams().eventId);
  const { apiKey } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<number[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  const event = useQuery({
    queryKey: ["event", eventId],
    queryFn: ({ signal }) => api.getEvent(eventId, signal),
    enabled: Number.isInteger(eventId) && eventId > 0,
  });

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
  const holdKey = ["hold", eventId, apiKey] as const;
  const myHold = useQuery({
    queryKey: holdKey,
    queryFn: ({ signal }) => api.getHold(eventId, apiKey ?? "", signal),
    enabled: Boolean(apiKey) && event.isSuccess,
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
    mutationFn: (seatIds: number[]) => api.holdSeats(eventId, seatIds, apiKey ?? ""),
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
    mutationFn: () => api.releaseHold(eventId, apiKey ?? ""),
    onSuccess: () => {
      queryClient.setQueryData(holdKey, null);
      setSelected([]);
      setHoldNews("Your seats are released.");
      refreshSeats();
    },
    onError: (error) => setNotice(holdErrorMessage(error)),
  });
  const holdRanOut = useCallback(() => {
    queryClient.setQueryData(["hold", eventId, apiKey], null);
    setSelected([]);
    setHoldNews(null);
    setNotice("Your hold ran out, so those seats are back on sale. Pick them again if they're still free.");
    refreshSeats();
  }, [queryClient, eventId, apiKey, refreshSeats]);

  const order = useMutation({
    mutationFn: (seatIds: number[]) => api.createOrder(seatIds, apiKey ?? ""),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: ["orders"] });
      queryClient.setQueryData(["hold", eventId, apiKey], null);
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
          },
        },
      });
    },
    onError: (error) => {
      setNotice(orderErrorMessage(error));
      if (error instanceof ApiError && (error.status === 409 || error.status === 404)) {
        setSelected([]);
        void queryClient.invalidateQueries({ queryKey: ["seats", eventId] });
        void queryClient.invalidateQueries({ queryKey: ["event", eventId] });
      }
    },
  });

  if (!Number.isInteger(eventId) || eventId <= 0) {
    return <p role="alert">That isn't a valid event.</p>;
  }
  if (event.isPending) return <Loading label="Loading event…" />;
  if (event.isError) return <LoadError error={event.error} />;

  // Seats you hold come back as "held"; to you they're seats you can buy.
  const mine = new Set(hold?.seat_ids ?? []);
  const heldSeats = held.data?.pages.flatMap((page) => page.items) ?? [];
  const heldByOthers = heldSeats.filter((seat) => !mine.has(seat.id));
  const allSeats = [
    ...(seats.data?.pages.flatMap((page) => page.items) ?? []),
    ...heldSeats.filter((seat) => mine.has(seat.id)).map((seat) => ({ ...seat, status: "available" })),
  ];
  const holdMatchesSelection =
    hold !== null &&
    hold.seat_ids.length === selected.length &&
    hold.seat_ids.every((id) => selected.includes(id));
  const soldSeats = sold.data?.pages.flatMap((page) => page.items) ?? [];
  const total = totalCents(allSeats, selected);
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
        <DateBadge iso={event.data.starts_at} />
        <div className="event-hero-text">
          <h1>{event.data.name}</h1>
          <p className="event-hero-meta">
            {event.data.venue} · {formatDateTime(event.data.starts_at)}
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
              <span className={`meter-fill w-${percentLeft(event.data.available_seats, capacity)}`} />
            </div>
          )}
        </div>
      </header>

      <div className="event-layout">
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

        <aside className="card summary" aria-labelledby="summary-heading" data-testid="order-summary">
          <h2 id="summary-heading">Your order</h2>
          {selected.length === 0 ? (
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
            </ul>
          )}
          <p className="total">
            Total: <strong data-testid="order-total">{formatCents(total)}</strong>
          </p>
          {notice && (
            <p role="alert" className="error">
              {notice}
            </p>
          )}
          {apiKey ? (
            <button
              type="button"
              className="primary"
              disabled={selected.length === 0 || order.isPending}
              onClick={() => order.mutate(selected)}
            >
              {order.isPending
                ? "Placing order…"
                : selected.length === 0
                  ? "Select seats to buy"
                  : `Buy ${pluralize(selected.length, "seat")}`}
            </button>
          ) : (
            <Link className="button primary" to={`/signin?next=/events/${eventId}`}>
              Sign in to buy
            </Link>
          )}
          {apiKey && selected.length > 0 && !holdMatchesSelection && (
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
          <p role="status" className="hold-news">
            {holdNews}
          </p>
        </aside>
      </div>
    </>
  );
}
