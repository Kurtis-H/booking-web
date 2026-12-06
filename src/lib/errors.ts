import { ApiError, isStillBeingPlaced, NetworkError, RequestTimeoutError } from "../api/client";
import { isPlanted } from "./plantedBug";

/** A 409 about the checkout's idempotency key, not about seats or stock. */
export function isCheckoutKeyConflict(error: ApiError): boolean {
  return (
    error.status === 409 &&
    (isStillBeingPlaced(error) || error.message.includes("used for a different order"))
  );
}

/** Turn an order failure into something a buyer can act on. */
export function orderErrorMessage(error: unknown): string {
  // No answer, or the service failed partway: the order may have been saved.
  if (error instanceof RequestTimeoutError) {
    return "We didn't hear back from the booking service, so we can't tell whether your order went through. Trying again is safe: you won't be charged twice.";
  }
  // The connection dropped: the order may have reached the API before it did.
  if (error instanceof NetworkError) {
    return "The connection dropped, so we can't tell whether your order went through. Check you're online, then try again: you won't be charged twice.";
  }
  if (error instanceof ApiError) {
    if (error.status === 409) return conflictMessage(error);
    switch (error.status) {
      // Card checkout: a card or address that can't be used (400), a decline
      // (402) or the processor failing (502). The API's words are written for
      // buyers, say what to do, and never repeat the card number.
      case 400:
      case 402:
      case 502:
        return error.message;
      case 403:
        // A feature was switched off after the page loaded (app/flags.py).
        if (error.message.includes("promo codes")) {
          return "Promo codes can't be used right now. Remove the code to place your order.";
        }
        if (error.message.includes("Paying by card")) {
          return "Card payment isn't available right now. The page has been refreshed: please try again.";
        }
        if (error.message.includes("Buying products")) {
          return "The shop has closed for now, so products can't be bought. Remove them to buy your seats.";
        }
        return "That isn't available right now.";
      case 404:
        return "One of those seats no longer exists. The seat map has been refreshed.";
      case 401:
        return "Your session has ended. Please sign in again.";
      case 503:
        return "The booking service is unavailable right now. Check My orders before trying again, in case your order went through.";
      case 429:
        // Too many promo codes tried (pentest BP-10): the API's words, in minutes.
        if (error.message.includes("cards were refused")) {
          const minutes = Math.max(1, Math.ceil((error.retryAfterSeconds ?? 60) / 60));
          return `Too many cards were refused. Please wait ${minutes} ${minutes === 1 ? "minute" : "minutes"} before trying again.`;
        }
        if (error.message.includes("promo codes tried")) {
          const minutes = Math.max(1, Math.ceil((error.retryAfterSeconds ?? 60) / 60));
          return `Too many promo codes tried. Please wait ${minutes} ${minutes === 1 ? "minute" : "minutes"} before trying another.`;
        }
        return error.retryAfterSeconds
          ? `Too many requests. Please wait ${error.retryAfterSeconds} seconds and try again.`
          : "Too many requests. Please wait a moment and try again.";
    }
  }
  return "Something went wrong placing your order. Please try again.";
}

/**
 * The API answers 409 for three different reasons. Each needs its own words:
 * telling someone at the buyer limit that "someone took their seat" sends them
 * hunting for seats they can never buy.
 */
function conflictMessage(error: ApiError): string {
  // The same checkout sent again (idempotency key): never a seat problem.
  if (isStillBeingPlaced(error)) {
    return "Your order is still being placed. Check My orders in a moment before trying again.";
  }
  if (error.message.includes("used for a different order")) {
    return "Your basket changed while an order was being placed. Check My orders, then try again.";
  }
  if (error.message.includes("held by another buyer")) {
    return "Someone is holding one of those seats right now. The seat map has been refreshed, so please pick again.";
  }
  const limit = /at most (\d+) seats/.exec(error.message);
  if (limit) {
    return `You can have at most ${limit[1]} seats for one event, counting seats you've already bought and seats you're holding.`;
  }
  // Shop conflicts (stock, add-ons, promo codes): the API's own words are
  // written for buyers, such as "Only 2 of Parking left".
  // The hold time limit (pentest BP-09) says when you can hold again.
  if (
    /left$|sold out$|promo code|Add-ons need|at most \d+ of |^You've held seats/.test(error.message)
  ) {
    return error.message;
  }
  return "Someone just took one of those seats. The seat map has been refreshed, so please pick again.";
}

/** What went wrong placing or changing a hold. */
export function holdErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.status === 409) return conflictMessage(error);
  if (error instanceof ApiError && error.status === 401) {
    return "Your session has ended. Please sign in again.";
  }
  return "We couldn't hold those seats. Please try again.";
}

/** What went wrong cancelling an order. The API's 409s are written for buyers. */
export function cancelErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 409) return error.message;
    if (error.status === 401) return "Your session has ended. Please sign in again.";
    if (error.status === 404) return "We couldn't find that order.";
  }
  if (error instanceof RequestTimeoutError) {
    return "We didn't hear back, so we can't tell whether the order was cancelled. Reload the page to check.";
  }
  return "Something went wrong cancelling the order. Please try again.";
}

/** General message for failed page loads. */
export function loadErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.status === 404) return "We couldn't find that.";
  // Planted for the exploration benchmark; see plantedBug.ts.
  if (error instanceof ApiError && error.status === 401 && !isPlanted("unknown-key")) {
    return "Your session has ended. Please sign in again.";
  }
  if (error instanceof RequestTimeoutError) {
    return "We couldn't load this: the booking service took too long to answer. Please refresh to try again.";
  }
  return "We couldn't load this right now. Please refresh to try again.";
}

/** What went wrong asking the support assistant. */
export function chatErrorMessage(error: unknown): string {
  if (error instanceof RequestTimeoutError) {
    return "The assistant took too long to answer. Please try again.";
  }
  if (error instanceof ApiError) {
    switch (error.status) {
      case 401:
        return "Your session has ended. Please sign in again.";
      case 422:
        return "Ask one question of up to 500 characters, on one line.";
      case 429:
        return error.retryAfterSeconds
          ? `You've sent a lot of messages. Please wait ${error.retryAfterSeconds} seconds.`
          : "You've sent a lot of messages. Please wait a moment.";
      case 503:
        return "The assistant isn't available right now. Please try again in a minute.";
    }
  }
  return "Something went wrong sending your message. Please try again.";
}
