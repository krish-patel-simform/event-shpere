import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  RateLimitError,
} from "../../../../core/http/errors";
import {
  ANNOUNCEMENT_COOLDOWN_SECONDS,
  ANNOUNCEMENT_MAX_PER_EVENT_PER_DAY,
} from "../../constants";
import { createAnnouncementService } from "../announcement.service";

// The real modules need a database, Redis and the events service: the service only uses what it is
// given, so they are replaced.
jest.mock("../announcement.repository", () => ({ announcementRepository: {} }));
jest.mock("../announcement-cooldown.store", () => ({
  announcementCooldownStore: {},
}));
jest.mock("../../../events/server", () => ({ eventAccess: {} }));
jest.mock("../../../notifications/server", () => ({ notificationService: {} }));
jest.mock("../../../../core/http/daily-limit", () => ({
  assertUnderDailyLimit: jest.fn(),
}));

const EVENT_ID = "8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10";
const NOW = new Date("2026-12-18T12:00:00Z");
const actor = {
  id: "9d2e5a7f-3a5c-4d54-8b6a-1e7a3b2c8f21",
  role: "organizer",
  permissions: new Set(["NOTIFICATION_SEND_EVENT", "EVENT_MANAGE_OWN"]),
} as never;

const input = {
  title: "Doors open early",
  message: "At 8:00.",
  isUrgent: false,
};

function publishedEvent(overrides: Record<string, unknown> = {}) {
  return {
    id: EVENT_ID,
    status: "published",
    endAt: new Date("2026-12-20T18:00:00Z"),
    ...overrides,
  };
}

function setup(
  options: {
    event?: Record<string, unknown>;
    userIds?: string[];
    claim?: boolean;
  } = {},
) {
  const tx = { tx: true };
  const order: string[] = [];
  const userIds = options.userIds ?? ["u1", "u2", "u3"];

  const repository = {
    transaction: jest.fn(async (work: (tx: unknown) => Promise<unknown>) => {
      order.push("transaction:start");
      const result = await work(tx);
      order.push("transaction:commit");
      return result;
    }),
    findRegisteredUserIds: jest.fn().mockResolvedValue(userIds),
  };
  const eventAccess = {
    getEventIfOrgOwns: jest
      .fn()
      .mockResolvedValue(publishedEvent(options.event)),
  };
  const notifications = {
    notifyMany: jest.fn(async ({ userIds: ids }: { userIds: string[] }) =>
      ids.map((id) => ({ id: `n-${id}`, channels: ["in_app", "push"] })),
    ),
    dispatch: jest.fn(async () => void order.push("dispatch")),
  };
  const cooldown = {
    claim: jest.fn().mockResolvedValue(options.claim ?? true),
  };
  const assertUnderDailyLimit = jest.fn().mockResolvedValue(undefined);

  const service = createAnnouncementService({
    repository: repository as never,
    eventAccess: eventAccess as never,
    notifications: notifications as never,
    cooldown,
    assertUnderDailyLimit,
    now: () => NOW,
  });
  return {
    service,
    repository,
    eventAccess,
    notifications,
    cooldown,
    assertUnderDailyLimit,
    order,
    tx,
  };
}

describe("announcementService.send", () => {
  it("tells everyone who holds a ticket, with the event, the text and the urgent flag", async () => {
    const { service, notifications, tx } = setup();

    const result = await service.send(
      EVENT_ID,
      { ...input, isUrgent: true },
      actor,
    );

    expect(result).toEqual({ recipients: 3 });
    expect(notifications.notifyMany).toHaveBeenCalledWith(
      {
        userIds: ["u1", "u2", "u3"],
        type: "announcement",
        title: "Doors open early",
        body: "At 8:00.",
        eventId: EVENT_ID,
        isUrgent: true,
      },
      // Written inside the transaction, so it is all attendees or nobody.
      tx,
    );
  });

  it("sends a title with no message as a notification without a body", async () => {
    const { service, notifications } = setup();

    await service.send(EVENT_ID, { ...input, message: "" }, actor);

    expect(notifications.notifyMany).toHaveBeenCalledWith(
      expect.objectContaining({ body: undefined }),
      expect.anything(),
    );
  });

  it("asks for the attendees inside the transaction, and queues the delivery only AFTER the commit", async () => {
    const { service, repository, order, tx } = setup();

    await service.send(EVENT_ID, input, actor);

    expect(repository.findRegisteredUserIds).toHaveBeenCalledWith(EVENT_ID, tx);
    expect(order).toEqual([
      "transaction:start",
      "transaction:commit",
      "dispatch",
    ]);
  });

  it("hands the notifications it wrote to dispatch", async () => {
    const { service, notifications } = setup({ userIds: ["u1"] });

    await service.send(EVENT_ID, input, actor);

    expect(notifications.dispatch).toHaveBeenCalledWith([
      { id: "n-u1", channels: ["in_app", "push"] },
    ]);
  });

  it("writes nothing and answers 0 when nobody holds a ticket yet", async () => {
    const { service, notifications } = setup({ userIds: [] });

    const result = await service.send(EVENT_ID, input, actor);

    expect(result).toEqual({ recipients: 0 });
    expect(notifications.notifyMany).not.toHaveBeenCalled();
  });

  it("checks the organizer owns the event, as a WRITE (an admin may only look)", async () => {
    const { service, eventAccess } = setup();

    await service.send(EVENT_ID, input, actor);

    expect(eventAccess.getEventIfOrgOwns).toHaveBeenCalledWith(
      EVENT_ID,
      actor,
      {
        write: true,
      },
    );
  });

  it.each([
    ["someone else's event (404)", new NotFoundError("Event not found")],
    ["an admin (403)", new ForbiddenError()],
    [
      "a cancelled event (409)",
      new ConflictError(
        "EVENT_CANCELLED",
        "A cancelled event can no longer be edited",
      ),
    ],
  ])("refuses %s and does nothing else", async (_, error) => {
    const { service, eventAccess, cooldown, repository, notifications } =
      setup();
    eventAccess.getEventIfOrgOwns.mockRejectedValue(error);

    await expect(service.send(EVENT_ID, input, actor)).rejects.toBe(error);

    expect(cooldown.claim).not.toHaveBeenCalled();
    expect(repository.transaction).not.toHaveBeenCalled();
    expect(notifications.dispatch).not.toHaveBeenCalled();
  });

  it("answers 409 EVENT_NOT_PUBLISHED for a draft", async () => {
    const { service, repository } = setup({ event: { status: "draft" } });

    await expect(service.send(EVENT_ID, input, actor)).rejects.toMatchObject({
      constructor: ConflictError,
      code: "EVENT_NOT_PUBLISHED",
    });

    expect(repository.transaction).not.toHaveBeenCalled();
  });

  it("answers 409 EVENT_ENDED once the event is over", async () => {
    const { service, repository } = setup({
      event: { endAt: new Date("2026-12-18T11:59:59Z") },
    });

    await expect(service.send(EVENT_ID, input, actor)).rejects.toMatchObject({
      constructor: ConflictError,
      code: "EVENT_ENDED",
    });

    expect(repository.transaction).not.toHaveBeenCalled();
  });

  describe("the guards", () => {
    it("answers 429 with the wait when one was just sent for this event, and sends nothing", async () => {
      const { service, repository, notifications } = setup({ claim: false });

      await expect(service.send(EVENT_ID, input, actor)).rejects.toMatchObject({
        constructor: RateLimitError,
        retryAfterSeconds: ANNOUNCEMENT_COOLDOWN_SECONDS,
      });

      expect(repository.transaction).not.toHaveBeenCalled();
      expect(notifications.dispatch).not.toHaveBeenCalled();
    });

    it("keeps a cooldown per event", async () => {
      const { service, cooldown } = setup();

      await service.send(EVENT_ID, input, actor);

      expect(cooldown.claim).toHaveBeenCalledWith(EVENT_ID);
    });

    it("counts the daily pace per event and organizer", async () => {
      const { service, assertUnderDailyLimit } = setup();

      await service.send(EVENT_ID, input, actor);

      expect(assertUnderDailyLimit).toHaveBeenCalledWith(
        `announcement:${EVENT_ID}`,
        (actor as { id: string }).id,
        ANNOUNCEMENT_MAX_PER_EVENT_PER_DAY,
      );
    });

    it("lets the daily limit's 429 through and sends nothing", async () => {
      const { service, assertUnderDailyLimit, repository } = setup();
      const limit = new RateLimitError("You reached today's limit of 20.");
      assertUnderDailyLimit.mockRejectedValue(limit);

      await expect(service.send(EVENT_ID, input, actor)).rejects.toBe(limit);

      expect(repository.transaction).not.toHaveBeenCalled();
    });

    it("fails (never sends unchecked) when Redis cannot answer", async () => {
      const { service, cooldown, repository } = setup();
      cooldown.claim.mockRejectedValue(new Error("Connection is closed."));

      await expect(service.send(EVENT_ID, input, actor)).rejects.toThrow(
        "Connection is closed.",
      );

      expect(repository.transaction).not.toHaveBeenCalled();
    });
  });

  it("does not queue anything when the transaction fails (no notification was saved)", async () => {
    const { service, notifications } = setup();
    notifications.notifyMany.mockRejectedValue(new Error("insert failed"));

    await expect(service.send(EVENT_ID, input, actor)).rejects.toThrow(
      "insert failed",
    );

    expect(notifications.dispatch).not.toHaveBeenCalled();
  });
});
