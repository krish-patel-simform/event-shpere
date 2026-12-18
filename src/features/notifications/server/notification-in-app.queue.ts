import "server-only";
import {
  IN_APP_BACKOFF_MS,
  IN_APP_JOB_ATTEMPTS,
  IN_APP_JOB_ID_PREFIX,
  IN_APP_QUEUE_NAME,
} from "../constants";
import { createChannelQueue } from "./notification-channel-queue";

// The in-app channel's queue: the worker rings the person's doorbell for each job. How a channel
// queue works (retries, removal, bulk adds) is in notification-channel-queue.ts.
const inApp = createChannelQueue({
  queueName: IN_APP_QUEUE_NAME,
  globalKey: "notificationInAppQueue",
  attempts: IN_APP_JOB_ATTEMPTS,
  backoffMs: IN_APP_BACKOFF_MS,
  jobIdPrefix: IN_APP_JOB_ID_PREFIX,
  jobName: "deliver",
});

export const getInAppQueue = inApp.getQueue;

/** The id the in-app job of a notification has: the same notification can only be queued once. */
export const inAppJobId = inApp.jobId;

/** Queues the in-app delivery of these notifications (ids only), in pieces of 500. */
export const enqueueInAppMany = inApp.enqueueMany;

/** An admin's manual retry of one in-app delivery: same job id, one attempt. */
export const enqueueInAppRetry = inApp.enqueueRetry;
