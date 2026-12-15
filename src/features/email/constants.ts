/** How many times a queued email is tried (with backoff) before it goes to the dead letter queue. */
export const EMAIL_JOB_ATTEMPTS = 3;

/**
 * How long a dead letter stays in the dead letter queue before it is cleaned away. Long enough
 * for an admin to look at it by hand. A queue never expires waiting jobs by itself, and each one
 * holds a one-time link, so the worker cleans them (see email-dead-letter.queue.ts).
 */
export const EMAIL_DEAD_LETTER_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
/** How often the worker removes dead letters older than the retention. */
export const EMAIL_DEAD_LETTER_CLEANUP_INTERVAL_MS = 60 * 60 * 1000;

/**
 * The manual retry is a NEW job in the email queue with the id "retry-<original id>". The fixed id
 * means a double click adds it once, and the worker uses the prefix to know that a failing job is
 * a manual retry: it goes back to the dead letter queue under the original id. The failed retry
 * job is removed from the email queue, so the same id is free for the next retry.
 */
export const EMAIL_RETRY_JOB_ID_PREFIX = "retry-";

/** How long an emailed verification code (OTP) works. */
export const EMAIL_OTP_TTL_MINUTES = 5;
/** Wrong codes allowed per emailed code; then it is deleted and a new code is needed. */
export const EMAIL_OTP_MAX_ATTEMPTS = 5;
/**
 * After a verification email is sent, the next resend for the same address waits this long.
 * The resend route is public, so without it anyone could fill someone else's inbox.
 */
export const EMAIL_OTP_RESEND_COOLDOWN_SECONDS = 60;
/**
 * After a "forgot password" email is accepted for an address, the next request for it waits this
 * long. That route is public, and every request sends an email and ends the older reset links.
 */
export const PASSWORD_RESET_REQUEST_COOLDOWN_SECONDS = 60;
