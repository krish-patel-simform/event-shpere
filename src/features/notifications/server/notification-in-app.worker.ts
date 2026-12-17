import "server-only";
import { Worker, type Job } from "bullmq";
import { reportFailure } from "../../../core/http/report-failure";
import { queueConnection } from "../../../core/redis/redis";
import {
  IN_APP_QUEUE_NAME,
  NOTIFICATION_DEAD_LETTER_CLEANUP_INTERVAL_MS,
} from "../constants";
import { notificationJobSchema } from "../schemas/notification-job.schema";
import { errorCodeOf } from "../utils/notification-error-code";
import { notificationChangeSignal } from "./notification-change-signal";
import {
  cleanNotificationDeadLetters,
  hasNoAttemptsLeft,
  moveToNotificationDeadLetter,
} from "./notification-dead-letter.queue";
import { notificationRepository } from "./notification.repository";

/**
 * Delivers ONE in-app notification: finds out whose it is and rings that person's doorbell, so a
 * stream that is open for them reads the new row. Throwing makes BullMQ retry the job (and after
 * the last attempt the "failed" handler parks it in the in-app dead letter queue).
 *
 * The job holds only the notification id; the content is never read here.
 */
export async function processInAppJob(job: Job): Promise<void> {
  const { notificationId } = notificationJobSchema.parse(job.data);

  const userId = await notificationRepository.findOwner(notificationId);
  // Gone (its owner's account was deleted): nothing to deliver and nothing a retry could fix.
  if (!userId) return;

  await notificationChangeSignal.bump(userId);
}

export function startInAppWorker(): Worker {
  const worker = new Worker(IN_APP_QUEUE_NAME, processInAppJob, {
    connection: queueConnection,
    concurrency: 10,
  });

  // Never log job.data or a raw error message: only the job id and a short code.
  worker.on("completed", (job) =>
    console.log(`[notifications] in-app delivered (${job.id})`),
  );
  worker.on("failed", (job, error) => {
    if (job && hasNoAttemptsLeft(job)) {
      // Failed for good: save it in the in-app dead letter queue, then take it out of THIS queue.
      reportFailure(
        `[notifications] in-app job ${job.id} failed for good (${errorCodeOf(error)}), moving it to the dead letter queue:`,
        error,
      );
      moveToNotificationDeadLetter("in_app", job, error).catch(
        (moveError: unknown) =>
          reportFailure(
            `[notifications] in-app job ${job.id} could not be moved to the dead letter queue:`,
            moveError,
          ),
      );
      return;
    }
    console.error(
      `[notifications] in-app job ${job?.id} failed, attempt ${job?.attemptsMade}: ${errorCodeOf(error)}`,
    );
  });
  return worker;
}

/**
 * Starts the regular cleanup of the in-app dead letters (a waiting job never expires by itself).
 * Runs once now and then every hour. Returns the function that stops it.
 */
export function startInAppDeadLetterCleanup(): () => void {
  const run = () =>
    cleanNotificationDeadLetters("in_app").catch((error: unknown) =>
      reportFailure(
        "[notifications] in-app dead letter cleanup failed:",
        error,
      ),
    );
  void run();
  const timer = setInterval(run, NOTIFICATION_DEAD_LETTER_CLEANUP_INTERVAL_MS);
  return () => clearInterval(timer);
}
