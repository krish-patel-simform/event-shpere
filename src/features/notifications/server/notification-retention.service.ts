import "server-only";
import {
  NOTIFICATION_RETENTION_BATCH_SIZE,
  NOTIFICATION_RETENTION_DAYS,
  NOTIFICATION_RETENTION_MAX_BATCHES,
} from "../constants";
import {
  notificationRepository,
  type NotificationRepository,
} from "./notification.repository";

const DAY_MS = 24 * 60 * 60 * 1000;

export type NotificationRetentionDeps = {
  repository: Pick<NotificationRepository, "deleteReadCreatedBefore">;
  now?: () => Date;
};

/**
 * The daily cleanup of old notifications (a cron route calls it). Without it the table only grows.
 * It deletes notifications that were READ and are older than the retention; an unread one is kept
 * until the person reads it.
 */
export function createNotificationRetentionService(
  deps: NotificationRetentionDeps,
) {
  const now = deps.now ?? (() => new Date());

  return {
    /**
     * Deletes in pieces of NOTIFICATION_RETENTION_BATCH_SIZE, at most
     * NOTIFICATION_RETENTION_MAX_BATCHES of them per run, so one run always ends quickly and a big
     * backlog is worked off over a few days. Safe to run twice: it only removes what is already
     * old. Answers only a count, never an id or a text.
     */
    async cleanOld(): Promise<{ removed: number }> {
      const cutoff = new Date(
        now().getTime() - NOTIFICATION_RETENTION_DAYS * DAY_MS,
      );
      let removed = 0;
      for (let piece = 0; piece < NOTIFICATION_RETENTION_MAX_BATCHES; piece++) {
        const deleted = await deps.repository.deleteReadCreatedBefore(
          cutoff,
          NOTIFICATION_RETENTION_BATCH_SIZE,
        );
        removed += deleted;
        // A short piece means there is nothing left to delete.
        if (deleted < NOTIFICATION_RETENTION_BATCH_SIZE) break;
      }
      return { removed };
    },
  };
}

export const notificationRetentionService = createNotificationRetentionService({
  repository: notificationRepository,
});
export type NotificationRetentionService = typeof notificationRetentionService;
