import { QueryClient, type DefaultOptions } from "@tanstack/react-query";

/**
 * How the app's queries and mutations behave, shared by the app and its tests.
 *
 * Mutations run even when the browser says it's offline (networkMode
 * "always"). By default TanStack Query pauses them until the connection is
 * back: a buyer who tapped Buy offline saw nothing at all, and the order went
 * through by itself whenever the connection returned, minutes later or on
 * another page. Found by the network end-to-end tests (Round 3, A4). Now the
 * request fails at once with "check you're online", and the buyer decides.
 */
export const MUTATION_DEFAULTS: DefaultOptions["mutations"] = { networkMode: "always" };

export function newQueryClient(defaults: DefaultOptions = {}): QueryClient {
  return new QueryClient({
    defaultOptions: {
      ...defaults,
      mutations: { ...MUTATION_DEFAULTS, ...defaults.mutations },
    },
  });
}
