import { describeError } from "./safe-error";

/**
 * The one place a server-side failure that is handled (turned into a 503, a fallback value or a
 * skipped row) is reported. Services call this instead of `console.error`, so the day Sentry is
 * installed (MON-*, BE-8) it is wired in here once, not in every file.
 *
 * `where` names the feature and the step, for example "[earnings] Stripe ledger failed:".
 * Only `describeError(error)` is reported, never the raw error: it can carry SQL values, emails
 * or Stripe request details.
 */
export function reportFailure(where: string, error: unknown): void {
  const description = describeError(error);
  console.error(where, description);
  // TODO(MON-*): Sentry.captureException with `description` (no raw error, no PII) goes here.
}
