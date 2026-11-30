import { useQuery } from "@tanstack/react-query";
import { api, type Flags } from "../api/client";
import { useAuth } from "../auth";

/**
 * What the API answers before any flag is changed: everything on, except card
 * checkout, which starts off (it needs every client to send a card).
 */
const DEFAULTS: Flags = { shop: true, promo_codes: true, card_checkout: false };

/**
 * Which features are on for this buyer (or any visitor, signed out).
 *
 * The answer is per buyer, since a feature can be rolled out to some buyers
 * first, so it's fetched again when the buyer signs in or out. Until it
 * arrives, or if it can't be loaded, the API's defaults are assumed: the API
 * enforces its flags itself, so the worst case is an order refused with a
 * message, not a feature that should be off working.
 */
export function useFlags(): Flags {
  const { credential } = useAuth();
  const flags = useQuery({
    queryKey: ["flags", credential],
    queryFn: ({ signal }) => api.flags(credential, signal),
    staleTime: 60_000,
  });
  return flags.data ?? DEFAULTS;
}
