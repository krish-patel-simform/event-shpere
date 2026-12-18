import "server-only";
import { Worker, type Processor } from "bullmq";
import { reportFailure } from "../../../core/http/report-failure";
import { queueConnection } from "../../../core/redis/redis";
import {
  NOTIFICATION_DEAD_LETTER_CLEANUP_INTERVAL_MS,
  type DeadLetterChannel,
} from "../constants";
import { errorCodeOf } from "../utils/notification-error-code";
import {
  cleanNotificationDeadLetters,
  hasNoAttemptsLeft,
  moveToNotificationDeadLetter,
} from "./notification-dead-letter.queue";

// What every channel's worker (in-app, push) has in common: how a failed job is told apart from a
// job that will be tried again, and how a job that failed for good is parked in the channel's dead
// letter queue. A channel's own file only supplies what it does with one job.

export type ChannelWorkerConfig = {
  /** Which dead letter queue its failures go to. */
  channel: DeadLetterChannel;
  /** How the channel is named in log lines ("in-app", "push"). */
  label: string;
  queueName: string;
  /** What the worker does with one job. Throwing makes BullMQ retry it. */
  processor: Processor;
  concurrency?: number;
};

export function startChannelWorker(config: ChannelWorkerConfig): Worker {
  const { channel, label } = config;
  const worker = new Worker(config.queueName, config.processor, {
    connection: queueConnection,
    concurrency: config.concurrency ?? 10,
  });

  // A lost or slow Redis connection (BullMQ retries it by itself): one short line, not a stack trace.
  worker.on("error", (error) =>
    console.error(
      `[notifications] ${label} redis connection error: ${errorCodeOf(error)}`,
    ),
  );
  // Never log job.data or a raw error message: only the job id and a short code.
  worker.on("completed", (job) =>
    console.log(`[notifications] ${label} delivered (${job.id})`),
  );
  worker.on("failed", (job, error) => {
    if (job && hasNoAttemptsLeft(job, error)) {
      // Failed for good: save it in the channel's dead letter queue, then take it out of THIS queue.
      reportFailure(
        `[notifications] ${label} job ${job.id} failed for good (${errorCodeOf(error)}), moving it to the dead letter queue:`,
        error,
      );
      moveToNotificationDeadLetter(channel, job, error).catch(
        (moveError: unknown) =>
          reportFailure(
            `[notifications] ${label} job ${job.id} could not be moved to the dead letter queue:`,
            moveError,
          ),
      );
      return;
    }
    console.error(
      `[notifications] ${label} job ${job?.id} failed, attempt ${job?.attemptsMade}: ${errorCodeOf(error)}`,
    );
  });
  return worker;
}

/**
 * Starts the regular cleanup of a channel's dead letters (a waiting job never expires by itself).
 * Runs once now and then every hour. Returns the function that stops it.
 */
export function startChannelDeadLetterCleanup(
  channel: DeadLetterChannel,
  label: string,
): () => void {
  const run = () =>
    cleanNotificationDeadLetters(channel).catch((error: unknown) =>
      reportFailure(
        `[notifications] ${label} dead letter cleanup failed:`,
        error,
      ),
    );
  void run();
  const timer = setInterval(run, NOTIFICATION_DEAD_LETTER_CLEANUP_INTERVAL_MS);
  return () => clearInterval(timer);
}
