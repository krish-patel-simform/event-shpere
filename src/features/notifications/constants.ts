// ---- Queues -------------------------------------------------------------------------------------

/** The in-app channel's queue. BullMQ names cannot contain ":". */
export const IN_APP_QUEUE_NAME = "notification-in-app";

/**
 * Each channel has its OWN dead letter queue, next to its own queue. Only in-app exists now; push
 * adds its line in its phase. Email has none here: a notification email is a new job in the
 * existing email queue, so it fails into the existing `email-dead-letter` queue.
 */
export const NOTIFICATION_DEAD_LETTER_QUEUE_NAMES = {
  in_app: "notification-in-app-dead-letter",
} as const;

/** A channel that has a dead letter queue in this module. */
export type DeadLetterChannel =
  keyof typeof NOTIFICATION_DEAD_LETTER_QUEUE_NAMES;

/** How many times an in-app job is tried before it goes to the dead letter queue. */
export const IN_APP_JOB_ATTEMPTS = 3;

/** The first retry waits this long, the next twice as long (5 s, then 10 s). */
export const IN_APP_BACKOFF_MS = 5_000;

/**
 * The id of an in-app job is this prefix + the notification id (a BullMQ id cannot contain ":").
 * Adding the same notification again while its job is still queued is ignored, so a double
 * dispatch delivers once.
 */
export const IN_APP_JOB_ID_PREFIX = "in-app-";

// ---- Dead letter cleanup ------------------------------------------------------------------------

/**
 * How long a dead letter waits in Redis before the cleanup removes it. A waiting job never expires
 * by itself. A dead letter holds only ids and a short error code, so it is not sensitive.
 */
export const NOTIFICATION_DEAD_LETTER_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

/** How often the worker removes dead letters older than the retention. */
export const NOTIFICATION_DEAD_LETTER_CLEANUP_INTERVAL_MS = 60 * 60 * 1000;

// ---- The doorbell -------------------------------------------------------------------------------

/**
 * One small counter per person in Redis. The in-app worker bumps it when a notification is
 * delivered; the live stream reads it every second and only then reads Postgres. It deletes itself
 * this long after its first bump, so old counters do not pile up. A lost counter only costs one
 * extra read.
 */
export const CHANGE_COUNTER_TTL_SECONDS = 6 * 60 * 60;

// ---- The live stream (app/api/me/notifications/stream/route.ts) ---------------------------------

/**
 * A serverless function is cut after about 60 s (the route's `maxDuration`, written as a literal
 * there). The stream ends itself a little earlier and the browser reconnects on its own.
 */
export const STREAM_MAX_MS = 55_000;

/** How often the stream asks "anything new?": one cheap Redis read, no database. */
export const STREAM_CHECK_EVERY_MS = 1_000;

/**
 * Postgres is read again at least this often even when the counter did not move. It catches a
 * lost doorbell. (When Redis cannot answer at all there is no counter to look at, so the stream
 * reads Postgres on every check instead.)
 */
export const STREAM_SAFETY_REFRESH_MS = 20_000;
