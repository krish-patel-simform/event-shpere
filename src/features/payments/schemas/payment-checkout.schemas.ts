import { z } from "zod";
import {
  paymentKindEnum,
  paymentStatusEnum,
  registrationStatusEnum,
} from "../../../db/schemas";

// The response schemas describe what goes INSIDE `{ data }`: ok() adds the envelope. Money is
// paise (150000 = ₹1,500). Nothing here is a Stripe id except the one-time `clientSecret`.

/** `[paymentId]` of the routes below. A uuid, so a malformed id never reaches Postgres. */
export const paymentIdParam = z.object({
  paymentId: z.uuid("Payment id must be a valid id"),
});

/** Where the money stands, as the buyer's pages need it. */
export const paymentAmountsSchema = z.object({
  /** The ticket price: what the organizer receives. */
  itemAmount: z.number().int().positive(),
  /** The platform fee on top. 0 when there is none. */
  platformFeeAmount: z.number().int().nonnegative(),
  /** What the buyer pays: ticket + fee. */
  totalAmount: z.number().int().positive(),
  currency: z.string().length(3),
});

//* GET /api/me/payments/[paymentId]: the buyer's own payment, read from OUR database (never from
// the browser's redirect). The checkout page and the return page both read it; the return page
// polls it until the webhook has confirmed the payment.
export const paymentStatusResponseSchema = paymentAmountsSchema.extend({
  id: z.uuid(),
  // pending = waiting for the card (or for the webhook); succeeded = the webhook confirmed it;
  // cancelled = never paid (the hold ended or the buyer let go); refunded = given back in full.
  status: z.enum(paymentStatusEnum.enumValues),
  // A pending payment past its hold end: the seat is released (or about to be) and the buyer has
  // to start again. Worked out on the server with its clock.
  expired: z.boolean(),
  /** End of the seat hold. */
  expiresAt: z.iso.datetime(),
  /** Why the last card attempt failed, in words for the buyer. null when there was no failure. */
  failureMessage: z.string().nullable(),
  /** How much of the total has gone back to the buyer so far (paise): 0, part of it, or all. */
  refundedAmount: z.number().int().nonnegative(),
  /** The registration this pays for: `pending_payment` until confirmed, then `registered`. */
  registrationStatus: z.enum(registrationStatusEnum.enumValues),
  /** What is being paid for: the event ticket, or one session's seat. */
  kind: z.enum(paymentKindEnum.enumValues),
  event: z.object({
    id: z.uuid(),
    slug: z.string().min(1),
    title: z.string().min(1),
  }),
  /** The session of a session seat; null for an event ticket. */
  session: z
    .object({
      id: z.uuid(),
      title: z.string().min(1),
    })
    .nullable(),
});
export type PaymentStatusDto = z.infer<typeof paymentStatusResponseSchema>;

//* POST /api/me/payments/[paymentId]/intent: what the browser needs to show Stripe's card form for
// this payment. There is NO request body: the amount, currency and organizer come from our own
// row, so the client can never choose what it pays. The secret is a credential for ONE payment:
// the response is never cached and the server never stores or logs it.
export const paymentIntentResponseSchema = paymentAmountsSchema.extend({
  paymentId: z.uuid(),
  clientSecret: z.string().min(1),
  expiresAt: z.iso.datetime(),
});
export type PaymentIntentDto = z.infer<typeof paymentIntentResponseSchema>;
