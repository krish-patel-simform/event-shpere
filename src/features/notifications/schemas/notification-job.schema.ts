import { z } from "zod";
import { notificationChannels } from "../utils/notification-registry";

// What travels through Redis. Job data crosses the network and sits in Redis, so it holds ONLY ids
// and codes: never a title, a body, an address or a push key. The worker re-validates it before use.

/** The data of a channel job: which notification to deliver. The content is read from Postgres. */
export const notificationJobSchema = z
  .object({ notificationId: z.uuid() })
  .strict();
export type NotificationJob = z.infer<typeof notificationJobSchema>;

/**
 * Why a job ended in the dead letter queue: a short code from a closed list, never the raw error
 * message (it can echo an address or an endpoint URL).
 */
export const deadLetterErrorCodes = [
  "REDIS_UNAVAILABLE",
  "TIMEOUT",
  "INVALID_JOB",
  // Push: the push service said "slow down" (429) on every try.
  "PUSH_RATE_LIMITED",
  // Push: the push service (or the connection to it) kept failing: 5xx, timeout, no connection.
  "PUSH_PROVIDER_UNAVAILABLE",
  // Push: the push service refused our request (bad VAPID key, payload refused): a retry cannot help.
  "PUSH_REJECTED",
  // Push: this server has no VAPID settings, so nothing could be sent.
  "PUSH_NOT_CONFIGURED",
  "UNKNOWN",
] as const;
export const deadLetterErrorCodeSchema = z.enum(deadLetterErrorCodes);
export type DeadLetterErrorCode = z.infer<typeof deadLetterErrorCodeSchema>;

/**
 * The data of a dead letter in a channel's OWN dead letter queue (`channel` says which one). Ids,
 * the channel, a code and the numbers an admin needs to decide. Nothing personal.
 */
export const deadLetterEnvelopeSchema = z.object({
  notificationId: z.uuid(),
  channel: z.enum(notificationChannels),
  errorCode: deadLetterErrorCodeSchema,
  /** How many times the job was tried. */
  attempts: z.number().int().min(1),
  /** The id the job had in its channel's queue. */
  originalJobId: z.string().min(1),
  /** Milliseconds since the epoch. */
  failedAt: z.number().int().min(0),
});
export type DeadLetterEnvelope = z.infer<typeof deadLetterEnvelopeSchema>;
