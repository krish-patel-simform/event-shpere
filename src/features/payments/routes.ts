/** Page paths of the payments feature, so a route is renamed in one place (like VENUE_ROUTES). */
export const PAYMENT_ROUTES = {
  /** The admin's page to see and change the platform fee. */
  platformFee: "/admin/platform-fee",
  /** The admin's list of organizers' Stripe payout accounts. */
  payoutAccounts: "/admin/payout-accounts",
  /** The organizer's own page to connect Stripe; Stripe sends them back here. */
  organizerPayout: "/organizer/payout",
  /** The attendee's own saved cards: list, add, remove. */
  savedCards: "/saved-cards",
} as const;

/** Where a buyer pays for one registration: /events/[slug]/checkout/[paymentId]. */
export function checkoutPath(slug: string, paymentId: string): string {
  return `/events/${slug}/checkout/${paymentId}`;
}
