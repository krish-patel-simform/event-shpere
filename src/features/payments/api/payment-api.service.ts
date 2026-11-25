// Calls to the payments API, built on the shared axios instance. React Query hooks (../hooks)
// wrap these; components use the hooks.
import { apiRequest } from "../../../core/api-client/base-api.service";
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
  platformFeeListResponseSchema,
  type CreatePlatformFeeBody,
  type PlatformFeeDto,
  type PlatformFeeListDto,
} from "../schemas/platform-fee.schemas";

const MY_PAYOUT_ACCOUNT_URL = "/me/payout-account";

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

  /** The fee in force (null before the first one) and the whole history, newest first. Admin only. */
  listPlatformFees(): Promise<PlatformFeeListDto> {
    return apiRequest(
      { method: "GET", url: "/admin/platform-fee" },
      platformFeeListResponseSchema,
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
};
