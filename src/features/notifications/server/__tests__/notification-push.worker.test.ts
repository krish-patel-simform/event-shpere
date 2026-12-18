import { UnrecoverableError, type Job } from "bullmq";
import { reportFailure } from "../../../../core/http/report-failure";
import { PUSH_QUEUE_NAME } from "../../constants";
import { errorCodeOf } from "../../utils/notification-error-code";
import {
  startChannelDeadLetterCleanup,
  startChannelWorker,
} from "../notification-channel-worker";
import {
  PushFatalError,
  PushRetryableError,
} from "../notification-push.errors";
import {
  createPushProcessor,
  processPushJob,
  startPushDeadLetterCleanup,
  startPushWorker,
} from "../notification-push.worker";
import type { NotificationRow } from "../notification.repository";
import type { PushDeliveryTarget } from "../push-subscription.repository";
import type { PushResult } from "../web-push.gateway";

// No database, no Redis, no push library: the processor's own rules are what is under test.
jest.mock("../notification.repository", () => ({ notificationRepository: {} }));
jest.mock("../push-subscription.repository", () => ({
  pushSubscriptionRepository: {},
}));
jest.mock("../web-push.gateway", () => ({ webPushGateway: {} }));
jest.mock("../notification-channel-worker", () => ({
  startChannelWorker: jest.fn(),
  startChannelDeadLetterCleanup: jest.fn(),
}));
jest.mock("../../../../core/http/report-failure", () => ({
  reportFailure: jest.fn(),
}));

const ID = "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d01";
const USER = "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e";
const NOW = new Date("2026-12-18T10:00:00.000Z");

const row: NotificationRow = {
  id: ID,
  userId: USER,
  type: "registration_confirmed",
  title: "You're registered for Cloud Native Day.",
  body: "Your ticket is ready.",
  eventId: "8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10",
  sessionId: null,
  registrationId: "3c4d5e6f-7a8b-4c9d-8e0f-2a3b4c5d6e7f",
  paymentId: null,
  refundId: null,
  pollId: null,
  isUrgent: false,
  readAt: null,
  pushSentAt: null,
  emailSentAt: null,
  createdAt: new Date("2026-12-18T09:00:00.000Z"),
  updatedAt: new Date("2026-12-18T09:00:00.000Z"),
  eventSlug: "cloud-native-day",
};

const laptop: PushDeliveryTarget = {
  id: "d1",
  endpoint: "https://fcm.googleapis.com/fcm/send/laptop-secret",
  p256dh: "laptop-p256dh",
  auth: "laptop-auth",
};
const phone: PushDeliveryTarget = {
  id: "d2",
  endpoint: "https://updates.push.services.mozilla.com/wpush/phone-secret",
  p256dh: "phone-p256dh",
  auth: "phone-auth",
};

const SENT: PushResult = { status: "sent" };
const GONE: PushResult = { status: "gone" };
const FATAL: PushResult = { status: "fatal" };
const RATE_LIMITED: PushResult = { status: "retry", reason: "rate_limited" };
const UNAVAILABLE: PushResult = { status: "retry", reason: "unavailable" };
const NOT_CONFIGURED: PushResult = { status: "not_configured" };

const job = (data: unknown = { notificationId: ID }) => ({ data }) as Job;

function setup(
  options: {
    /** Pass `undefined` explicitly for "the notification no longer exists". */
    notification?: NotificationRow | undefined;
    targets?: PushDeliveryTarget[];
    results?: Record<string, PushResult>;
  } = {},
) {
  const notification = "notification" in options ? options.notification : row;
  const targets = options.targets ?? [laptop];
  const results = options.results ?? {};
  const notifications = {
    findForPush: jest.fn().mockResolvedValue(notification),
    markPushSent: jest.fn().mockResolvedValue(true),
  };
  const devices = {
    findActiveTargets: jest.fn().mockResolvedValue(targets),
    markUsed: jest.fn().mockResolvedValue(undefined),
    disable: jest.fn().mockResolvedValue(undefined),
  };
  const gateway = {
    // Each device answers with its own result; a device not listed is accepted.
    sendPushNotification: jest.fn(
      async (
        ...[target]: [{ endpoint: string }, string]
      ): Promise<PushResult> => results[target.endpoint] ?? SENT,
    ),
  };
  const processor = createPushProcessor({
    notifications,
    devices,
    gateway,
    now: () => NOW,
  });
  return { processor, notifications, devices, gateway };
}

beforeEach(() => jest.clearAllMocks());

describe("processPushJob: delivering", () => {
  it("sends the notification's own message to the device, read from the database", async () => {
    const { processor, gateway, notifications } = setup();

    await processor(job());

    expect(notifications.findForPush).toHaveBeenCalledWith(ID);
    expect(gateway.sendPushNotification).toHaveBeenCalledTimes(1);
    const [target, payload] = gateway.sendPushNotification.mock.calls[0];
    expect(target).toBe(laptop);
    expect(JSON.parse(payload)).toEqual({
      notificationId: ID,
      title: "You're registered for Cloud Native Day.",
      body: "Your ticket is ready.",
      url: expect.stringMatching(/^\/my-tickets/),
    });
  });

  it("looks up the devices of the notification's OWNER, never anyone else's", async () => {
    const { processor, devices } = setup();

    await processor(job());

    expect(devices.findActiveTargets).toHaveBeenCalledWith(USER);
  });

  it("sends the same message to EVERY active device", async () => {
    const { processor, gateway } = setup({ targets: [laptop, phone] });

    await processor(job());

    expect(gateway.sendPushNotification).toHaveBeenCalledTimes(2);
    const payloads = gateway.sendPushNotification.mock.calls.map(
      ([, payload]) => payload,
    );
    expect(payloads[0]).toBe(payloads[1]);
  });

  it("stamps last_used_at on the devices that accepted it, and push_sent_at once", async () => {
    const { processor, devices, notifications } = setup({
      targets: [laptop, phone],
    });

    await processor(job());

    expect(devices.markUsed).toHaveBeenCalledWith(["d1", "d2"], NOW);
    expect(notifications.markPushSent).toHaveBeenCalledTimes(1);
    expect(notifications.markPushSent).toHaveBeenCalledWith(ID, NOW);
    expect(devices.disable).not.toHaveBeenCalled();
  });

  it("does not hold the message back for a person with several devices that all work", async () => {
    const { processor } = setup({ targets: [laptop, phone] });

    await expect(processor(job())).resolves.toBeUndefined();
  });
});

describe("processPushJob: nothing to do", () => {
  it("stops quietly when the notification no longer exists", async () => {
    const { processor, gateway, devices } = setup({ notification: undefined });

    await expect(processor(job())).resolves.toBeUndefined();
    expect(devices.findActiveTargets).not.toHaveBeenCalled();
    expect(gateway.sendPushNotification).not.toHaveBeenCalled();
  });

  it("sends nothing when the push was already sent (a repeated or retried job)", async () => {
    const { processor, gateway, notifications } = setup({
      notification: { ...row, pushSentAt: NOW },
    });

    await expect(processor(job())).resolves.toBeUndefined();
    expect(gateway.sendPushNotification).not.toHaveBeenCalled();
    expect(notifications.markPushSent).not.toHaveBeenCalled();
  });

  it.each(["password_changed", "refund_processed"] as const)(
    "sends nothing for %s: the matrix says it never uses push",
    async (type) => {
      const { processor, gateway, devices } = setup({
        notification: { ...row, type },
      });

      await expect(processor(job())).resolves.toBeUndefined();
      expect(devices.findActiveTargets).not.toHaveBeenCalled();
      expect(gateway.sendPushNotification).not.toHaveBeenCalled();
    },
  );

  it("finishes without error, and without stamping, when the person has no device", async () => {
    const { processor, gateway, notifications } = setup({ targets: [] });

    await expect(processor(job())).resolves.toBeUndefined();
    expect(gateway.sendPushNotification).not.toHaveBeenCalled();
    expect(notifications.markPushSent).not.toHaveBeenCalled();
  });
});

describe("processPushJob: a device that is gone", () => {
  it("switches off a device the push service says is gone (404 / 410)", async () => {
    const { processor, devices } = setup({
      targets: [laptop, phone],
      results: { [phone.endpoint]: GONE },
    });

    await processor(job());

    expect(devices.disable).toHaveBeenCalledTimes(1);
    expect(devices.disable).toHaveBeenCalledWith("d2", NOW);
  });

  it("still finishes, and stamps push_sent_at, when another device accepted it", async () => {
    const { processor, devices, notifications } = setup({
      targets: [laptop, phone],
      results: { [phone.endpoint]: GONE },
    });

    await expect(processor(job())).resolves.toBeUndefined();
    expect(devices.markUsed).toHaveBeenCalledWith(["d1"], NOW);
    expect(notifications.markPushSent).toHaveBeenCalledWith(ID, NOW);
  });

  it("finishes without retrying, and without stamping, when EVERY device is gone", async () => {
    const { processor, devices, notifications } = setup({
      targets: [laptop, phone],
      results: { [laptop.endpoint]: GONE, [phone.endpoint]: GONE },
    });

    await expect(processor(job())).resolves.toBeUndefined();
    expect(devices.disable).toHaveBeenCalledTimes(2);
    expect(notifications.markPushSent).not.toHaveBeenCalled();
  });
});

describe("processPushJob: some devices fail, one accepts", () => {
  it("does NOT throw when a device must be retried: a retry would send it twice to the one that worked", async () => {
    const { processor, notifications } = setup({
      targets: [laptop, phone],
      results: { [phone.endpoint]: UNAVAILABLE },
    });

    await expect(processor(job())).resolves.toBeUndefined();
    expect(notifications.markPushSent).toHaveBeenCalledWith(ID, NOW);
  });

  it("reports, with ids only, that a device refused the message", async () => {
    const { processor } = setup({
      targets: [laptop, phone],
      results: { [phone.endpoint]: FATAL },
    });

    await processor(job());

    expect(reportFailure).toHaveBeenCalledTimes(1);
    const [where, error] = jest.mocked(reportFailure).mock.calls[0];
    expect(where).toContain(ID);
    expect(where).toContain("1 device(s)");
    expect(errorCodeOf(error)).toBe("PUSH_REJECTED");
    expect(JSON.stringify(jest.mocked(reportFailure).mock.calls)).not.toContain(
      "secret",
    );
  });
});

describe("processPushJob: no device accepted it", () => {
  async function failure(result: PushResult | PushResult[]) {
    const results = Array.isArray(result) ? result : [result];
    const targets = [laptop, phone].slice(0, results.length);
    const { processor, notifications } = setup({
      targets,
      results: Object.fromEntries(
        targets.map((target, index) => [target.endpoint, results[index]]),
      ),
    });
    const error = await processor(job()).then(
      () => undefined,
      (thrown: unknown) => thrown,
    );
    return { error, notifications };
  }

  it("throws a retryable PUSH_RATE_LIMITED when the push service says slow down", async () => {
    const { error, notifications } = await failure(RATE_LIMITED);

    expect(error).toBeInstanceOf(PushRetryableError);
    expect(errorCodeOf(error)).toBe("PUSH_RATE_LIMITED");
    expect(error).toMatchObject({ retryable: true });
    expect(error).not.toBeInstanceOf(UnrecoverableError);
    expect(notifications.markPushSent).not.toHaveBeenCalled();
  });

  it("throws a retryable PUSH_PROVIDER_UNAVAILABLE when the push service is down", async () => {
    const { error } = await failure(UNAVAILABLE);

    expect(error).toBeInstanceOf(PushRetryableError);
    expect(errorCodeOf(error)).toBe("PUSH_PROVIDER_UNAVAILABLE");
  });

  it("throws an unrecoverable PUSH_REJECTED when the push service refuses the message", async () => {
    const { error } = await failure(FATAL);

    expect(error).toBeInstanceOf(PushFatalError);
    expect(error).toBeInstanceOf(UnrecoverableError); // BullMQ ends the job at once
    expect(error).toMatchObject({ retryable: false });
    expect(errorCodeOf(error)).toBe("PUSH_REJECTED");
  });

  it("throws an unrecoverable PUSH_NOT_CONFIGURED when this server has no VAPID settings", async () => {
    const { error } = await failure(NOT_CONFIGURED);

    expect(error).toBeInstanceOf(UnrecoverableError);
    expect(errorCodeOf(error)).toBe("PUSH_NOT_CONFIGURED");
  });

  it("prefers a retry over a refusal: the retry may still work for that device", async () => {
    const { error } = await failure([FATAL, UNAVAILABLE]);

    expect(error).toBeInstanceOf(PushRetryableError);
  });

  it("puts a message that names only the code in the error: no address, no key, no reply", async () => {
    const { error } = await failure(UNAVAILABLE);

    expect((error as Error).message).toBe("PUSH_PROVIDER_UNAVAILABLE");
    expect(JSON.stringify(error)).not.toContain("secret");
    expect(String((error as Error).stack)).not.toContain("secret");
  });
});

describe("processPushJob: the job and the infrastructure", () => {
  it("re-validates the job data: a bad job reads nothing", async () => {
    const { processor, notifications } = setup();

    await expect(processor(job({ notificationId: "nope" }))).rejects.toThrow();
    expect(notifications.findForPush).not.toHaveBeenCalled();
  });

  it("refuses a job that carries content", async () => {
    const { processor, gateway } = setup();

    await expect(
      processor(job({ notificationId: ID, title: "Secret" })),
    ).rejects.toThrow();
    expect(gateway.sendPushNotification).not.toHaveBeenCalled();
  });

  it("lets a database failure through, so BullMQ retries the job", async () => {
    const { processor, notifications } = setup();
    notifications.findForPush.mockRejectedValue(new Error("database down"));

    await expect(processor(job())).rejects.toThrow("database down");
  });

  it("lets a failure to stamp push_sent_at through: the retry skips nothing and the tag stops a double alert", async () => {
    const { processor, notifications } = setup();
    notifications.markPushSent.mockRejectedValue(new Error("database down"));

    await expect(processor(job())).rejects.toThrow("database down");
  });
});

describe("the real processor and worker", () => {
  it("exports a processor built on the real repositories and gateway", () => {
    expect(processPushJob).toEqual(expect.any(Function));
  });

  it("starts a worker on the push queue that parks failures in the push dead letter queue", () => {
    startPushWorker();

    expect(startChannelWorker).toHaveBeenCalledWith({
      channel: "push",
      label: "push",
      queueName: PUSH_QUEUE_NAME,
      processor: processPushJob,
      concurrency: 10,
    });
  });

  it("starts the hourly cleanup of the push dead letters", () => {
    const stop = jest.fn();
    jest.mocked(startChannelDeadLetterCleanup).mockReturnValue(stop);

    expect(startPushDeadLetterCleanup()).toBe(stop);
    expect(startChannelDeadLetterCleanup).toHaveBeenCalledWith("push", "push");
  });
});
