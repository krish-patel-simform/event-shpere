import "server-only";
import {
  PUSH_BACKOFF_MS,
  PUSH_JOB_ATTEMPTS,
  PUSH_JOB_ID_PREFIX,
  PUSH_QUEUE_NAME,
} from "../constants";
import { createChannelQueue } from "./notification-channel-queue";

// The push channel's queue: the worker sends the notification to every device of the person. A job
// holds only the notification id, never the text or a device address (the worker reads them from
// Postgres). How a channel queue works is in notification-channel-queue.ts.
const push = createChannelQueue({
  queueName: PUSH_QUEUE_NAME,
  globalKey: "notificationPushQueue",
  attempts: PUSH_JOB_ATTEMPTS,
  backoffMs: PUSH_BACKOFF_MS,
  jobIdPrefix: PUSH_JOB_ID_PREFIX,
  jobName: "push",
});

export const getPushQueue = push.getQueue;

/** The id the push job of a notification has: the same notification can only be queued once. */
export const pushJobId = push.jobId;

/** Queues the push of these notifications (ids only), in pieces of 500. */
export const enqueuePushMany = push.enqueueMany;

/** An admin's manual retry of one push: same job id, one attempt. */
export const enqueuePushRetry = push.enqueueRetry;
