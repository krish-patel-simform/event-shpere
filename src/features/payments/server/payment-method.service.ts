import "server-only";
import type { CurrentUser } from "../../../core/auth/server/auth-session";
// Direct file imports: the core/http barrel also pulls in the route wrapper and cookies.
import {
  ConflictError,
  NotFoundError,
  ServiceUnavailableError,
} from "../../../core/http/errors";
import { describeError } from "../../../core/http/safe-error";
import {
  MAX_SAVED_CARDS,
  type CompleteSetupResponse,
  type SavedCardDto,
  type SetupIntentResponse,
} from "../schemas/payment-method.schema";
import * as stripePaymentMethodGateway from "./stripe-payment-method.gateway";
import type { StripeCard } from "./stripe-payment-method.gateway";
import {
  stripeCustomerService,
  type StripeCustomerService,
} from "./stripe-customer.service";

export type PaymentMethodServiceDeps = {
  customers: Pick<
    StripeCustomerService,
    "getOrCreateStripeCustomer" | "findStripeCustomerId"
  >;
  gateway: Pick<
    typeof stripePaymentMethodGateway,
    | "createSetupIntent"
    | "listCards"
    | "retrievePaymentMethodOwner"
    | "detachPaymentMethod"
    | "retrieveSetupResult"
  >;
};

type Actor = Pick<CurrentUser, "id">;

/** The card as the API shows it: the fingerprint stays on the server. */
function toSavedCardDto(card: StripeCard): SavedCardDto {
  return {
    id: card.id,
    brand: card.brand,
    last4: card.last4,
    expMonth: card.expMonth,
    expYear: card.expYear,
  };
}

/** Later expiry = bigger number, so two cards compare with `<` and `>`. */
const expiryOf = (card: StripeCard) => card.expYear * 12 + card.expMonth;

/**
 * One row per card number: of several saved copies (same fingerprint) only the newest is kept.
 * The list is newest first, so that is the first one seen. A card with no fingerprint is never
 * merged with another.
 */
function withoutDuplicates(cards: StripeCard[]): StripeCard[] {
  const seen = new Set<string>();
  return cards.filter((card) => {
    if (!card.fingerprint) return true;
    if (seen.has(card.fingerprint)) return false;
    seen.add(card.fingerprint);
    return true;
  });
}

export function createPaymentMethodService({
  customers,
  gateway,
}: PaymentMethodServiceDeps) {
  /** A Stripe failure is logged without data and the caller only sees a generic 503. */
  async function withStripe<T>(
    action: string,
    call: () => Promise<T>,
  ): Promise<T> {
    try {
      return await call();
    } catch (error) {
      console.error(
        `[payments] Stripe ${action} failed:`,
        describeError(error),
      );
      throw new ServiceUnavailableError(
        "STRIPE_UNAVAILABLE",
        "Stripe is not available right now. Please try again.",
      );
    }
  }

  return {
    /**
     * The signed-in user's saved cards, newest first. A user who never saved a card has no
     * Customer yet: that is an empty list, and listing must not create a Customer.
     */
    async listCards(actor: Actor): Promise<SavedCardDto[]> {
      const customerId = await customers.findStripeCustomerId(actor.id);
      if (!customerId) return [];
      const cards = await withStripe("card list", () =>
        gateway.listCards(customerId),
      );
      // Safety net: a duplicate that slipped through (the browser closed before the follow-up
      // call) is hidden here, so the person never sees the same card twice.
      return withoutDuplicates(cards).map(toSavedCardDto);
    },

    /**
     * The follow-up after the browser confirmed the SetupIntent: Stripe has already attached the
     * new card, so this is where a card saved twice is caught (the number is never visible to us,
     * only its fingerprint, and only once Stripe has made the card).
     *
     * 1. The setup must belong to THIS user's Customer (the id comes from the browser): another
     *    user's, an unknown or an unfinished one is refused, like a card that is not yours.
     * 2. If another saved card has the same fingerprint:
     *    - same or later expiry on the old one: the new copy is removed, 409 CARD_ALREADY_SAVED;
     *    - the new one expires later (a renewed card, same number): the old copy is removed and
     *      the answer is `renewed`.
     * 3. Otherwise the card is kept: `saved`.
     * Only the cards of one user are compared: two users may share a card.
     */
    async completeAddingCard(
      actor: Actor,
      setupIntentId: string,
    ): Promise<CompleteSetupResponse> {
      const customerId = await customers.findStripeCustomerId(actor.id);
      if (!customerId) throw new NotFoundError("Setup not found");

      const setup = await withStripe("setup lookup", () =>
        gateway.retrieveSetupResult(setupIntentId),
      );
      if (setup?.customerId !== customerId) {
        throw new NotFoundError("Setup not found");
      }
      if (!setup.succeeded || !setup.paymentMethodId) {
        throw new ConflictError(
          "SETUP_NOT_COMPLETE",
          "This card has not been saved yet.",
        );
      }

      const cards = await withStripe("card list", () =>
        gateway.listCards(customerId),
      );
      const added = cards.find((card) => card.id === setup.paymentMethodId);
      if (!added) throw new NotFoundError("Setup not found");

      const sameNumber = added.fingerprint
        ? cards.filter(
            (card) =>
              card.id !== added.id && card.fingerprint === added.fingerprint,
          )
        : [];
      if (sameNumber.length === 0) return { outcome: "saved" };

      const addedIsNewer = sameNumber.every(
        (old) => expiryOf(added) > expiryOf(old),
      );
      if (!addedIsNewer) {
        await withStripe("card detach", () =>
          gateway.detachPaymentMethod(added.id),
        );
        throw new ConflictError(
          "CARD_ALREADY_SAVED",
          "This card is already saved.",
        );
      }

      for (const old of sameNumber) {
        await withStripe("card detach", () =>
          gateway.detachPaymentMethod(old.id),
        );
      }
      return { outcome: "renewed" };
    },

    /**
     * Starts adding a card: makes sure the Customer exists, refuses at the card limit (409
     * CARD_LIMIT_REACHED) and answers the one-time `clientSecret`. Nothing is saved until the
     * browser confirms the SetupIntent with Stripe.
     */
    async startAddingCard(actor: Actor): Promise<SetupIntentResponse> {
      const customerId = await customers.getOrCreateStripeCustomer(actor.id);
      const cards = await withStripe("card list", () =>
        gateway.listCards(customerId),
      );
      if (cards.length >= MAX_SAVED_CARDS) {
        throw new ConflictError(
          "CARD_LIMIT_REACHED",
          `You can save up to ${MAX_SAVED_CARDS} cards. Remove one to add another.`,
        );
      }
      const clientSecret = await withStripe("setup intent create", () =>
        gateway.createSetupIntent(customerId),
      );
      return { clientSecret };
    },

    /**
     * Removes one saved card. The card must belong to THIS user's Customer: an id that does not
     * exist, has no owner or belongs to someone else is the same 404, so ids cannot be probed.
     */
    async removeCard(actor: Actor, paymentMethodId: string): Promise<void> {
      const customerId = await customers.findStripeCustomerId(actor.id);
      if (!customerId) throw new NotFoundError("Card not found");

      const owner = await withStripe("card lookup", () =>
        gateway.retrievePaymentMethodOwner(paymentMethodId),
      );
      if (owner?.customerId !== customerId) {
        throw new NotFoundError("Card not found");
      }

      await withStripe("card detach", () =>
        gateway.detachPaymentMethod(paymentMethodId),
      );
    },
  };
}

export type PaymentMethodService = ReturnType<
  typeof createPaymentMethodService
>;

export const paymentMethodService = createPaymentMethodService({
  customers: stripeCustomerService,
  gateway: stripePaymentMethodGateway,
});
