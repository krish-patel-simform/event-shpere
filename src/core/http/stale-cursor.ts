import "server-only";

import Stripe from "stripe";
import { ValidationError } from "./errors";

/**
 * Stripe's lists page by cursor: `starting_after` / `ending_before` hold the id of a row. When
 * that id does not exist for the account asked (made up, gone, or another account's), Stripe
 * answers `StripeInvalidRequestError` with `code: "resource_missing"` and `param` set to the
 * cursor it refused. Checked against the test API for payouts and balance transactions.
 *
 * That is the caller's mistake, not an outage. Call this first in the `catch` around a list call:
 * a refused cursor becomes a 400 and is NOT reported as a Stripe failure; every other error
 * returns and the caller handles it (report, then 503) as before.
 */
export function throwIfStaleCursor(error: unknown): void {
  if (
    !(error instanceof Stripe.errors.StripeInvalidRequestError) ||
    error.code !== "resource_missing"
  ) {
    return;
  }
  const field =
    error.param === "starting_after"
      ? "after"
      : error.param === "ending_before"
        ? "before"
        : null;
  if (!field) return;
  throw new ValidationError(
    "That page is no longer available. Go back to the first page.",
    { field },
  );
}
