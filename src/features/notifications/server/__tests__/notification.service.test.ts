import { NotFoundError } from "../../../../core/http/errors";
import { notificationSchema } from "../../schemas/notification.schema";
import { createNotificationService } from "../notification.service";
import type {
  NotificationRepository,
  NotificationRow,
} from "../notification.repository";

// Empty factories: the DB client, Redis and env are never loaded.
jest.mock("../notification.repository", () => ({}));
jest.mock("../notification-in-app.queue", () => ({ enqueueInApp: jest.fn() }));
jest.mock("../notification-push.queue", () => ({ enqueuePushMany: jest.fn() }));
jest.mock("../../../email/server", () => ({
  enqueueNotificationEmails: jest.fn(),
}));
jest.mock("../../../../core/http/report-failure", () => ({
  reportFailure: jest.fn(),
}));

const userId = "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e";
const otherUserId = "9f8e7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f";
const notificationId = "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d01";
const eventId = "8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10";
const registrationId = "3c4d5e6f-7a8b-4c9d-8e0f-2a3b4c5d6e7f";
const NOW = new Date("2026-12-17T10:00:00.000Z");
const actor = { id: userId };

const row: NotificationRow = {
  id: notificationId,
  userId,
  type: "registration_confirmed",
  title: "You're registered for Cloud Native Day.",
  body: null,
  eventId,
  sessionId: null,
  registrationId,
  paymentId: null,
  refundId: null,
  pollId: null,
  isUrgent: false,
  readAt: null,
  pushSentAt: null,
  emailSentAt: null,
  createdAt: new Date("2026-12-17T09:00:00.000Z"),
  updatedAt: new Date("2026-12-17T09:00:00.000Z"),
  eventSlug: "cloud-native-day",
};

function setup() {
  const repository = {
    insert: jest.fn().mockResolvedValue({ id: notificationId }),
    findPage: jest.fn().mockResolvedValue({ rows: [row], total: 1 }),
    countUnread: jest.fn().mockResolvedValue(3),
    exists: jest.fn().mockResolvedValue(true),
    markRead: jest.fn().mockResolvedValue(true),
    markAllRead: jest.fn().mockResolvedValue(2),
    insertMany: jest.fn().mockResolvedValue([notificationId]),
    findLatestId: jest.fn().mockResolvedValue(notificationId),
    findAfter: jest.fn().mockResolvedValue([row]),
  };
  const enqueueInAppMany = jest.fn().mockResolvedValue(undefined);
  const enqueuePushMany = jest.fn().mockResolvedValue(undefined);
  const enqueueEmailMany = jest.fn().mockResolvedValue(undefined);
  const service = createNotificationService({
    repository: repository as unknown as NotificationRepository,
    enqueueInAppMany,
    enqueuePushMany,
    enqueueEmailMany,
    now: () => NOW,
  });
  return {
    service,
    repository,
    enqueueInAppMany,
    enqueuePushMany,
    enqueueEmailMany,
  };
}

const OTHER_ID = "5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b";

describe("notificationService.notify", () => {
  it("writes the row for the person, with only the links it was given", async () => {
    const { service, repository } = setup();

    await service.notify({
      userId,
      type: "registration_confirmed",
      title: "You're registered.",
      eventId,
      registrationId,
    });

    expect(repository.insert).toHaveBeenCalledWith(
      {
        userId,
        type: "registration_confirmed",
        title: "You're registered.",
        body: null,
        eventId,
        sessionId: null,
        registrationId,
        paymentId: null,
        refundId: null,
        pollId: null,
        isUrgent: false,
      },
      undefined,
    );
  });

  it("writes it in the caller's transaction when one is given", async () => {
    const { service, repository } = setup();
    const tx = {} as never;

    await service.notify(
      { userId, type: "checked_in", title: "Checked in." },
      tx,
    );

    expect(repository.insert).toHaveBeenCalledWith(expect.anything(), tx);
  });

  it("answers the id and the channels of the type", async () => {
    const { service } = setup();

    await expect(
      service.notify({
        userId,
        type: "registration_confirmed",
        title: "Registered.",
      }),
    ).resolves.toEqual({
      id: notificationId,
      channels: ["in_app", "push"],
    });
  });

  it("keeps urgent for an announcement, and adds email for it", async () => {
    const { service, repository } = setup();

    const result = await service.notify({
      userId,
      type: "announcement",
      title: "Doors open early.",
      isUrgent: true,
    });

    expect(repository.insert).toHaveBeenCalledWith(
      expect.objectContaining({ isUrgent: true }),
      undefined,
    );
    expect(result.channels).toEqual(["in_app", "push", "email"]);
  });

  it("drops urgent on any other type, so it never reaches the table", async () => {
    const { service, repository } = setup();

    const result = await service.notify({
      userId,
      type: "session_updated",
      title: "Moved.",
      isUrgent: true,
    });

    expect(repository.insert).toHaveBeenCalledWith(
      expect.objectContaining({ isUrgent: false }),
      undefined,
    );
    expect(result.channels).toEqual(["in_app", "push"]);
  });
});

describe("notificationService.listMine", () => {
  const query = { filter: "all", page: 1, pageSize: 10 } as const;

  it("reads only the signed-in user's page, by the page numbers", async () => {
    const { service, repository } = setup();

    await service.listMine({ ...query, filter: "unread", page: 3 }, actor);

    expect(repository.findPage).toHaveBeenCalledWith(userId, "unread", {
      limit: 10,
      offset: 20,
    });
  });

  it("answers DTOs that match the schema, and the paging meta", async () => {
    const { service } = setup();

    const { items, meta } = await service.listMine(query, actor);

    expect(meta).toEqual({ page: 1, pageSize: 10, total: 1 });
    expect(() => notificationSchema.parse(items[0])).not.toThrow();
    expect(items[0]).toMatchObject({
      id: notificationId,
      body: "",
      readAt: null,
      createdAt: "2026-12-17T09:00:00.000Z",
      action: { label: "View ticket", href: `/my-tickets/${eventId}` },
    });
  });

  it("links a paid ticket's notification to the receipt in the payment history", async () => {
    const paymentId = "5d6e7f8a-9b0c-4d1e-8f2a-3b4c5d6e7f8a";
    const { service, repository } = setup();
    repository.findPage.mockResolvedValue({
      rows: [{ ...row, paymentId }],
      total: 1,
    });

    const { items } = await service.listMine(query, actor);

    expect(items[0].action).toEqual({
      label: "View receipt",
      href: `/payment-history/${paymentId}`,
    });
  });

  it("hides the owner, the linked ids and the push and email state", async () => {
    const { service } = setup();

    const { items } = await service.listMine(query, actor);

    for (const hidden of [
      "userId",
      "eventId",
      "registrationId",
      "paymentId",
      "refundId",
      "pollId",
      "sessionId",
      "pushSentAt",
      "emailSentAt",
      "updatedAt",
      "eventSlug",
    ]) {
      expect(items[0]).not.toHaveProperty(hidden);
    }
  });

  it("answers an empty page without an error", async () => {
    const { service, repository } = setup();
    repository.findPage.mockResolvedValue({ rows: [], total: 0 });

    await expect(service.listMine(query, actor)).resolves.toEqual({
      items: [],
      meta: { page: 1, pageSize: 10, total: 0 },
    });
  });
});

describe("notificationService.unreadCount", () => {
  it("counts the signed-in user's unread notifications", async () => {
    const { service, repository } = setup();

    await expect(service.unreadCount(actor)).resolves.toEqual({ count: 3 });
    expect(repository.countUnread).toHaveBeenCalledWith(userId);
  });
});

describe("notificationService.markRead", () => {
  it("marks the person's own notification read, now", async () => {
    const { service, repository } = setup();

    await service.markRead(notificationId, actor);

    expect(repository.markRead).toHaveBeenCalledWith(
      userId,
      notificationId,
      NOW,
    );
  });

  it("is fine for a notification that is already read", async () => {
    const { service, repository } = setup();
    repository.markRead.mockResolvedValue(false);
    repository.exists.mockResolvedValue(true);

    await expect(
      service.markRead(notificationId, actor),
    ).resolves.toBeUndefined();
  });

  it("answers not found for someone else's notification, the same as one that does not exist", async () => {
    const { service, repository } = setup();
    repository.markRead.mockResolvedValue(false);
    repository.exists.mockResolvedValue(false);

    await expect(
      service.markRead(notificationId, { id: otherUserId }),
    ).rejects.toBeInstanceOf(NotFoundError);
    // Both questions were asked for the CALLER, never for the owner.
    expect(repository.markRead).toHaveBeenCalledWith(
      otherUserId,
      notificationId,
      NOW,
    );
    expect(repository.exists).toHaveBeenCalledWith(otherUserId, notificationId);
  });
});

describe("notificationService.markAllRead", () => {
  it("marks only the signed-in user's unread notifications and says how many", async () => {
    const { service, repository } = setup();

    await expect(service.markAllRead(actor)).resolves.toEqual({ updated: 2 });
    expect(repository.markAllRead).toHaveBeenCalledWith(userId, NOW);
  });

  it("answers 0 when there was nothing to mark", async () => {
    const { service, repository } = setup();
    repository.markAllRead.mockResolvedValue(0);

    await expect(service.markAllRead(actor)).resolves.toEqual({ updated: 0 });
  });
});

describe("notificationService.dispatch", () => {
  it("adds the in-app jobs of all the notifications in ONE call, holding only their ids", async () => {
    const { service, enqueueInAppMany } = setup();

    await service.dispatch([
      { id: notificationId, channels: ["in_app", "push", "email"] },
      { id: OTHER_ID, channels: ["in_app"] },
    ]);

    expect(enqueueInAppMany).toHaveBeenCalledTimes(1);
    expect(enqueueInAppMany).toHaveBeenCalledWith([notificationId, OTHER_ID]);
  });

  it("leaves out a notification that does not use the in-app channel", async () => {
    const { service, enqueueInAppMany } = setup();

    await service.dispatch([
      { id: notificationId, channels: ["push", "email"] },
      { id: OTHER_ID, channels: ["in_app"] },
    ]);

    expect(enqueueInAppMany).toHaveBeenCalledWith([OTHER_ID]);
  });

  it("adds nothing when no notification uses the in-app channel", async () => {
    const { service, enqueueInAppMany } = setup();

    await service.dispatch([
      { id: notificationId, channels: ["push", "email"] },
    ]);

    expect(enqueueInAppMany).not.toHaveBeenCalled();
  });

  it("does nothing for an empty list", async () => {
    const { service, enqueueInAppMany } = setup();

    await service.dispatch([]);

    expect(enqueueInAppMany).not.toHaveBeenCalled();
  });

  it("never throws when Redis is down: it reports how many and the first id", async () => {
    const { service, enqueueInAppMany } = setup();
    enqueueInAppMany.mockRejectedValueOnce(new Error("Connection is closed."));

    await expect(
      service.dispatch([
        { id: notificationId, channels: ["in_app"] },
        { id: OTHER_ID, channels: ["in_app"] },
      ]),
    ).resolves.toBeUndefined();

    const { reportFailure } = jest.requireMock(
      "../../../../core/http/report-failure",
    ) as { reportFailure: jest.Mock };
    expect(reportFailure).toHaveBeenCalledTimes(1);
    expect(reportFailure.mock.calls[0][0]).toContain("2 in-app job(s)");
    expect(reportFailure.mock.calls[0][0]).toContain(notificationId);
  });

  describe("email", () => {
    beforeEach(() => jest.clearAllMocks());

    it("adds the email jobs, holding only the ids, of the notifications that use email", async () => {
      const { service, enqueueEmailMany } = setup();

      await service.dispatch([
        { id: notificationId, channels: ["in_app", "push", "email"] },
        { id: OTHER_ID, channels: ["in_app", "push"] },
      ]);

      expect(enqueueEmailMany).toHaveBeenCalledTimes(1);
      expect(enqueueEmailMany).toHaveBeenCalledWith([notificationId]);
    });

    it("adds no email job when nobody uses email", async () => {
      const { service, enqueueEmailMany } = setup();

      await service.dispatch([
        { id: notificationId, channels: ["in_app", "push"] },
      ]);

      expect(enqueueEmailMany).not.toHaveBeenCalled();
    });

    it("an email queue that fails never stops in-app or push, and never throws", async () => {
      const { service, enqueueInAppMany, enqueuePushMany, enqueueEmailMany } =
        setup();
      enqueueEmailMany.mockRejectedValueOnce(
        new Error("Connection is closed."),
      );

      await expect(
        service.dispatch([
          { id: notificationId, channels: ["in_app", "push", "email"] },
        ]),
      ).resolves.toBeUndefined();

      expect(enqueueInAppMany).toHaveBeenCalledWith([notificationId]);
      expect(enqueuePushMany).toHaveBeenCalledWith([notificationId]);
      const { reportFailure } = jest.requireMock(
        "../../../../core/http/report-failure",
      ) as { reportFailure: jest.Mock };
      expect(reportFailure).toHaveBeenCalledTimes(1);
      expect(reportFailure.mock.calls[0][0]).toContain("1 email job(s)");
    });
  });

  describe("push", () => {
    beforeEach(() => jest.clearAllMocks());

    it("adds the push jobs, holding only the ids, of the notifications that use push", async () => {
      const { service, enqueuePushMany } = setup();

      await service.dispatch([
        { id: notificationId, channels: ["in_app", "push", "email"] },
        { id: OTHER_ID, channels: ["in_app"] },
      ]);

      expect(enqueuePushMany).toHaveBeenCalledTimes(1);
      expect(enqueuePushMany).toHaveBeenCalledWith([notificationId]);
    });

    it("adds no push job for a type without push (password_changed, refund_processed)", async () => {
      const { service, enqueuePushMany } = setup();

      await service.dispatch([
        { id: notificationId, channels: ["in_app", "email"] },
      ]);

      expect(enqueuePushMany).not.toHaveBeenCalled();
    });

    it("queues in-app and push each with their own notifications", async () => {
      const { service, enqueueInAppMany, enqueuePushMany } = setup();

      await service.dispatch([
        { id: notificationId, channels: ["in_app", "push"] },
        { id: OTHER_ID, channels: ["in_app"] },
      ]);

      expect(enqueueInAppMany).toHaveBeenCalledWith([notificationId, OTHER_ID]);
      expect(enqueuePushMany).toHaveBeenCalledWith([notificationId]);
    });

    it("a push queue that fails never stops the in-app channel, and never throws", async () => {
      const { service, enqueueInAppMany, enqueuePushMany } = setup();
      enqueuePushMany.mockRejectedValueOnce(new Error("Connection is closed."));

      await expect(
        service.dispatch([
          { id: notificationId, channels: ["in_app", "push"] },
        ]),
      ).resolves.toBeUndefined();

      expect(enqueueInAppMany).toHaveBeenCalledWith([notificationId]);
      const { reportFailure } = jest.requireMock(
        "../../../../core/http/report-failure",
      ) as { reportFailure: jest.Mock };
      expect(reportFailure).toHaveBeenCalledTimes(1);
      expect(reportFailure.mock.calls[0][0]).toContain("1 push job(s)");
      expect(reportFailure.mock.calls[0][0]).toContain(notificationId);
    });

    it("an in-app queue that fails never stops the push channel", async () => {
      const { service, enqueueInAppMany, enqueuePushMany } = setup();
      enqueueInAppMany.mockRejectedValueOnce(
        new Error("Connection is closed."),
      );

      await expect(
        service.dispatch([
          { id: notificationId, channels: ["in_app", "push"] },
        ]),
      ).resolves.toBeUndefined();

      expect(enqueuePushMany).toHaveBeenCalledWith([notificationId]);
    });
  });
});

describe("notificationService.notifyMany", () => {
  const message = {
    type: "event_cancelled" as const,
    title: "Cloud Native Day was cancelled.",
    body: "If you paid, your refund is on its way.",
    eventId,
  };

  it("writes one row per person with the same text and links, in one statement", async () => {
    const { service, repository } = setup();
    repository.insertMany.mockResolvedValue([notificationId, OTHER_ID]);
    const tx = {} as never;

    const results = await service.notifyMany(
      { ...message, userIds: [userId, otherUserId] },
      tx,
    );

    expect(repository.insertMany).toHaveBeenCalledTimes(1);
    const [rows, executor] = repository.insertMany.mock.calls[0];
    expect(executor).toBe(tx);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      userId,
      type: "event_cancelled",
      title: message.title,
      body: message.body,
      eventId,
      sessionId: null,
      isUrgent: false,
    });
    expect(rows[1]).toMatchObject({ userId: otherUserId, eventId });
    expect(results).toEqual([
      { id: notificationId, channels: ["in_app", "push"] },
      { id: OTHER_ID, channels: ["in_app", "push"] },
    ]);
  });

  it("writes ONE row for a person listed twice", async () => {
    const { service, repository } = setup();
    repository.insertMany.mockResolvedValue([notificationId]);

    await service.notifyMany({ ...message, userIds: [userId, userId] });

    expect(repository.insertMany.mock.calls[0][0]).toHaveLength(1);
  });

  it("writes nothing and answers [] for nobody", async () => {
    const { service, repository } = setup();

    await expect(
      service.notifyMany({ ...message, userIds: [] }),
    ).resolves.toEqual([]);
    expect(repository.insertMany).not.toHaveBeenCalled();
  });

  it("splits a big audience into statements of 500 rows, keeping the order of the answers", async () => {
    const { service, repository } = setup();
    const users = Array.from(
      { length: 1_100 },
      (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
    );
    repository.insertMany.mockImplementation(async (rows: unknown[]) =>
      rows.map(
        (_row, i) => `n-${repository.insertMany.mock.calls.length}-${i}`,
      ),
    );

    const results = await service.notifyMany({ ...message, userIds: users });

    expect(
      repository.insertMany.mock.calls.map(([rows]) => rows.length),
    ).toEqual([500, 500, 100]);
    expect(results).toHaveLength(1_100);
    expect(results[0].id).toBe("n-1-0");
    expect(results[1_099].id).toBe("n-3-99");
  });

  it("gives every person's notification the channels of the type", async () => {
    const { service, repository } = setup();
    repository.insertMany.mockResolvedValue([notificationId]);

    const results = await service.notifyMany({
      type: "session_updated",
      title: "Session changed.",
      sessionId: "5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b",
      userIds: [userId],
    });

    expect(results[0].channels).toEqual(["in_app", "push"]);
  });

  it("lets a database failure through, so the caller's transaction rolls back", async () => {
    const { service, repository } = setup();
    repository.insertMany.mockRejectedValue(new Error("database down"));

    await expect(
      service.notifyMany({ ...message, userIds: [userId] }),
    ).rejects.toThrow("database down");
  });
});

describe("notificationService.streamStart", () => {
  it("resumes after the notification the browser last received, when it is the person's own", async () => {
    const { service, repository } = setup();

    await expect(service.streamStart(actor, OTHER_ID)).resolves.toBe(OTHER_ID);
    expect(repository.exists).toHaveBeenCalledWith(userId, OTHER_ID);
    expect(repository.findLatestId).not.toHaveBeenCalled();
  });

  it("starts after the person's newest notification when the id is not theirs (or gone)", async () => {
    const { service, repository } = setup();
    repository.exists.mockResolvedValue(false);

    await expect(service.streamStart(actor, OTHER_ID)).resolves.toBe(
      notificationId,
    );
  });

  it("starts after the newest one on a first connection (no Last-Event-ID)", async () => {
    const { service, repository } = setup();

    await expect(service.streamStart(actor, undefined)).resolves.toBe(
      notificationId,
    );
    expect(repository.exists).not.toHaveBeenCalled();
    expect(repository.findLatestId).toHaveBeenCalledWith(userId);
  });

  it("answers null for a person who has no notifications yet", async () => {
    const { service, repository } = setup();
    repository.findLatestId.mockResolvedValue(undefined);

    await expect(service.streamStart(actor, undefined)).resolves.toBeNull();
  });
});

describe("notificationService.streamNext", () => {
  it("reads only the signed-in user's notifications after the cursor", async () => {
    const { service, repository } = setup();

    await service.streamNext(actor, OTHER_ID);

    expect(repository.findAfter).toHaveBeenCalledWith(userId, OTHER_ID, 50);
  });

  it("answers DTOs that match the schema, the unread count, and moves the cursor to the last one", async () => {
    const { service } = setup();

    const next = await service.streamNext(actor, OTHER_ID);

    expect(next.items).toHaveLength(1);
    expect(() => notificationSchema.parse(next.items[0])).not.toThrow();
    expect(next.unreadCount).toBe(3);
    expect(next.cursor).toBe(notificationId);
    expect(next.hasMore).toBe(false);
  });

  it("keeps the cursor and skips the count when nothing new arrived", async () => {
    const { service, repository } = setup();
    repository.findAfter.mockResolvedValue([]);

    const next = await service.streamNext(actor, OTHER_ID);

    expect(next).toEqual({
      items: [],
      unreadCount: 0,
      cursor: OTHER_ID,
      hasMore: false,
    });
    expect(repository.countUnread).not.toHaveBeenCalled();
  });

  it("says there is more when the batch was full, so the caller reads again at once", async () => {
    const { service, repository } = setup();
    repository.findAfter.mockResolvedValue(
      Array.from({ length: 50 }, () => row),
    );

    const next = await service.streamNext(actor, null);

    expect(next.hasMore).toBe(true);
  });

  it("starts from the beginning for a person who had no notifications when the stream began", async () => {
    const { service, repository } = setup();

    await service.streamNext(actor, null);

    expect(repository.findAfter).toHaveBeenCalledWith(userId, null, 50);
  });
});
