import "server-only";
import { Queue, type Job } from "bullmq";
import { reportFailure } from "../../../core/http/report-failure";
import { queueConnection } from "../../../core/redis/redis";
import {
  NOTIFICATION_DEAD_LETTER_QUEUE_NAMES,
  NOTIFICATION_DEAD_LETTER_RETENTION_MS,
  type DeadLetterChannel,
} from "../constants";
import {
  notificationJobSchema,
  type DeadLetterEnvelope,
} from "../schemas/notification-job.schema";
import { errorCodeOf } from "../utils/notification-error-code";

// A dead letter queue is a normal BullMQ queue with NO worker: a job added here just waits until
// someone retries or discards it. Every channel has its OWN one (see the constants), so the failures
// of one channel never mix with another's. Created on first use (builds and tests never connect to
// Redis) and kept on globalThis so Next's dev hot-reload does not open a new connection.
const globalForQueues = globalThis as unknown as {
  notificationDeadLetterQueues?: Partial<Record<DeadLetterChannel, Queue>>;
};

export function getNotificationDeadLetterQueue(
  channel: DeadLetterChannel,
): Queue {
  const queues = (globalForQueues.notificationDeadLetterQueues ??= {});
  queues[channel] ??= new Queue(NOTIFICATION_DEAD_LETTER_QUEUE_NAMES[channel], {
    connection: queueConnection,
    // No attempts, no backoff, no removeOnComplete/removeOnFail: nothing processes these jobs.
    // A waiting job never expires on its own, so cleanNotificationDeadLetters() removes old ones.
  });
  return queues[channel];
}

/** The id a dead letter has: stable per notification, so the same one is stored once. */
export const deadLetterJobId = (notificationId: string) =>
  `dead-${notificationId}`;

/**
 * True when this job will not be tried again, so the next step is the dead letter queue: it used
 * all its attempts, OR the error says a retry cannot help (`retryable: false`, which BullMQ also
 * honours by ending the job at once). The error is the one the "failed" event gave.
 */
export function hasNoAttemptsLeft(job: Job, error?: unknown): boolean {
  const notRetryable =
    typeof error === "object" &&
    error !== null &&
    (error as { retryable?: unknown }).retryable === false;
  return notRetryable || job.attemptsMade >= (job.opts.attempts ?? 1);
}

/**
 * Parks a job that failed for good: copies which notification it was for, the channel, a short
 * error code and the numbers into the channel's dead letter queue, then removes the job from its own
 * queue. Called by a channel's worker from its "failed" event, only when hasNoAttemptsLeft(job).
 *
 * Only ids and a code are stored, never the raw error message and never any content. The dead
 * letter is saved BEFORE the failed job is removed: if the worker dies in between, the failed job
 * stays in its queue (removeOnFail keeps it a day) and nothing is lost.
 *
 * Returns false when the job cannot be parked because its data holds no valid notification id (it
 * cannot name what failed): it is reported and left where it is.
 */
export async function moveToNotificationDeadLetter(
  channel: DeadLetterChannel,
  job: Job,
  error: unknown,
): Promise<boolean> {
  const data = notificationJobSchema.safeParse(job.data);
  if (!data.success || !job.id) {
    reportFailure(
      `[notifications] ${channel} job ${job.id} has no valid notification id, not parked:`,
      data.success ? new Error("missing job id") : data.error,
    );
    return false;
  }

  const envelope: DeadLetterEnvelope = {
    notificationId: data.data.notificationId,
    channel,
    errorCode: errorCodeOf(error),
    attempts: job.attemptsMade,
    originalJobId: job.id,
    failedAt: job.finishedOn ?? Date.now(),
  };

  const queue = getNotificationDeadLetterQueue(channel);
  const id = deadLetterJobId(envelope.notificationId);
  // A leftover entry with the same id (an earlier failure of the same notification) is replaced.
  await (await queue.getJob(id))?.remove();
  await queue.add(channel, envelope, { jobId: id });
  await job.remove();
  return true;
}

/**
 * Removes the channel's dead letters older than the retention. Returns the ids it removed. A dead
 * letter is "waiting" (nothing processes it), so that is the state cleaned. Called by the worker.
 */
export async function cleanNotificationDeadLetters(
  channel: DeadLetterChannel,
): Promise<string[]> {
  return getNotificationDeadLetterQueue(channel).clean(
    NOTIFICATION_DEAD_LETTER_RETENTION_MS,
    1000,
    "wait",
  );
}
