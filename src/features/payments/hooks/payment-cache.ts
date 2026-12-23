import type { QueryClient } from "@tanstack/react-query";
import type { PlatformFeeListQuery } from "../schemas/platform-fee.schemas";

/** One place for the keys, so a change to a fee reloads the screen that shows them. */
export const paymentQueryKeys = {
  all: ["payments"] as const,
  /** Every page of the fee history starts with this: one invalidation reloads them all. */
  platformFees: ["payments", "platform-fees"] as const,
  /** One page of the fee history: the page and its size are in the key. */
  platformFeeList: (query: PlatformFeeListQuery) =>
    ["payments", "platform-fees", query] as const,
  currentPlatformFee: ["payments", "current-platform-fee"] as const,
  myPayoutAccount: ["payments", "my-payout-account"] as const,
  adminPayoutAccounts: ["payments", "admin-payout-accounts"] as const,
  savedCards: ["payments", "saved-cards"] as const,
  /** One payment as the checkout page reads it (and polls it while waiting for the webhook). */
  payment: (paymentId: string) => ["payments", "payment", paymentId] as const,
  /** The one-time Stripe key of one payment. Its own key: it is never refetched or kept. */
  paymentIntent: (paymentId: string) =>
    ["payments", "intent", paymentId] as const,
};

/**
 * What a payment changes elsewhere: the buyer's registrations (My tickets, their standing in an
 * event) and every public event page (seats left). They belong to other features, and the
 * registrations feature imports this one, so this one cannot import theirs back: the keys are
 * repeated here and a test in the registrations feature checks they are the same.
 */
export const REGISTRATIONS_KEY = ["registrations"] as const;
export const PUBLIC_EVENT_PAGES_KEY = ["events", "public", "detail"] as const;

/**
 * After a payment ended (paid, refunded, seat lost): My tickets and the event page are read again
 * the next time they are shown. Without this they would keep the old "payment pending" for up to
 * the cache time (60 s) and the buyer would not see their ticket.
 */
export function refreshAfterPayment(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: REGISTRATIONS_KEY }),
    queryClient.invalidateQueries({ queryKey: PUBLIC_EVENT_PAGES_KEY }),
  ]).then(() => undefined);
}

/** The fee in force and the history both change with any add or cancel: reload them. */
export function reloadPlatformFees(queryClient: QueryClient) {
  return queryClient.invalidateQueries({
    queryKey: paymentQueryKeys.platformFees,
  });
}
