// Calls to the payments API, built on the shared axios instance. React Query hooks (../hooks)
// wrap these; components use the hooks.
import {
  apiRequest,
  apiRequestPage,
} from "../../../core/api-client/base-api.service";
import {
  myPayoutAccountResponseSchema,
  payoutAccountListResponseSchema,
  stripeLinkResponseSchema,
  type AdminPayoutAccountDto,
  type PayoutAccountDto,
} from "../schemas/stripe-payout-account.schema";
import {
  createPlatformFeeResponseSchema,
  currentPlatformFeeResponseSchema,
  type CurrentPlatformFeeDto,
  platformFeeListMetaSchema,
  platformFeeListResponseSchema,
  type CreatePlatformFeeBody,
  type PlatformFeeDto,
  type PlatformFeeListDto,
  type PlatformFeeListQuery,
} from "../schemas/platform-fee.schemas";

import {
  completeSetupResponseSchema,
  savedCardListResponseSchema,
  setupIntentResponseSchema,
  type CompleteSetupResponse,
  type SavedCardDto,
  type SetupIntentResponse,
} from "../schemas/payment-method.schema";
import {
  paymentIntentResponseSchema,
  paymentStatusResponseSchema,
  type PaymentIntentDto,
  type PaymentStatusDto,
} from "../schemas/payment-checkout.schemas";

const MY_PAYOUT_ACCOUNT_URL = "/me/payout-account";
const PAYMENT_METHODS_URL = "/me/payment-methods";
const MY_PAYMENTS_URL = "/me/payments";

/** null = the organizer has no open Stripe account. */
export type MyPayoutAccount = PayoutAccountDto | null;
/** A single-use Stripe URL: never stored. */
export type StripeLink = { url: string };

export const paymentApiService = {
  /** The platform fee in force now (public, no sign-in needed); null before the first is set. */
  getCurrentPlatformFee(): Promise<CurrentPlatformFeeDto | null> {
    return apiRequest(
      { method: "GET", url: "/platform-fee" },
      currentPlatformFeeResponseSchema,
    );
  },

  /** Every verified organizer with their payout account (null parts until they start). Admin only. */
  listPayoutAccountsForAdmin(): Promise<AdminPayoutAccountDto[]> {
    return apiRequest(
      { method: "GET", url: "/admin/payout-accounts" },
      payoutAccountListResponseSchema,
    );
  },

  /** The organizer's own Stripe account, or null before they start. 403 ORGANIZER_NOT_VERIFIED. */
  getMyPayoutAccount(): Promise<MyPayoutAccount> {
    return apiRequest(
      { method: "GET", url: MY_PAYOUT_ACCOUNT_URL },
      myPayoutAccountResponseSchema,
    );
  },

  /**
   * Starts or resumes onboarding: answers Stripe's single-use URL (a new one every call, so the
   * refresh case is this same call). 409 PAYOUT_ACCOUNT_DISCONNECTED for a paused account.
   */
  startPayoutOnboarding(): Promise<StripeLink> {
    return apiRequest(
      { method: "POST", url: MY_PAYOUT_ACCOUNT_URL },
      stripeLinkResponseSchema,
    );
  },

  /** Reads Stripe again and answers the fresh account (null when none is open). */
  syncMyPayoutAccount(): Promise<MyPayoutAccount> {
    return apiRequest(
      { method: "POST", url: `${MY_PAYOUT_ACCOUNT_URL}/sync` },
      myPayoutAccountResponseSchema,
    );
  },

  /** A short-lived URL to the organizer's Stripe dashboard. 409 while setup is unfinished. */
  createPayoutDashboardLink(): Promise<StripeLink> {
    return apiRequest(
      { method: "POST", url: `${MY_PAYOUT_ACCOUNT_URL}/dashboard-link` },
      stripeLinkResponseSchema,
    );
  },

  /** Pauses the account (it stays on Stripe). Answers the account with `disconnectedAt` set. */
  disconnectMyPayoutAccount(): Promise<MyPayoutAccount> {
    return apiRequest(
      { method: "DELETE", url: MY_PAYOUT_ACCOUNT_URL },
      myPayoutAccountResponseSchema,
    );
  },

  /** Connects a paused account again: the same Stripe account, no new onboarding. */
  reconnectMyPayoutAccount(): Promise<MyPayoutAccount> {
    return apiRequest(
      { method: "POST", url: `${MY_PAYOUT_ACCOUNT_URL}/reconnect` },
      myPayoutAccountResponseSchema,
    );
  },

  /** Closes the account for good and answers the onboarding URL of a new one. */
  replaceMyPayoutAccount(): Promise<StripeLink> {
    return apiRequest(
      { method: "POST", url: `${MY_PAYOUT_ACCOUNT_URL}/replace` },
      stripeLinkResponseSchema,
    );
  },

  /**
   * One page of the fee history, newest first. The meta also holds the fee in force (null before
   * the first one) and the next scheduled change. Admin only.
   */
  listPlatformFees(query: PlatformFeeListQuery): Promise<PlatformFeeListDto> {
    return apiRequestPage(
      {
        method: "GET",
        url: "/admin/platform-fee",
        params: { page: query.page, pageSize: query.pageSize },
      },
      platformFeeListResponseSchema,
      platformFeeListMetaSchema,
    );
  },

  /**
   * Adds a fee, now (no `effectiveFrom`) or from a later time. 400 for a start in the past,
   * 409 FEE_ALREADY_SCHEDULED when another fee starts at that same time.
   */
  createPlatformFee(body: CreatePlatformFeeBody): Promise<PlatformFeeDto> {
    return apiRequest(
      { method: "POST", url: "/admin/platform-fee", data: body },
      createPlatformFeeResponseSchema,
    );
  },

  /**
   * Cancels a fee that has not started (no 200: the server answers 204). 404 for an unknown
   * fee, 409 FEE_ALREADY_EFFECTIVE once it has started.
   */
  cancelScheduledPlatformFee(feeId: string): Promise<void> {
    return apiRequest({
      method: "DELETE",
      url: `/admin/platform-fee/${feeId}`,
    });
  },

  /** The signed-in user's saved cards, newest first (brand, last 4, expiry only). */
  listSavedCards(): Promise<SavedCardDto[]> {
    return apiRequest(
      { method: "GET", url: PAYMENT_METHODS_URL },
      savedCardListResponseSchema,
    );
  },

  /**
   * Starts adding a card: answers the one-time key Stripe.js needs for the card form. 409
   * CARD_LIMIT_REACHED at the limit. Nothing is saved until the browser confirms with Stripe.
   */
  startAddingCard(): Promise<SetupIntentResponse> {
    return apiRequest(
      { method: "POST", url: `${PAYMENT_METHODS_URL}/setup` },
      setupIntentResponseSchema,
    );
  },

  /**
   * Tells the server the browser just finished a setup, so it can catch a card saved twice.
   * 409 CARD_ALREADY_SAVED (the new copy was removed), 404 for a setup that is not this user's.
   */
  completeAddingCard(setupIntentId: string): Promise<CompleteSetupResponse> {
    return apiRequest(
      {
        method: "POST",
        url: `${PAYMENT_METHODS_URL}/setup/complete`,
        data: { setupIntentId },
      },
      completeSetupResponseSchema,
    );
  },

  /** Removes one saved card (the server answers 204). 404 when it is not this user's card. */
  removeSavedCard(cardId: string): Promise<void> {
    return apiRequest({
      method: "DELETE",
      url: `${PAYMENT_METHODS_URL}/${cardId}`,
    });
  },

  /**
   * The buyer's own payment as OUR database has it: amounts, status, when the hold ends, why the
   * last card failed. The checkout page reads it, and polls it until the webhook has confirmed.
   * 404 for a payment that is not this user's.
   */
  getMyPayment(paymentId: string): Promise<PaymentStatusDto> {
    return apiRequest(
      { method: "GET", url: `${MY_PAYMENTS_URL}/${paymentId}` },
      paymentStatusResponseSchema,
    );
  },

  /**
   * Starts or resumes paying: answers the one-time key Stripe.js needs for THIS payment. A payment
   * that already has an intent gets the same one back, so calling it again is safe. 409
   * HOLD_EXPIRED / PAYMENT_ALREADY_PAID / ORGANIZER_PAYOUT_UNAVAILABLE / EVENT_CANCELLED /
   * EVENT_ENDED, 503 when Stripe is down. The key is never stored by the server.
   */
  createPaymentIntent(paymentId: string): Promise<PaymentIntentDto> {
    return apiRequest(
      { method: "POST", url: `${MY_PAYMENTS_URL}/${paymentId}/intent` },
      paymentIntentResponseSchema,
    );
  },

  /**
   * "Ask Stripe", for a webhook that is late or lost: the server reads the payment's intent from
   * Stripe and, only if Stripe says it succeeded, applies it as the webhook would. Answers the
   * payment as it stands afterwards. Safe to repeat. 404 for a payment that is not this user's,
   * 503 when Stripe or the database is down.
   */
  syncMyPayment(paymentId: string): Promise<PaymentStatusDto> {
    return apiRequest(
      { method: "POST", url: `${MY_PAYMENTS_URL}/${paymentId}/sync` },
      paymentStatusResponseSchema,
    );
  },
};
