import "server-only";
import { Queue, type Job } from "bullmq";
import { queueConnection } from "../../../core/redis/redis";
import {
  EMAIL_DEAD_LETTER_RETENTION_MS,
  EMAIL_JOB_ATTEMPTS,
  EMAIL_RETRY_JOB_ID_PREFIX,
} from "../constants";
import type { EmailDeadLetterEnvelope } from "../schemas/email-dead-letter.schemas";

export const EMAIL_DEAD_LETTER_QUEUE_NAME = "email-dead-letter";

// The dead letter queue is a normal BullMQ queue with NO worker: a job added here just waits
// until an admin retries or discards it. Created on first use (builds and tests never connect
// to Redis) and kept on globalThis so Next's dev hot-reload does not open a new connection.
const globalForQueue = globalThis as unknown as {
  emailDeadLetterQueue?: Queue;
};

export function getEmailDeadLetterQueue(): Queue {
  globalForQueue.emailDeadLetterQueue ??= new Queue(
    EMAIL_DEAD_LETTER_QUEUE_NAME,
    {
      connection: queueConnection,
      // No attempts and no backoff: nothing processes these jobs, so there is nothing to retry.
      // No removeOnComplete / removeOnFail either: they never complete or fail. A waiting job
      // never expires on its own, so cleanEmailDeadLetters() below removes the old ones.
    },
  );
  return globalForQueue.emailDeadLetterQueue;
}

/** The id a dead letter has in this queue: stable per email, so the same email is stored once. */
export const deadLetterJobId = (originalJobId: string) =>
  `dead-${originalJobId}`;

/** True when this email job has used all its attempts: the next step is the dead letter queue. */
export function hasNoAttemptsLeft(job: Job): boolean {
  return job.attemptsMade >= (job.opts.attempts ?? 1);
}

/**
 * Puts an email job that failed for good into the dead letter queue. Called by the worker from
 * its "failed" event, only when hasNoAttemptsLeft(job).
 *
 * The manual retry is a job with the id "retry-<original id>" and one attempt: when that one
 * fails, the dead letter goes back into the queue under the ORIGINAL id, and the admin can retry
 * it again. The retry removed the first entry, but a crash between the two steps could leave it,
 * so a leftover entry with the same id is replaced.
 */
export async function moveToEmailDeadLetter(
  job: Job,
  error: Error,
): Promise<void> {
  const jobId = job.id ?? "unknown";
  const isManualRetry = jobId.startsWith(EMAIL_RETRY_JOB_ID_PREFIX);
  const originalJobId = isManualRetry
    ? jobId.slice(EMAIL_RETRY_JOB_ID_PREFIX.length)
    : jobId;

  const envelope: EmailDeadLetterEnvelope = {
    original: {
      name: job.name,
      data: job.data,
      jobId: originalJobId,
      createdAt: job.timestamp,
    },
    failure: {
      // The sending code keeps user data out of this message; the cap only keeps one bad
      // message from filling Redis.
      reason: error.message.slice(0, 300),
      attempts: job.attemptsMade + (isManualRetry ? EMAIL_JOB_ATTEMPTS : 0),
      failedAt: job.finishedOn ?? Date.now(),
    },
  };

  const queue = getEmailDeadLetterQueue();
  const id = deadLetterJobId(originalJobId);
  await (await queue.getJob(id))?.remove();
  await queue.add(job.name, envelope, { jobId: id });
  // Only now, with the dead letter safely stored: drop the failed job from the email queue, so
  // the email (and its one-time link) is not kept twice. If the worker crashed before this line,
  // the failed job just stays there until its 1 day retention ends: nothing is lost.
  await job.remove();
}

/**
 * Removes dead letters older than the retention. Each one holds a one-time link in its data, so
 * it must not stay in Redis forever. Returns the ids it removed. Called by the worker process.
 */
export async function cleanEmailDeadLetters(): Promise<string[]> {
  return getEmailDeadLetterQueue().clean(
    EMAIL_DEAD_LETTER_RETENTION_MS,
    1000,
    "wait",
  );
}
