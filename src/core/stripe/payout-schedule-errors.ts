import "server-only";

import Stripe from "stripe";
import { ConflictError, ServiceUnavailableError } from "../http/errors";
import { reportFailure } from "../http/report-failure";

/**
 * Runs a Stripe call that CHANGES a payout schedule and turns a Stripe failure into an error the
 * browser can be told about, after reporting it (without the request or the response):
 * - Stripe refused the change (invalid request, no permission on that account): 409, the same
 *   words for both, because the person can do nothing but try later or use Stripe's own page;
 * - anything else (network, Stripe down, rate limit): 503, "try again".
 * Never lets a raw Stripe message (it can name accounts) reach the browser.
 */
export async function changeScheduleOrExplain<T>(
  tag: string,
  change: () => Promise<T>,
): Promise<T> {
  try {
    return await change();
  } catch (error) {
    reportFailure(`${tag} Stripe payout schedule change failed:`, error);
    if (
      error instanceof Stripe.errors.StripeInvalidRequestError ||
      error instanceof Stripe.errors.StripePermissionError
    ) {
      throw new ConflictError(
        "PAYOUT_SCHEDULE_REJECTED",
        "Stripe did not accept this change. Nothing was changed.",
      );
    }
    throw new ServiceUnavailableError(
      "STRIPE_UNAVAILABLE",
      "Stripe is not answering. Nothing was changed. Try again in a moment.",
    );
  }
}
