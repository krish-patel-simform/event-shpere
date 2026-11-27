// After Stripe takes the card the page waits for OUR webhook to confirm the payment, by reading
// the payment again every couple of seconds. The wait is bounded: the webhook normally arrives
// in a few seconds, and a page must not poll for ever when it does not.

/** How often the payment is read while waiting. */
export const POLL_EVERY_MS = 2000;
/** After this long the page says it is taking longer than usual. */
export const SLOW_AFTER_MS = 30_000;
/** After this long the page stops asking by itself; the buyer can still press "Check again". */
export const GIVE_UP_AFTER_MS = 120_000;

/** The delay before the next read, or false once the page has waited long enough. */
export function pollDelayMs(waitedMs: number): number | false {
  return waitedMs < GIVE_UP_AFTER_MS ? POLL_EVERY_MS : false;
}

/** True once the wait is long enough to tell the buyer what to do instead of only a spinner. */
export function isWaitSlow(waitedMs: number): boolean {
  return waitedMs >= SLOW_AFTER_MS;
}
