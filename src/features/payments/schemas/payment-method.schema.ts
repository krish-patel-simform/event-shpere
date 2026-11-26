import { z } from "zod";

/** The most cards one user can keep saved. The server enforces it; the UI only mirrors it. */
export const MAX_SAVED_CARDS = 5;

/** A Stripe PaymentMethod id (`pm_...`): the `[id]` of the remove route. */
export const paymentMethodIdParam = z.object({
  id: z.string().regex(/^pm_[A-Za-z0-9_]{6,100}$/, "Invalid card id"),
});

/**
 * One saved card as the API returns it: only what a person sees on a card. Never the card number
 * (we never have it), never the Customer id.
 */
export const savedCardSchema = z.object({
  id: z.string(),
  brand: z.string(),
  last4: z.string().length(4),
  expMonth: z.number().int().min(1).max(12),
  expYear: z.number().int(),
});

// The response schemas describe what goes INSIDE `{ data }`: ok() adds the envelope.
export const savedCardListResponseSchema = z.array(savedCardSchema);

/** Starts adding a card: the one-time key Stripe.js needs to show the form and save it. */
export const setupIntentResponseSchema = z.object({
  clientSecret: z.string().min(1),
});

/** Body of `POST /api/me/payment-methods/setup/complete`: which setup the browser just finished. */
export const completeSetupBodySchema = z.object({
  setupIntentId: z
    .string()
    .regex(/^seti_[A-Za-z0-9_]{6,100}$/, "Invalid setup id"),
});

/**
 * How the save ended: `saved` (a new card) or `renewed` (same card number with a later expiry: the
 * old copy was replaced). A duplicate is not here: it answers 409 CARD_ALREADY_SAVED.
 */
export const completeSetupResponseSchema = z.object({
  outcome: z.enum(["saved", "renewed"]),
});

export type SavedCardDto = z.infer<typeof savedCardSchema>;
export type CompleteSetupBody = z.infer<typeof completeSetupBodySchema>;
export type CompleteSetupResponse = z.infer<typeof completeSetupResponseSchema>;
export type SetupIntentResponse = z.infer<typeof setupIntentResponseSchema>;
