import "server-only";
import {
  assertUnderDailyLimit,
  type AssertUnderDailyLimit,
} from "../../../core/http/daily-limit";
import { ConflictError, RateLimitError } from "../../../core/http/errors";
import {
  eventAccess,
  type EventAccess,
  type EventActor,
} from "../../events/server";
import {
  notificationService,
  type NotificationService,
} from "../../notifications/server";
import {
  ANNOUNCEMENT_COOLDOWN_SECONDS,
  ANNOUNCEMENT_MAX_PER_EVENT_PER_DAY,
} from "../constants";
import type {
  SendAnnouncementBody,
  SendAnnouncementResultDto,
} from "../schemas/announcement.schema";
import {
  announcementCooldownStore,
  type AnnouncementCooldownStore,
} from "./announcement-cooldown.store";
import {
  announcementRepository,
  type AnnouncementRepository,
} from "./announcement.repository";

export type AnnouncementServiceDeps = {
  repository: Pick<
    AnnouncementRepository,
    "transaction" | "findRegisteredUserIds"
  >;
  /** Who may touch which event: the one rule every organizer action on an event shares. */
  eventAccess: Pick<EventAccess, "getEventIfOrgOwns">;
  /** Writes the attendees' notifications and queues their delivery. */
  notifications: Pick<NotificationService, "notifyMany" | "dispatch">;
  /** One announcement at a time per event (stops a double click). */
  cooldown: Pick<AnnouncementCooldownStore, "claim">;
  /** Caps how many announcements one organizer sends for one event per day. */
  assertUnderDailyLimit: AssertUnderDailyLimit;
  /** The current time; injected in tests. */
  now?: () => Date;
};

/**
 * Event announcements (ORG-3, NOTIF-6): an organizer writes a short message and everyone who
 * holds a ticket for the event is told, in the notification center and by push.
 */
export function createAnnouncementService(deps: AnnouncementServiceDeps) {
  const now = deps.now ?? (() => new Date());

  return {
    /**
     * Sends one announcement to the people registered for the event.
     *
     * Who may send: the organizer who OWNS the event (an admin can look at an event but not write
     * to it, and someone else's event is a 404, never a 403). The event must be published and not
     * over: a draft has no attendees, a cancelled event already told them, and a message after the
     * event ended reaches no one in time.
     *
     * The guards come before any work, so a refused request costs nothing: one announcement per
     * event at a time, and a daily pace. The notifications are written in ONE transaction (all
     * attendees or nobody) and queued after the commit; a queue failure never fails the send,
     * because the notifications are already saved.
     *
     * Answers how many people were told (0 when nobody holds a ticket yet; nothing is saved).
     */
    async send(
      eventId: string,
      input: SendAnnouncementBody,
      actor: EventActor,
    ): Promise<SendAnnouncementResultDto> {
      const event = await deps.eventAccess.getEventIfOrgOwns(eventId, actor, {
        write: true,
      });
      if (event.status !== "published") {
        throw new ConflictError(
          "EVENT_NOT_PUBLISHED",
          "Announcements can only be sent for a published event",
        );
      }
      if (event.endAt < now()) {
        throw new ConflictError(
          "EVENT_ENDED",
          "This event is over, so an announcement would reach no one in time",
        );
      }

      if (!(await deps.cooldown.claim(eventId))) {
        throw new RateLimitError(
          `An announcement was just sent for this event. Wait ${ANNOUNCEMENT_COOLDOWN_SECONDS} seconds before sending another.`,
          ANNOUNCEMENT_COOLDOWN_SECONDS,
        );
      }
      await deps.assertUnderDailyLimit(
        `announcement:${eventId}`,
        actor.id,
        ANNOUNCEMENT_MAX_PER_EVENT_PER_DAY,
      );

      const notices = await deps.repository.transaction(async (tx) => {
        const userIds = await deps.repository.findRegisteredUserIds(
          eventId,
          tx,
        );
        if (userIds.length === 0) return [];
        return deps.notifications.notifyMany(
          {
            userIds,
            type: "announcement",
            title: input.title,
            body: input.message || undefined,
            eventId,
            isUrgent: input.isUrgent,
          },
          tx,
        );
      });

      // After the commit, never inside it: a worker could otherwise look for a row that is not
      // visible yet. It never throws.
      await deps.notifications.dispatch(notices);
      return { recipients: notices.length };
    },
  };
}

export const announcementService = createAnnouncementService({
  repository: announcementRepository,
  eventAccess,
  notifications: notificationService,
  cooldown: announcementCooldownStore,
  assertUnderDailyLimit,
});
export type AnnouncementService = typeof announcementService;
