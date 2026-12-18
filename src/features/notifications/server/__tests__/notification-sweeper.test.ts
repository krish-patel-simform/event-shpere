import {
  NOTIFICATION_SWEEP_BATCH_SIZE,
  NOTIFICATION_SWEEP_MAX_AGE_MS,
  NOTIFICATION_SWEEP_MIN_AGE_MS,
} from "../../constants";
import { createNotificationSweeper } from "../notification-sweeper";

// Empty factories: the DB client, Redis and the queues are never loaded.
jest.mock("../notification.repository", () => ({ notificationRepository: {} }));
jest.mock("../notification-sweep.store", () => ({
  notificationSweepStore: {},
}));
jest.mock("../notification-push.queue", () => ({ enqueuePushMany: jest.fn() }));
jest.mock("../../../email/server", () => ({
  enqueueNotificationEmails: jest.fn(),
}));
jest.mock("../../../../core/http/report-failure", () => ({
  reportFailure: jest.fn(),
}));

const { reportFailure } = jest.requireMock(
  "../../../../core/http/report-failure",
) as { reportFailure: jest.Mock };

const NOW = new Date("2026-12-18T12:00:00Z");
const A = "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d01";
const B = "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d02";

function setup(options: { push?: string[]; email?: string[] } = {}) {
  const repository = {
    findUnsentPushIds: jest.fn().mockResolvedValue(options.push ?? []),
    findUnsentEmailIds: jest.fn().mockResolvedValue(options.email ?? []),
  };
  // By default every id is new (not swept before).
  const store = {
    claim: jest.fn(async (_channel: string, ids: readonly string[]) => [
      ...ids,
    ]),
    release: jest.fn().mockResolvedValue(undefined),
  };
  const enqueuePush = jest.fn().mockResolvedValue(undefined);
  const enqueueEmail = jest.fn().mockResolvedValue(undefined);
  const sweeper = createNotificationSweeper({
    repository,
    store,
    enqueuePush,
    enqueueEmail,
    now: () => NOW,
  });
  return { sweeper, repository, store, enqueuePush, enqueueEmail };
}

beforeEach(() => jest.clearAllMocks());

describe("notificationSweeper.sweep: what it looks for", () => {
  it("looks at notifications between 5 minutes and 2 hours old, oldest first, in a bounded batch", async () => {
    const { sweeper, repository } = setup();

    await sweeper.sweep();

    const expected = {
      olderThan: new Date(NOW.getTime() - NOTIFICATION_SWEEP_MIN_AGE_MS),
      newerThan: new Date(NOW.getTime() - NOTIFICATION_SWEEP_MAX_AGE_MS),
      limit: NOTIFICATION_SWEEP_BATCH_SIZE,
    };
    expect(repository.findUnsentPushIds).toHaveBeenCalledWith(
      expect.objectContaining(expected),
    );
    expect(repository.findUnsentEmailIds).toHaveBeenCalledWith(
      expect.objectContaining(expected),
    );
    expect(NOTIFICATION_SWEEP_MIN_AGE_MS).toBe(5 * 60 * 1000);
    expect(NOTIFICATION_SWEEP_MAX_AGE_MS).toBe(2 * 60 * 60 * 1000);
  });

  it("asks for push only for the types the matrix pushes", async () => {
    const { sweeper, repository } = setup();

    await sweeper.sweep();

    const { types } = repository.findUnsentPushIds.mock.calls[0][0];
    expect(types).toEqual(
      expect.arrayContaining([
        "registration_confirmed",
        "payment_failed",
        "event_cancelled",
        "announcement",
        "poll_opened",
      ]),
    );
    // Never pushed: the matrix gives these in-app only.
    expect(types).not.toContain("password_changed");
    expect(types).not.toContain("refund_processed");
  });

  it("asks for email only for an URGENT announcement (the only email built so far)", async () => {
    const { sweeper, repository } = setup();

    await sweeper.sweep();

    const params = repository.findUnsentEmailIds.mock.calls[0][0];
    expect(params.always).toEqual([]);
    expect(params.ifUrgent).toEqual(["announcement"]);
  });
});

describe("notificationSweeper.sweep: what it queues", () => {
  it("queues the push and the email of what it found, each on its own channel", async () => {
    const { sweeper, enqueuePush, enqueueEmail } = setup({
      push: [A, B],
      email: [B],
    });

    await expect(sweeper.sweep()).resolves.toEqual({ push: 2, email: 1 });

    expect(enqueuePush).toHaveBeenCalledWith([A, B]);
    expect(enqueueEmail).toHaveBeenCalledWith([B]);
  });

  it("queues nothing, and claims nothing, when nothing is lost", async () => {
    const { sweeper, store, enqueuePush, enqueueEmail } = setup();

    await expect(sweeper.sweep()).resolves.toEqual({ push: 0, email: 0 });

    expect(store.claim).not.toHaveBeenCalled();
    expect(enqueuePush).not.toHaveBeenCalled();
    expect(enqueueEmail).not.toHaveBeenCalled();
  });

  it("claims per channel: a notification is swept once for push and once for email", async () => {
    const { sweeper, store } = setup({ push: [A], email: [A] });

    await sweeper.sweep();

    expect(store.claim).toHaveBeenCalledWith("push", [A]);
    expect(store.claim).toHaveBeenCalledWith("email", [A]);
  });

  it("queues only what it had not swept before, so a person with no device is not re-queued every run", async () => {
    const { sweeper, store, enqueuePush } = setup({ push: [A, B] });
    store.claim.mockResolvedValue([B]); // A was swept on an earlier run

    await expect(sweeper.sweep()).resolves.toEqual({ push: 1, email: 0 });

    expect(enqueuePush).toHaveBeenCalledWith([B]);
  });

  it("queues nothing when every id was already swept", async () => {
    const { sweeper, store, enqueuePush } = setup({ push: [A] });
    store.claim.mockResolvedValue([]);

    await expect(sweeper.sweep()).resolves.toEqual({ push: 0, email: 0 });

    expect(enqueuePush).not.toHaveBeenCalled();
  });
});

describe("notificationSweeper.sweep: when something fails", () => {
  it("gives the claims back when the queue fails, so the next run tries again, and reports ids only", async () => {
    const { sweeper, store, enqueuePush } = setup({ push: [A, B] });
    enqueuePush.mockRejectedValue(new Error("Connection is closed."));

    await expect(sweeper.sweep()).resolves.toEqual({ push: 0, email: 0 });

    expect(store.release).toHaveBeenCalledWith("push", [A, B]);
    expect(reportFailure).toHaveBeenCalledTimes(1);
    const [message] = reportFailure.mock.calls[0] as [string];
    expect(message).toContain("2 push job(s)");
    expect(message).toContain(A);
  });

  it("a push that fails never stops the email sweep", async () => {
    const { sweeper, enqueuePush, enqueueEmail } = setup({
      push: [A],
      email: [B],
    });
    enqueuePush.mockRejectedValue(new Error("Connection is closed."));

    await expect(sweeper.sweep()).resolves.toEqual({ push: 0, email: 1 });

    expect(enqueueEmail).toHaveBeenCalledWith([B]);
  });

  it("queues nothing and reports when Redis cannot take the claims", async () => {
    const { sweeper, store, enqueuePush } = setup({ push: [A] });
    store.claim.mockRejectedValue(new Error("Connection is closed."));

    await expect(sweeper.sweep()).resolves.toEqual({ push: 0, email: 0 });

    expect(enqueuePush).not.toHaveBeenCalled();
    expect(reportFailure).toHaveBeenCalledTimes(1);
  });

  it("lets a database failure through, so the worker reports the sweep as failed", async () => {
    const { sweeper, repository } = setup();
    repository.findUnsentPushIds.mockRejectedValue(new Error("db down"));

    await expect(sweeper.sweep()).rejects.toThrow("db down");
  });
});
