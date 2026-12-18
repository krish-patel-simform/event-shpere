import "server-only";
import type { CurrentUser } from "../../../core/auth/server/auth-session";
// Direct file import: the core/http barrel also pulls in the route wrapper and cookies.
import { NotFoundError } from "../../../core/http/errors";
import { reportFailure } from "../../../core/http/report-failure";
import type { PageMeta } from "../../../core/http/response";
import type {
  NotificationDto,
  NotificationListQuery,
  NotificationType,
  ReadAllResultDto,
  UnreadCountDto,
} from "../schemas/notification.schema";
import {
  channelsFor,
  type NotificationChannel,
} from "../utils/notification-registry";
import { enqueueInAppMany } from "./notification-in-app.queue";
import { enqueueNotificationEmails } from "../../email/server";
import { enqueuePushMany } from "./notification-push.queue";
import { toNotificationDto } from "./notification.dto";
import {
  notificationRepository,
  type DbExecutor,
  type NotificationRepository,
} from "./notification.repository";

/** Who is asking: the signed-in user from the access token. */
export type NotificationActor = Pick<CurrentUser, "id">;

/**
 * What a producer hands over. The text is written by the producer (it knows the event title, the
 * amount, ...); the service decides everything else. Fill only the links the type needs
 * (docs/notifications-plan.md): a registration for `registration_*` and `checked_in`, a payment for
 * `payment_failed`, a refund for `refund_processed`, a poll for `poll_opened`, a session for
 * `session_*`, an event for `event_cancelled` and `announcement`.
 */
export type NotifyInput = {
  userId: string;
  type: NotificationType;
  title: string;
  body?: string;
  eventId?: string;
  sessionId?: string;
  registrationId?: string;
  paymentId?: string;
  refundId?: string;
  pollId?: string;
  /** Only an announcement can be urgent (an urgent one is also emailed). Ignored otherwise. */
  isUrgent?: boolean;
};

/** What `notify` answers: the new notification's id and the channels it will use. */
export type NotifyResult = { id: string; channels: NotificationChannel[] };

/** The most notifications one read of the live stream returns. */
const STREAM_BATCH_SIZE = 50;

/** The most rows one INSERT writes: an event with thousands of attendees goes in pieces. */
const INSERT_BATCH_SIZE = 500;

/**
 * One message for MANY people (the attendees of an event, the seat holders of a session): the same
 * text and links, one row per person.
 */
export type NotifyManyInput = Omit<NotifyInput, "userId"> & {
  userIds: readonly string[];
};

/**
 * Queues the jobs of ONE channel. Never throws: a failure is reported with the number of jobs and
 * the first id only, and does not touch the other channels.
 */
async function queueChannel(
  label: string,
  ids: readonly string[],
  add: (notificationIds: readonly string[]) => Promise<void>,
): Promise<void> {
  if (ids.length === 0) return;
  try {
    await add(ids);
  } catch (error) {
    reportFailure(
      `[notifications] could not queue ${ids.length} ${label} job(s), first id ${ids[0]}:`,
      error,
    );
  }
}

export type NotificationServiceDeps = {
  repository: NotificationRepository;
  /** Adds the in-app jobs of these notifications to their queue. */
  enqueueInAppMany?: (notificationIds: readonly string[]) => Promise<void>;
  /** Adds the push jobs of these notifications to their queue. */
  enqueuePushMany?: (notificationIds: readonly string[]) => Promise<void>;
  /** Adds the email jobs of these notifications to the email queue (ids only). */
  enqueueEmailMany?: (notificationIds: readonly string[]) => Promise<void>;
  now?: () => Date;
};

/**
 * The notification center (NOTIF-7) and the way every other feature creates a notification
 * (NOTIF-2 and the later producers).
 *
 * The reading methods work on the signed-in user's own rows: the user id comes from the login and
 * goes into every query, so there is no way to ask for someone else's notifications. A
 * notification of someone else answers the same "not found" as one that does not exist.
 */
export function createNotificationService(deps: NotificationServiceDeps) {
  const { repository } = deps;
  const addInAppJobs = deps.enqueueInAppMany ?? enqueueInAppMany;
  const addPushJobs = deps.enqueuePushMany ?? enqueuePushMany;
  const addEmailJobs = deps.enqueueEmailMany ?? enqueueNotificationEmails;
  const now = deps.now ?? (() => new Date());

  /** The row one notification becomes. `isUrgent` only counts for an announcement. */
  function toRow(input: NotifyInput) {
    return {
      userId: input.userId,
      type: input.type,
      title: input.title,
      body: input.body ?? null,
      eventId: input.eventId ?? null,
      sessionId: input.sessionId ?? null,
      registrationId: input.registrationId ?? null,
      paymentId: input.paymentId ?? null,
      refundId: input.refundId ?? null,
      pollId: input.pollId ?? null,
      isUrgent: input.type === "announcement" && input.isUrgent === true,
    };
  }

  return {
    /**
     * Creates one notification. Called by the feature that made the thing happen, with `executor`
     * set to ITS transaction, so the notification is saved or rolled back together with the
     * change it is about (a rolled-back registration leaves no "you are registered" behind).
     *
     * Returns the id and the channels the notification will use. The in-app row is written here;
     * `dispatch` queues push and email from these channels after the commit.
     */
    async notify(
      input: NotifyInput,
      executor?: DbExecutor,
    ): Promise<NotifyResult> {
      const row = toRow(input);
      const { id } = await repository.insert(row, executor);
      return {
        id,
        channels: channelsFor(input.type, { isUrgent: row.isUrgent }),
      };
    },

    /**
     * Creates the same notification for many people (the attendees of a cancelled event, the seat
     * holders of a session), one row each, in as few statements as possible. Same rule as
     * `notify`: pass the caller's transaction so the rows are saved or rolled back with the change
     * they are about, and call `dispatch` with the answer after the commit.
     *
     * A person listed twice gets ONE row. An empty list writes nothing and answers [].
     */
    async notifyMany(
      input: NotifyManyInput,
      executor?: DbExecutor,
    ): Promise<NotifyResult[]> {
      const { userIds, ...message } = input;
      const unique = [...new Set(userIds)];
      const results: NotifyResult[] = [];
      for (let start = 0; start < unique.length; start += INSERT_BATCH_SIZE) {
        const rows = unique
          .slice(start, start + INSERT_BATCH_SIZE)
          .map((userId) => toRow({ ...message, userId }));
        const ids = await repository.insertMany(rows, executor);
        const channels = channelsFor(input.type, {
          isUrgent: rows[0]?.isUrgent ?? false,
        });
        for (const id of ids) results.push({ id, channels: [...channels] });
      }
      return results;
    },

    /**
     * Hands the notifications `notify` wrote to the channels' queues, each notification to the
     * channels the matrix gives it (in-app, push, and email for an urgent announcement). Call it AFTER the
     * database transaction committed, never inside it: a worker could otherwise look for a row
     * that is not visible yet.
     *
     * It never throws: the notification is already saved, so a Redis outage must not fail the
     * registration or the payment. Each channel is queued on its own, so one channel failing never
     * stops another. A job that could not be queued is reported (ids only): the person still sees
     * the notification on the next page load, and an open stream finds it at its next safety
     * refresh. (A push that was not queued is simply not sent: the in-app copy is the record.)
     */
    async dispatch(results: readonly NotifyResult[]): Promise<void> {
      const idsFor = (channel: NotificationChannel) =>
        results
          .filter((result) => result.channels.includes(channel))
          .map((result) => result.id);
      await Promise.all([
        queueChannel("in-app", idsFor("in_app"), addInAppJobs),
        queueChannel("push", idsFor("push"), addPushJobs),
        queueChannel("email", idsFor("email"), addEmailJobs),
      ]);
    },

    /**
     * Where a live stream starts: the notification it continues after. A reconnecting browser
     * sends the id of the last notification it received (`Last-Event-ID`); if that is the
     * person's own, the stream resumes after it and nothing is missed. Otherwise (first connect,
     * or an id that is not theirs) it starts after their newest one: the list endpoint gives the
     * history, the stream only brings what is new. `null` = they have no notifications yet.
     */
    async streamStart(
      actor: NotificationActor,
      lastEventId: string | undefined,
    ): Promise<string | null> {
      if (lastEventId && (await repository.exists(actor.id, lastEventId))) {
        return lastEventId;
      }
      return (await repository.findLatestId(actor.id)) ?? null;
    },

    /**
     * The notifications that arrived after `cursor`, oldest first, each with the unread count as
     * it is now. `cursor` of the answer is the last one sent; `hasMore` says the batch was full,
     * so the caller reads again at once.
     */
    async streamNext(
      actor: NotificationActor,
      cursor: string | null,
    ): Promise<{
      items: NotificationDto[];
      unreadCount: number;
      cursor: string | null;
      hasMore: boolean;
    }> {
      const rows = await repository.findAfter(
        actor.id,
        cursor,
        STREAM_BATCH_SIZE,
      );
      const items = rows.map(toNotificationDto);
      return {
        items,
        unreadCount: items.length ? await repository.countUnread(actor.id) : 0,
        cursor: items.at(-1)?.id ?? cursor,
        hasMore: rows.length === STREAM_BATCH_SIZE,
      };
    },

    /** One page of the person's notifications, newest first, filtered by the tab. */
    async listMine(
      query: NotificationListQuery,
      actor: NotificationActor,
    ): Promise<{ items: NotificationDto[]; meta: PageMeta }> {
      const { rows, total } = await repository.findPage(
        actor.id,
        query.filter,
        {
          limit: query.pageSize,
          offset: (query.page - 1) * query.pageSize,
        },
      );
      return {
        items: rows.map(toNotificationDto),
        meta: { page: query.page, pageSize: query.pageSize, total },
      };
    },

    /** The number on the badge. */
    async unreadCount(actor: NotificationActor): Promise<UnreadCountDto> {
      return { count: await repository.countUnread(actor.id) };
    },

    /**
     * Marks one notification read. Reading one that is already read is fine (nothing changes, the
     * first read time stays). Someone else's, or one that does not exist: 404.
     */
    async markRead(id: string, actor: NotificationActor): Promise<void> {
      const changed = await repository.markRead(actor.id, id, now());
      if (!changed && !(await repository.exists(actor.id, id))) {
        throw new NotFoundError("Notification not found");
      }
    },

    /** Marks every unread notification of the person read. */
    async markAllRead(actor: NotificationActor): Promise<ReadAllResultDto> {
      return { updated: await repository.markAllRead(actor.id, now()) };
    },
  };
}

export type NotificationService = ReturnType<typeof createNotificationService>;

export const notificationService = createNotificationService({
  repository: notificationRepository,
});
