import { ConflictError, NotFoundError } from "../../../../core/http/errors";
import { NOTIFICATION_DEAD_LETTER_RETENTION_MS } from "../../constants";
import { toNotificationDeadLetterDto } from "../notification-dead-letter.dto";
import type { NotificationDeadLetterRecord } from "../notification-dead-letter.repository";
import { createNotificationDeadLetterService } from "../notification-dead-letter.service";

jest.mock("../notification-dead-letter.repository", () => ({
  notificationDeadLetterRepository: {},
}));
jest.mock("../notification.repository", () => ({
  notificationRepository: {},
}));

const ID = "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d01";
const OTHER = "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d02";
const FAILED_AT = 1_765_000_000_000;

function record(
  overrides: Partial<NotificationDeadLetterRecord> = {},
): NotificationDeadLetterRecord {
  return {
    notificationId: ID,
    channel: "push",
    errorCode: "PUSH_REJECTED",
    attempts: 1,
    originalJobId: `push-${ID}`,
    failedAt: FAILED_AT,
    ...overrides,
  };
}

function setup(
  options: {
    found?: NotificationDeadLetterRecord | undefined;
    types?: Map<string, string>;
  } = {},
) {
  // `found: undefined` must mean "not in the queue", so a default parameter cannot be used.
  const found = "found" in options ? options.found : record();
  const types = options.types ?? new Map([[ID, "registration_confirmed"]]);
  const calls: string[] = [];
  const deadLetters = {
    findPage: jest.fn().mockResolvedValue({ records: [record()], total: 1 }),
    findOne: jest.fn().mockResolvedValue(found),
    remove: jest.fn().mockImplementation(async () => void calls.push("remove")),
    enqueueRetry: jest
      .fn()
      .mockImplementation(async () => void calls.push("enqueue")),
  };
  const notifications = { findTypes: jest.fn().mockResolvedValue(types) };
  const service = createNotificationDeadLetterService(
    deadLetters as never,
    notifications as never,
  );
  return { service, deadLetters, notifications, calls };
}

describe("notificationDeadLetterService.list", () => {
  it("adds the TYPE of each notification (one lookup for the whole page) and the paging meta", async () => {
    const { service, deadLetters, notifications } = setup();

    const result = await service.list({ page: 2, pageSize: 10 });

    expect(deadLetters.findPage).toHaveBeenCalledWith(2, 10, undefined);
    expect(notifications.findTypes).toHaveBeenCalledTimes(1);
    expect(notifications.findTypes).toHaveBeenCalledWith([ID]);
    expect(result.items[0]).toMatchObject({
      notificationId: ID,
      type: "registration_confirmed",
    });
    expect(result.meta).toEqual({ page: 2, pageSize: 10, total: 1 });
  });

  it("passes the channel filter on", async () => {
    const { service, deadLetters } = setup();

    await service.list({ page: 1, pageSize: 10, channel: "in_app" });

    expect(deadLetters.findPage).toHaveBeenCalledWith(1, 10, "in_app");
  });

  it("shows a type of null for a notification that no longer exists", async () => {
    const { service } = setup({ types: new Map() });

    const { items } = await service.list({ page: 1, pageSize: 10 });

    expect(items[0].type).toBeNull();
  });
});

describe("toNotificationDeadLetterDto", () => {
  it("copies only the ids, the code and the numbers, with the time it will be cleaned up", () => {
    const dto = toNotificationDeadLetterDto(record(), "poll_opened");

    expect(dto).toEqual({
      channel: "push",
      notificationId: ID,
      type: "poll_opened",
      errorCode: "PUSH_REJECTED",
      attempts: 1,
      failedAt: new Date(FAILED_AT).toISOString(),
      expiresAt: new Date(
        FAILED_AT + NOTIFICATION_DEAD_LETTER_RETENTION_MS,
      ).toISOString(),
    });
  });

  it("never lets anything extra through, even if the stored entry grew a field", () => {
    const withExtras = {
      ...record(),
      title: "You're registered",
      endpoint: "https://push.example/abc",
    } as NotificationDeadLetterRecord;

    const json = JSON.stringify(
      toNotificationDeadLetterDto(withExtras, undefined),
    );

    expect(json).not.toContain("You're registered");
    expect(json).not.toContain("push.example");
    expect(Object.keys(JSON.parse(json))).toEqual([
      "channel",
      "notificationId",
      "type",
      "errorCode",
      "attempts",
      "failedAt",
      "expiresAt",
    ]);
  });
});

describe("notificationDeadLetterService.retry", () => {
  const target = { channel: "push", notificationId: ID } as const;

  it("queues the delivery again in the same channel and answers that it is retrying", async () => {
    const { service, deadLetters } = setup();

    const result = await service.retry(target);

    expect(deadLetters.enqueueRetry).toHaveBeenCalledWith("push", ID);
    expect(result).toEqual({
      channel: "push",
      notificationId: ID,
      status: "retrying",
    });
  });

  it("queues the retry BEFORE it removes the entry, so a failure in between loses nothing", async () => {
    const { service, calls } = setup();

    await service.retry(target);

    expect(calls).toEqual(["enqueue", "remove"]);
  });

  it("keeps the entry when the queue cannot take the retry", async () => {
    const { service, deadLetters } = setup();
    deadLetters.enqueueRetry.mockRejectedValue(
      new Error("Connection is closed."),
    );

    await expect(service.retry(target)).rejects.toThrow(
      "Connection is closed.",
    );

    expect(deadLetters.remove).not.toHaveBeenCalled();
  });

  it("answers 404 when it is not in that channel's dead letter queue", async () => {
    const { service, deadLetters } = setup({ found: undefined });

    await expect(service.retry(target)).rejects.toBeInstanceOf(NotFoundError);

    expect(deadLetters.enqueueRetry).not.toHaveBeenCalled();
  });

  it("answers 409 and queues nothing when the notification was deleted", async () => {
    const { service, deadLetters } = setup({ types: new Map() });

    await expect(service.retry(target)).rejects.toMatchObject({
      constructor: ConflictError,
      code: "NOTIFICATION_NOT_FOUND",
    });

    expect(deadLetters.enqueueRetry).not.toHaveBeenCalled();
    expect(deadLetters.remove).not.toHaveBeenCalled();
  });

  it("retries the notification asked for, not another one that is queued", async () => {
    const { service, deadLetters, notifications } = setup({
      types: new Map([[OTHER, "poll_opened"]]),
    });

    await expect(
      service.retry({ channel: "in_app", notificationId: OTHER }),
    ).resolves.toMatchObject({ notificationId: OTHER });

    expect(deadLetters.findOne).toHaveBeenCalledWith("in_app", OTHER);
    expect(notifications.findTypes).toHaveBeenCalledWith([OTHER]);
  });
});

describe("notificationDeadLetterService.discard", () => {
  const target = { channel: "in_app", notificationId: ID } as const;

  it("removes the entry from that channel's queue", async () => {
    const { service, deadLetters } = setup();

    await service.discard(target);

    expect(deadLetters.remove).toHaveBeenCalledWith("in_app", ID);
  });

  it("answers 404 when it is not in the queue, and removes nothing", async () => {
    const { service, deadLetters } = setup({ found: undefined });

    await expect(service.discard(target)).rejects.toBeInstanceOf(NotFoundError);

    expect(deadLetters.remove).not.toHaveBeenCalled();
  });
});
