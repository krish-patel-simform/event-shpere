import type { ApiError } from "../../../core/api-client/base-api.service";

/** What an organizer reads when a payout action fails, by the API's error code. Never Stripe's own text. */
export function payoutActionErrorText(error: ApiError): string {
  switch (error.code) {
    case "STRIPE_UNAVAILABLE":
      return "Stripe is not available right now. Please try again in a moment.";
    case "ONBOARDING_INCOMPLETE":
      return "Finish setting up your Stripe account first, then open the dashboard.";
    case "ONBOARDING_NOT_STARTED":
      return "There is no Stripe account to do that with. Reload the page.";
    case "PAYOUT_ACCOUNT_DISCONNECTED":
      return "Your Stripe account is disconnected. Connect it again first.";
    case "PAYMENTS_IN_FLIGHT":
      return "Someone is paying for one of your events right now. Try again in a few minutes.";
    case "ORGANIZER_NOT_VERIFIED":
      return "Your organizer account has not been verified yet.";
    default:
      return "Something went wrong. Please try again.";
  }
}

/** Shown when the link Stripe gave back was not a safe https URL. */
export const LINK_REFUSED = "We could not open Stripe. Please try again.";
