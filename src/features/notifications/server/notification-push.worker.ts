import "server-only";
import type { Job, Worker } from "bullmq";
import { reportFailure } from "../../../core/http/report-failure";
import { PUSH_QUEUE_NAME } from "../constants";
import { notificationJobSchema } from "../schemas/notification-job.schema";
import { channelsFor } from "../utils/notification-registry";
import {
  startChannelDeadLetterCleanup,
  startChannelWorker,
} from "./notification-channel-worker";
import { toNotificationDto } from "./notification.dto";
import { buildPushPayload } from "./notification-push.payload";
import { PushFatalError, PushRetryableError } from "./notification-push.errors";
import {
  notificationRepository,
  type NotificationRepository,
} from "./notification.repository";
import {
  pushSubscriptionRepository,
  type PushDeliveryTarget,
  type PushSubscriptionRepository,
} from "./push-subscription.repository";
import {
  webPushGateway,
  type PushResult,
  type WebPushGateway,
} from "./web-push.gateway";

export type PushProcessorDeps = {
  notifications: Pick<NotificationRepository, "findForPush" | "markPushSent">;
  devices: Pick<
    PushSubscriptionRepository,
    "findActiveTargets" | "markUsed" | "disable"
  >;
  gateway: Pick<WebPushGateway, "sendPushNotification">;
  now?: () => Date;
};

type Outcome = { target: PushDeliveryTarget; result: PushResult };

const isRetry = (
  result: PushResult,
): result is Extract<PushResult, { status: "retry" }> =>
  result.status === "retry";

/**
 * What to throw when NO device accepted the message, or null when there is nothing left to retry
 * (every device was gone). A device that could be tried again wins over one that cannot, because
 * the retry may still work for it.
 */
function failureOf(outcomes: readonly Outcome[]): Error | null {
  const retry = outcomes.map((outcome) => outcome.result).find(isRetry);
  if (retry) {
    return new PushRetryableError(
      retry.reason === "rate_limited"
        ? "PUSH_RATE_LIMITED"
        : "PUSH_PROVIDER_UNAVAILABLE",
    );
  }
  if (outcomes.some(({ result }) => result.status === "not_configured")) {
    return new PushFatalError("PUSH_NOT_CONFIGURED");
  }
  if (outcomes.some(({ result }) => result.status === "fatal")) {
    return new PushFatalError("PUSH_REJECTED");
  }
  return null;
}

/**
 * Makes the processor of a push job. A job holds only the notification id; everything else is read
 * here, from Postgres, at the moment of sending: the text, the owner, the owner's devices.
 *
 *  1. Stop quietly when there is nothing to do: the notification is gone, it was already pushed (a
 *     repeated or retried job), its type does not use push, or the person has no device.
 *  2. Send the same message to EVERY active device of the person, in parallel.
 *  3. Per device: accepted → `last_used_at`; 404/410 → the device is switched off for good.
 *  4. At least one device accepted → `push_sent_at` is stamped and the job is DONE, even if another
 *     device failed: throwing would retry, and the devices that already got it would get it again.
 *  5. No device accepted → throw: a retryable error when it may pass (BullMQ retries with a growing
 *     wait), a fatal one when a retry cannot help (the job goes straight to the dead letter queue).
 *
 * Nothing sensitive is logged or thrown: the errors carry a code from a closed list, never an
 * address, a key or a reply from the push service.
 */
export function createPushProcessor(deps: PushProcessorDeps) {
  const { notifications, devices, gateway } = deps;
  const now = deps.now ?? (() => new Date());

  return async function processPushJob(job: Pick<Job, "data">): Promise<void> {
    const { notificationId } = notificationJobSchema.parse(job.data);

    const row = await notifications.findForPush(notificationId);
    if (!row || row.pushSentAt) return;
    // A stray job for a type that does not use push (the matrix says which do) sends nothing.
    if (!channelsFor(row.type, { isUrgent: row.isUrgent }).includes("push")) {
      return;
    }

    const targets = await devices.findActiveTargets(row.userId);
    if (targets.length === 0) return; // no device: nothing to send, `push_sent_at` stays empty

    const payload = JSON.stringify(buildPushPayload(toNotificationDto(row)));
    const outcomes: Outcome[] = await Promise.all(
      targets.map(async (target) => ({
        target,
        result: await gateway.sendPushNotification(target, payload),
      })),
    );

    const at = now();
    const idsWith = (status: PushResult["status"]) =>
      outcomes
        .filter(({ result }) => result.status === status)
        .map(({ target }) => target.id);
    const accepted = idsWith("sent");
    await devices.markUsed(accepted, at);
    await Promise.all(idsWith("gone").map((id) => devices.disable(id, at)));

    if (accepted.length > 0) {
      await notifications.markPushSent(row.id, at);
      const refused = idsWith("fatal").length;
      if (refused > 0) {
        // Delivered, but a device's push service refused the message: a setup problem worth seeing.
        reportFailure(
          `[notifications] push ${row.id} delivered, but ${refused} device(s) refused it:`,
          new PushFatalError("PUSH_REJECTED"),
        );
      }
      return;
    }

    const failure = failureOf(outcomes);
    if (failure) throw failure;
  };
}

/** The processor wired to the real database and the real push gateway. */
export const processPushJob = createPushProcessor({
  notifications: notificationRepository,
  devices: pushSubscriptionRepository,
  gateway: webPushGateway,
});

export function startPushWorker(): Worker {
  return startChannelWorker({
    channel: "push",
    label: "push",
    queueName: PUSH_QUEUE_NAME,
    processor: processPushJob,
    concurrency: 10,
  });
}

/** Starts the hourly cleanup of the push dead letters. Returns the function that stops it. */
export function startPushDeadLetterCleanup(): () => void {
  return startChannelDeadLetterCleanup("push", "push");
}
