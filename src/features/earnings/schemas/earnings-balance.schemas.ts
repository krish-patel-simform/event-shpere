import { z } from "zod";
import { payoutScheduleDtoSchema } from "../../../core/stripe/payout-schedule.schemas";

// The organizer's balance, read LIVE from Stripe: GET /api/organizer/earnings/balance. Money is
// whole cents. It is a separate answer from the overview on purpose: a Stripe outage must never
// hide the sales figures that come from our own database, and the balance does not depend on the
// period. No Stripe id (account, payout) travels out; only figures and words.

const cents = z.number().int().nonnegative();

export const earningsBalanceResponseSchema = z.object({
  account: z.object({
    /** From our own organizer_payout_accounts row. */
    state: z.enum(["not_connected", "active", "restricted", "disconnected"]),
    disconnectedOn: z.iso.datetime().nullable(),
    /** "Weekly on Fridays", from Stripe's payout schedule; null when Stripe did not say. */
    scheduleLabel: z.string().nullable(),
    /** The same schedule as data, for the "Change interval" form to start from; null when unknown. */
    schedule: payoutScheduleDtoSchema.nullable(),
    /** "STRIPE TEST BANK ••0009", from the latest payout's bank; null until a payout exists. */
    bankLabel: z.string().nullable(),
  }),
  /**
   * - `ok`: Stripe answered, `balance` is its figures.
   * - `none`: the organizer has no payout account, so there is nothing to ask (`balance` is zeros).
   * - `unavailable`: Stripe did not answer. `balance` is null: never a made-up zero.
   */
  stripe: z.enum(["ok", "none", "unavailable"]),
  balance: z
    .object({
      /** Money that can go out in the next payout (never below zero). */
      availableCents: cents,
      /** Money held for a few days (never below zero). */
      pendingCents: cents,
      /** Payouts sent that have not reached the bank yet. */
      inTransitCents: cents,
      /** What the organizer owes the platform when refunds went out before sales cleared. */
      owedToPlatformCents: cents,
      /** When Stripe was asked. */
      asOf: z.iso.datetime(),
    })
    .nullable(),
});
export type EarningsBalanceDto = z.infer<typeof earningsBalanceResponseSchema>;
