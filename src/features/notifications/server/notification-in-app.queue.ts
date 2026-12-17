import "server-only";
import { Queue } from "bullmq";
import { queueConnection } from "../../../core/redis/redis";
import {
  IN_APP_BACKOFF_MS,
  IN_APP_JOB_ATTEMPTS,
  IN_APP_JOB_ID_PREFIX,
  IN_APP_QUEUE_NAME,
} from "../constants";
import type { NotificationJob } from "../schemas/notification-job.schema";

// Created on first use, not at import time, so builds and tests never connect to Redis.
// Kept on globalThis so Next's dev hot-reload does not open a new connection each time.
const globalForQueue = globalThis as unknown as {
  notificationInAppQueue?: Queue;
};

export function getInAppQueue(): Queue {
  globalForQueue.notificationInAppQueue ??= new Queue(IN_APP_QUEUE_NAME, {
    connection: queueConnection,
    defaultJobOptions: {
      attempts: IN_APP_JOB_ATTEMPTS, // a Redis hiccup: try again, 5 s then 10 s later
      backoff: { type: "exponential", delay: IN_APP_BACKOFF_MS },
      // A delivered job is gone at once: nothing stays in Redis for a notification that worked.
      removeOnComplete: true,
      // What happens to a job that FAILS on its last attempt:
      //   1. the worker saves it in the dead letter queue (notification-dead-letter.queue.ts),
      //   2. and only then removes it from THIS queue.
      // The job is not deleted by Redis at the moment it fails, on purpose: if the worker died
      // between failing and parking, the failed job would be the only record. This age (1 day) is
      // only that safety net; a worker that did its job has already removed it.
      removeOnFail: { age: 24 * 60 * 60 },
    },
  });
  return globalForQueue.notificationInAppQueue;
}

/** The id the in-app job of a notification has: the same notification can only be queued once. */
export const inAppJobId = (notificationId: string) =>
  `${IN_APP_JOB_ID_PREFIX}${notificationId}`;

/** The most jobs one `addBulk` call carries: an event with thousands of attendees goes in pieces. */
const BULK_CHUNK = 500;

/**
 * Queues the in-app delivery of these notifications: the worker rings each person's doorbell. Each
 * job holds ONLY the notification id. One `addBulk` call per chunk, not one round trip per person.
 * Call it after the database commit, never inside the transaction, or the worker could look for a
 * row that is not visible yet.
 */
export async function enqueueInAppMany(
  notificationIds: readonly string[],
): Promise<void> {
  const queue = getInAppQueue();
  for (let start = 0; start < notificationIds.length; start += BULK_CHUNK) {
    const chunk = notificationIds.slice(start, start + BULK_CHUNK);
    await queue.addBulk(
      chunk.map((notificationId) => {
        const data: NotificationJob = { notificationId };
        return {
          name: "deliver",
          data,
          opts: { jobId: inAppJobId(notificationId) },
        };
      }),
    );
  }
}
