import "server-only";

import Stripe from "stripe";
import { stripe } from "./stripe.client";

/** A saved card as the service needs it. Nothing else of Stripe's object leaves this file. */
export type StripeCard = {
  id: string;
  brand: string;
  last4: string;
  expMonth: number;
  expYear: number;
  /**
   * Stripe's code for the card NUMBER: the same number gives the same code, whatever the expiry or
   * CVC. Used only to spot a card saved twice; it never goes into a DTO. Null when Stripe has none.
   */
  fingerprint: string | null;
};

/** How a SetupIntent ended: who it belongs to and which card it saved. */
export type StripeSetupResult = {
  customerId: string | null;
  paymentMethodId: string | null;
  succeeded: boolean;
};

/** A payment method and the Customer it is attached to (null when it is attached to none). */
export type StripePaymentMethodOwner = {
  id: string;
  customerId: string | null;
};

/**
 * A SetupIntent collects and verifies a card for the Customer without charging anything.
 * - `usage: "on_session"`: the card is only ever used while the buyer is present. We never charge
 *   a saved card by ourselves (no `off_session`), so there is no autopay.
 * - Cards only (`allowed_payment_method_types`): UPI and wallets are not part of this project.
 * Returns the `client_secret` for Stripe.js. It is not stored and not logged.
 */
export async function createSetupIntent(customerId: string): Promise<string> {
  const setupIntent = await stripe.setupIntents.create({
    customer: customerId,
    usage: "on_session",
    allowed_payment_method_types: ["card"],
  });
  if (!setupIntent.client_secret) {
    throw new Error("Stripe returned a SetupIntent without a client_secret");
  }
  return setupIntent.client_secret;
}

/** The Customer's saved cards, newest first. A user is held to a handful, so one page is enough. */
export async function listCards(customerId: string): Promise<StripeCard[]> {
  const methods = await stripe.paymentMethods.list({
    customer: customerId,
    type: "card",
    limit: 100,
  });
  return methods.data.flatMap((method) =>
    method.card
      ? [
          {
            id: method.id,
            brand: method.card.brand,
            last4: method.card.last4,
            expMonth: method.card.exp_month,
            expYear: method.card.exp_year,
            fingerprint: method.card.fingerprint ?? null,
          },
        ]
      : [],
  );
}

/**
 * Reads a SetupIntent back from Stripe: whose it is and which card it saved. null when Stripe has
 * no such id. The id comes from the browser, so the service must check the owner.
 */
export async function retrieveSetupResult(
  setupIntentId: string,
): Promise<StripeSetupResult | null> {
  try {
    const setup = await stripe.setupIntents.retrieve(setupIntentId);
    // `customer` and `payment_method` are an id, an expanded object, or null; we never expand them.
    const idOf = (value: string | { id: string } | null): string | null =>
      typeof value === "string" ? value : (value?.id ?? null);
    return {
      customerId: idOf(setup.customer),
      paymentMethodId: idOf(setup.payment_method),
      succeeded: setup.status === "succeeded",
    };
  } catch (error) {
    if (
      error instanceof Stripe.errors.StripeInvalidRequestError &&
      error.code === "resource_missing"
    ) {
      return null;
    }
    throw error;
  }
}

/** Who owns this payment method. null when Stripe has no such id (a guessed or old id). */
export async function retrievePaymentMethodOwner(
  paymentMethodId: string,
): Promise<StripePaymentMethodOwner | null> {
  try {
    const method = await stripe.paymentMethods.retrieve(paymentMethodId);
    const customer = method.customer;
    return {
      id: method.id,
      // `customer` is an id, an expanded object, or null; we never expand it.
      customerId:
        typeof customer === "string" ? customer : (customer?.id ?? null),
    };
  } catch (error) {
    if (
      error instanceof Stripe.errors.StripeInvalidRequestError &&
      error.code === "resource_missing"
    ) {
      return null;
    }
    throw error;
  }
}

/** Detaches the card from its Customer; Stripe keeps old payments that used it. */
export async function detachPaymentMethod(
  paymentMethodId: string,
): Promise<void> {
  await stripe.paymentMethods.detach(paymentMethodId);
}
