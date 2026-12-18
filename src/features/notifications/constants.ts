// ---- Queues -------------------------------------------------------------------------------------

/** The in-app channel's queue. BullMQ names cannot contain ":". */
export const IN_APP_QUEUE_NAME = "notification-in-app";

/** The push channel's queue. BullMQ names cannot contain ":". */
export const PUSH_QUEUE_NAME = "notification-push";

/**
 * Each channel has its OWN dead letter queue, next to its own queue. In-app and push exist now.
 * Email has none here: a notification email is a new job in the existing email queue, so it fails
 * into the existing `email-dead-letter` queue.
 */
export const NOTIFICATION_DEAD_LETTER_QUEUE_NAMES = {
  in_app: "notification-in-app-dead-letter",
  push: "notification-push-dead-letter",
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

/**
 * How many times a push job is tried before it goes to the dead letter queue. More than in-app: a
 * push service that answers 429 or 5xx usually recovers within minutes, and the waits are 10 s,
 * 20 s, 40 s, 80 s.
 */
export const PUSH_JOB_ATTEMPTS = 5;

/** The first push retry waits this long, each next one twice as long. */
export const PUSH_BACKOFF_MS = 10_000;

/** Same idea as the in-app prefix: a fixed id makes a double dispatch deliver once. */
export const PUSH_JOB_ID_PREFIX = "push-";

// ---- Dead letter cleanup ------------------------------------------------------------------------

/**
 * How long a dead letter waits in Redis before the cleanup removes it. A waiting job never expires
 * by itself. A dead letter holds only ids and a short error code, so it is not sensitive.
 */
export const NOTIFICATION_DEAD_LETTER_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

/** How often the worker removes dead letters older than the retention. */
export const NOTIFICATION_DEAD_LETTER_CLEANUP_INTERVAL_MS = 60 * 60 * 1000;

// ---- The sweeper --------------------------------------------------------------------------------

/**
 * How often the worker looks for notifications whose push or email was never delivered (for
 * example because Redis was down when the notification was created, so no job was ever queued).
 */
export const NOTIFICATION_SWEEP_INTERVAL_MS = 5 * 60 * 1000;

/**
 * A notification must be at least this old before it is swept: a delivery that is only waiting
 * for its next retry (the push backoff adds up to 150 s) must not be mistaken for a lost one.
 */
export const NOTIFICATION_SWEEP_MIN_AGE_MS = 5 * 60 * 1000;

/** Older than this it is no longer worth pushing: an alert two hours late is noise. */
export const NOTIFICATION_SWEEP_MAX_AGE_MS = 2 * 60 * 60 * 1000;

/** The most notifications one run re-queues per channel; a bigger backlog goes on next run. */
export const NOTIFICATION_SWEEP_BATCH_SIZE = 500;

/**
 * A notification is swept at most ONCE: this flag in Redis remembers it. Without it a person with
 * no push device (their `push_sent_at` can never be stamped) would be re-queued every run for two
 * hours. The flag outlives the sweep window, so it is never swept twice.
 */
export const NOTIFICATION_SWEEP_FLAG_TTL_SECONDS = 24 * 60 * 60;

// ---- Retention ----------------------------------------------------------------------------------

/**
 * A notification that was READ and is older than this is deleted by the daily cleanup. An unread
 * one is never deleted: the person has not seen it yet.
 */
export const NOTIFICATION_RETENTION_DAYS = 90;

/** The most rows one DELETE removes: a big cleanup goes in pieces, so it never holds the table. */
export const NOTIFICATION_RETENTION_BATCH_SIZE = 1_000;

/**
 * The most pieces one cleanup run removes (so at most 20,000 rows). A run that finds more stops
 * there and the next day's run carries on: the job always ends in a few seconds.
 */
export const NOTIFICATION_RETENTION_MAX_BATCHES = 20;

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
