import "server-only";
import type { Job, Worker } from "bullmq";
import { IN_APP_QUEUE_NAME } from "../constants";
import { notificationJobSchema } from "../schemas/notification-job.schema";
import { notificationChangeSignal } from "./notification-change-signal";
import {
  startChannelDeadLetterCleanup,
  startChannelWorker,
} from "./notification-channel-worker";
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
  return startChannelWorker({
    channel: "in_app",
    label: "in-app",
    queueName: IN_APP_QUEUE_NAME,
    processor: processInAppJob,
    concurrency: 10,
  });
}

/** Starts the hourly cleanup of the in-app dead letters. Returns the function that stops it. */
export function startInAppDeadLetterCleanup(): () => void {
  return startChannelDeadLetterCleanup("in_app", "in-app");
}
