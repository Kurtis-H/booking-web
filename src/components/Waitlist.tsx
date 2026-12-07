import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import { api, type AuthCredential, type WaitlistPlace } from "../api/client";
import { loadErrorMessage } from "../lib/errors";
import { formatDateTime } from "../lib/format";

type Props = {
  eventId: number;
  soldOut: boolean;
  credential: AuthCredential | null;
  timeZone?: string | null;
  /** Where sign-in comes back to. */
  signInNext: string;
};

/** How often to check for an offer while waiting. */
const WAITING_POLL_MS = 15_000;

/**
 * The waitlist for a sold-out event (the API's /events/{id}/waitlist). A seat
 * that comes back is held for the buyer at the front of the line, so an offer
 * shows up as an ordinary hold: the seat is selected and the summary counts
 * down, and buying it is the usual Buy.
 */
export function Waitlist({ eventId, soldOut, credential, timeZone, signInNext }: Props) {
  const queryClient = useQueryClient();
  const key = ["waitlist", eventId, credential] as const;
  const place = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) => {
      const next = await api.getWaitlist(eventId, credential!, signal);
      const before = queryClient.getQueryData<WaitlistPlace | null>(key);
      // An offer came or went: it's a hold, so the page's hold and seats changed.
      if ((next?.offer?.seat_id ?? null) !== (before?.offer?.seat_id ?? null)) {
        void queryClient.invalidateQueries({ queryKey: ["hold", eventId] });
        void queryClient.invalidateQueries({ queryKey: ["seats", eventId] });
      }
      return next;
    },
    enabled: Boolean(credential),
    refetchInterval: (query) => (query.state.data?.status === "waiting" ? WAITING_POLL_MS : false),
  });

  // An offer is a hold: when one arrives or ends, the page's hold and seats change too.
  const settle = (next: WaitlistPlace | null) => {
    queryClient.setQueryData(key, next);
    void queryClient.invalidateQueries({ queryKey: ["hold", eventId] });
    void queryClient.invalidateQueries({ queryKey: ["seats", eventId] });
  };
  const join = useMutation({
    mutationFn: () => api.joinWaitlist(eventId, credential!),
    onSuccess: settle,
  });
  const leave = useMutation({
    mutationFn: () => api.leaveWaitlist(eventId, credential!),
    onSuccess: () => settle({ event_id: eventId, status: "left", position: null, offer: null }),
  });

  const status = place.data?.status;
  const active = status === "waiting" || status === "offered";
  if (!soldOut && !active) return null;

  const error = join.error ?? leave.error;
  return (
    <section className="card waitlist" aria-labelledby="waitlist-heading">
      <h2 id="waitlist-heading">Waitlist</h2>
      {!credential ? (
        <p>
          Sold out. <Link to={`/signin?next=${encodeURIComponent(signInNext)}`}>Sign in</Link> to
          join the waitlist: if a seat comes back, it's held for you.
        </p>
      ) : status === "offered" && place.data?.offer ? (
        <>
          <p role="status">
            A seat came back for you: <strong>Seat {place.data.offer.seat_label}</strong>, held
            until {formatDateTime(place.data.offer.expires_at, timeZone ?? undefined)}. It's
            selected below: buy it before then, or it goes to the next person in line.
          </p>
          <button type="button" onClick={() => leave.mutate()} disabled={leave.isPending}>
            Turn it down
          </button>
        </>
      ) : status === "waiting" ? (
        <>
          <p role="status">
            You're number {place.data?.position} in line. If a seat comes back, it's held for you
            and shows up here.
          </p>
          <button type="button" onClick={() => leave.mutate()} disabled={leave.isPending}>
            Leave the waitlist
          </button>
        </>
      ) : (
        <>
          {status === "expired" && (
            <p role="status">Your held seat ran out and went to the next person in line.</p>
          )}
          {status === "bought" && <p role="status">You got a seat from the waitlist.</p>}
          <p>Sold out. Join the waitlist: if a seat comes back, it's held for you.</p>
          <button
            type="button"
            className="primary"
            onClick={() => join.mutate()}
            disabled={join.isPending}
          >
            {join.isPending ? "Joining…" : "Join the waitlist"}
          </button>
        </>
      )}
      {error && (
        <p role="alert" className="error">
          {loadErrorMessage(error)}
        </p>
      )}
    </section>
  );
}
