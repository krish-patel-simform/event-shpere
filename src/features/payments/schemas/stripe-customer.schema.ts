import { z } from "zod";

/**
 * Answer of `POST /api/me/stripe-customer`: the user has a Stripe Customer. It says nothing else
 * on purpose: the `cus_...` id never leaves the server. This is what goes INSIDE `{ data }`.
 */
export const stripeCustomerResponseSchema = z.object({
  ready: z.literal(true),
});

export type StripeCustomerResponse = z.infer<
  typeof stripeCustomerResponseSchema
>;
