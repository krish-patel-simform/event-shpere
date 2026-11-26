import { loadStripe, type Stripe } from "@stripe/stripe-js";

let stripePromise: Promise<Stripe | null> | undefined;

/**
 * Loads Stripe.js once and shares it. Stripe.js is always loaded from Stripe (`loadStripe` adds
 * the script tag), never self-hosted. The publishable key is public by design; it is read from
 * process.env directly because Next only inlines `NEXT_PUBLIC_*` that are written out like this.
 */
export function getStripe(): Promise<Stripe | null> {
  stripePromise ??= loadStripe(
    process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? "",
  );
  return stripePromise;
}
