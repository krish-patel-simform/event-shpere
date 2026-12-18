import "server-only";
import { reportFailure } from "../../../core/http/report-failure";
import { enqueueNotificationEmails } from "../../email/server";
import {
  NOTIFICATION_SWEEP_BATCH_SIZE,
  NOTIFICATION_SWEEP_INTERVAL_MS,
  NOTIFICATION_SWEEP_MAX_AGE_MS,
  NOTIFICATION_SWEEP_MIN_AGE_MS,
} from "../constants";
import {
  notificationTypeSchema,
  type NotificationType,
} from "../schemas/notification.schema";
import { channelsFor } from "../utils/notification-registry";
import { enqueuePushMany } from "./notification-push.queue";
import {
  notificationSweepStore,
  type NotificationSweepStore,
  type SweepChannel,
} from "./notification-sweep.store";
import {
  notificationRepository,
  type NotificationRepository,
} from "./notification.repository";

export type NotificationSweeperDeps = {
  repository: Pick<
    NotificationRepository,
    "findUnsentPushIds" | "findUnsentEmailIds"
  >;
  store: Pick<NotificationSweepStore, "claim" | "release">;
  enqueuePush: (notificationIds: readonly string[]) => Promise<void>;
  enqueueEmail: (notificationIds: readonly string[]) => Promise<void>;
  now?: () => Date;
};

const allTypes: readonly NotificationType[] = notificationTypeSchema.options;

/** The types the matrix sends by push, and by email (always, or only when urgent). */
const pushTypes = allTypes.filter((type) => channelsFor(type).includes("push"));
const emailAlways = allTypes.filter((type) =>
  channelsFor(type).includes("email"),
);
const emailIfUrgent = allTypes.filter(
  (type) =>
    !emailAlways.includes(type) &&
    channelsFor(type, { isUrgent: true }).includes("email"),
);

/**
 * The safety net under the push and email queues. A notification is saved first and its jobs are
 * queued after the commit; if Redis is down at that moment, the notification exists but no job
 * does, and the person would never be pushed or emailed. The sweeper finds those: a notification
 * that is old enough for its normal delivery to be over, young enough to still matter, and whose
 * `push_sent_at` / `email_sent_at` is still empty.
 *
 * It queues each notification AT MOST ONCE per channel (a flag in Redis). A person with no push
 * device can never have `push_sent_at` stamped, so without the flag they would be queued every
 * run; with it they cost one job that finds no device and ends. Job ids are fixed per
 * notification, and both workers skip a notification that is already stamped, so a sweep that
 * overlaps a delivery that was only slow sends nothing twice.
 *
 * In-app needs no sweep: the live stream reads Postgres at least every 20 s.
 */
export function createNotificationSweeper(deps: NotificationSweeperDeps) {
  const now = deps.now ?? (() => new Date());

  /** Claims, queues, and gives the claims back when queueing fails. Reports; never throws. */
  async function requeue(
    channel: SweepChannel,
    ids: readonly string[],
    enqueue: (notificationIds: readonly string[]) => Promise<void>,
  ): Promise<number> {
    if (ids.length === 0) return 0;
    let claimed: string[] = [];
    try {
      claimed = await deps.store.claim(channel, ids);
      if (claimed.length === 0) return 0;
      await enqueue(claimed);
      return claimed.length;
    } catch (error) {
      // Ids and a count only. The claims go back so the next run tries these again.
      reportFailure(
        `[notifications] sweep could not queue ${claimed.length || ids.length} ${channel} job(s), first id ${claimed[0] ?? ids[0]}:`,
        error,
      );
      await deps.store.release(channel, claimed).catch(() => undefined);
      return 0;
    }
  }

  return {
    /** One pass. Answers how many jobs it queued per channel. */
    async sweep(): Promise<{ push: number; email: number }> {
      const at = now().getTime();
      const window = {
        olderThan: new Date(at - NOTIFICATION_SWEEP_MIN_AGE_MS),
        newerThan: new Date(at - NOTIFICATION_SWEEP_MAX_AGE_MS),
        limit: NOTIFICATION_SWEEP_BATCH_SIZE,
      };

      const [pushIds, emailIds] = await Promise.all([
        deps.repository.findUnsentPushIds({ types: pushTypes, ...window }),
        deps.repository.findUnsentEmailIds({
          always: emailAlways,
          ifUrgent: emailIfUrgent,
          ...window,
        }),
      ]);

      return {
        push: await requeue("push", pushIds, deps.enqueuePush),
        email: await requeue("email", emailIds, deps.enqueueEmail),
      };
    },
  };
}

export const notificationSweeper = createNotificationSweeper({
  repository: notificationRepository,
  store: notificationSweepStore,
  enqueuePush: enqueuePushMany,
  enqueueEmail: enqueueNotificationEmails,
});

/**
 * Starts the regular sweep (the worker script calls it). Runs once now and then every few
 * minutes. A failure is reported and never stops the timer. Returns the function that stops it.
 */
export function startNotificationSweeper(): () => void {
  const run = () =>
    notificationSweeper
      .sweep()
      .then(({ push, email }) => {
        if (push > 0 || email > 0) {
          console.log(
            `[notifications] sweep re-queued ${push} push and ${email} email job(s)`,
          );
        }
      })
      .catch((error: unknown) =>
        reportFailure("[notifications] sweep failed:", error),
      );
  void run();
  const timer = setInterval(run, NOTIFICATION_SWEEP_INTERVAL_MS);
  return () => clearInterval(timer);
}
