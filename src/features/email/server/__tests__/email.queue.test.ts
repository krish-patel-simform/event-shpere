import { Queue } from "bullmq";
import {
  EMAIL_QUEUE_NAME,
  enqueueAccountSetupEmail,
  enqueueCmsAccessEmail,
  enqueueEmailRetry,
  enqueueNotificationEmails,
  enqueueOrganizerRejectedEmail,
} from "../email.queue";

// No Redis: Queue is replaced, so these tests only check how the queue is set up and used.
const mockAdd = jest.fn().mockResolvedValue(undefined);
const mockAddBulk = jest.fn().mockResolvedValue(undefined);
const mockGetJob = jest.fn();
jest.mock("bullmq", () => ({
  Queue: jest.fn().mockImplementation(() => ({
    add: mockAdd,
    addBulk: mockAddBulk,
    getJob: mockGetJob,
  })),
}));
jest.mock("../../../../core/redis/redis", () => ({
  queueConnection: { url: "redis://test" },
}));

const data = {
  to: "olga@acme.test",
  firstName: "Olga",
  passwordSetupUrl: "https://app.test/set-password?token=abc",
  loginUrl: "https://app.test/login",
  expiresInHours: 24,
};

beforeEach(() => {
  jest.clearAllMocks();
  mockGetJob.mockResolvedValue(undefined); // no earlier retry job unless a test says so
  // The queue is cached on globalThis between calls; start each test without one.
  delete (globalThis as { emailQueue?: unknown }).emailQueue;
});

describe("enqueueNotificationEmails", () => {
  const A = "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d01";
  const B = "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d02";

  it("adds one job per notification, holding ONLY the notification id, with a fixed id", async () => {
    await enqueueNotificationEmails([A, B]);

    expect(mockAddBulk).toHaveBeenCalledTimes(1);
    expect(mockAddBulk).toHaveBeenCalledWith([
      {
        name: "notification-email",
        data: { notificationId: A },
        opts: { jobId: `notification-email-${A}` },
      },
      {
        name: "notification-email",
        data: { notificationId: B },
        opts: { jobId: `notification-email-${B}` },
      },
    ]);
  });

  it("uses a job id with no ':' (BullMQ refuses one)", async () => {
    await enqueueNotificationEmails([A]);

    const [[jobs]] = mockAddBulk.mock.calls;
    expect(jobs[0].opts.jobId).not.toContain(":");
  });

  it("adds nothing for an empty list", async () => {
    await enqueueNotificationEmails([]);

    expect(mockAddBulk).not.toHaveBeenCalled();
  });

  it("sends a big audience in pieces of 500, in order", async () => {
    const ids = Array.from(
      { length: 1_201 },
      (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
    );

    await enqueueNotificationEmails(ids);

    expect(mockAddBulk.mock.calls.map(([jobs]) => jobs.length)).toEqual([
      500, 500, 201,
    ]);
  });

  it("lets a Redis failure through, so the caller (dispatch) can report it", async () => {
    mockAddBulk.mockRejectedValueOnce(new Error("Connection is closed."));

    await expect(enqueueNotificationEmails([A])).rejects.toThrow(
      "Connection is closed.",
    );
  });
});

describe("enqueueAccountSetupEmail", () => {
  it("adds an 'account-setup' job with the given data", async () => {
    await enqueueAccountSetupEmail(data);

    expect(mockAdd).toHaveBeenCalledWith("account-setup", data, {});
  });

  it("does not create the queue (no Redis connection) until the first email is queued", () => {
    expect(Queue).not.toHaveBeenCalled();
  });

  it("creates the queue once and reuses it for later emails", async () => {
    await enqueueAccountSetupEmail(data);
    await enqueueAccountSetupEmail(data);

    expect(Queue).toHaveBeenCalledTimes(1);
    expect(mockAdd).toHaveBeenCalledTimes(2);
  });

  it("retries a failed send 3 times with exponential backoff", async () => {
    await enqueueAccountSetupEmail(data);

    expect(Queue).toHaveBeenCalledWith(
      EMAIL_QUEUE_NAME,
      expect.objectContaining({
        connection: { url: "redis://test" },
        defaultJobOptions: expect.objectContaining({
          attempts: 3,
          backoff: { type: "exponential", delay: 5_000 },
        }),
      }),
    );
  });

  it("does not keep finished jobs in Redis: their data holds a one-time setup link", async () => {
    await enqueueAccountSetupEmail(data);

    expect(Queue).toHaveBeenCalledWith(
      EMAIL_QUEUE_NAME,
      expect.objectContaining({
        defaultJobOptions: expect.objectContaining({ removeOnComplete: true }),
      }),
    );
  });
});

describe("enqueueEmailRetry", () => {
  it("adds the email again with ONE attempt and the id 'retry-<original id>'", async () => {
    await enqueueEmailRetry("account-setup", data, "42");

    expect(mockAdd).toHaveBeenCalledWith("account-setup", data, {
      jobId: "retry-42",
      attempts: 1,
    });
  });

  it("uses a job id without ':' (BullMQ rejects it in custom ids)", async () => {
    await enqueueEmailRetry("account-setup", data, "42");

    const [, , options] = mockAdd.mock.calls[0] as [
      string,
      unknown,
      { jobId: string },
    ];
    expect(options.jobId).not.toContain(":");
  });

  it("removes an earlier retry job that FAILED, so BullMQ does not ignore the new add", async () => {
    const remove = jest.fn().mockResolvedValue(undefined);
    mockGetJob.mockResolvedValue({
      isFailed: jest.fn().mockResolvedValue(true),
      remove,
    });

    await enqueueEmailRetry("account-setup", data, "42");

    expect(mockGetJob).toHaveBeenCalledWith("retry-42");
    expect(remove).toHaveBeenCalledTimes(1);
    expect(remove.mock.invocationCallOrder[0]).toBeLessThan(
      mockAdd.mock.invocationCallOrder[0],
    );
    expect(mockAdd).toHaveBeenCalledWith("account-setup", data, {
      jobId: "retry-42",
      attempts: 1,
    });
  });

  it("keeps an earlier retry job that is still queued or running (a double click sends one email)", async () => {
    const remove = jest.fn();
    mockGetJob.mockResolvedValue({
      isFailed: jest.fn().mockResolvedValue(false),
      remove,
    });

    await enqueueEmailRetry("account-setup", data, "42");

    expect(remove).not.toHaveBeenCalled();
    expect(mockAdd).toHaveBeenCalledTimes(1); // BullMQ ignores it: same id
  });

  it("does not add when it could not clear a failed retry job (the dead letter must stay)", async () => {
    mockGetJob.mockResolvedValue({
      isFailed: jest.fn().mockResolvedValue(true),
      remove: jest.fn().mockRejectedValue(new Error("job is locked")),
    });

    await expect(
      enqueueEmailRetry("account-setup", data, "42"),
    ).rejects.toThrow("job is locked");
    expect(mockAdd).not.toHaveBeenCalled();
  });
});

describe("enqueueCmsAccessEmail", () => {
  const cmsData = {
    to: "olga@acme.test",
    firstName: "Olga",
    registerUrl: "http://cms.test/admin/auth/register?registrationToken=abc",
  };
  const organizerId = "0b7c2d1e-3f4a-4b5c-8d6e-7f8091a2b3c4";

  it("adds a 'cms-access' job with one fixed id per organizer (no duplicates)", async () => {
    await enqueueCmsAccessEmail(cmsData, organizerId);

    expect(mockAdd).toHaveBeenCalledWith("cms-access", cmsData, {
      jobId: `cms-access-${organizerId}`,
    });
  });

  it("uses a job id without ':' (BullMQ rejects it in custom ids)", async () => {
    await enqueueCmsAccessEmail(cmsData, organizerId);

    const [, , options] = mockAdd.mock.calls[0] as [
      string,
      unknown,
      { jobId: string },
    ];
    expect(options.jobId).not.toContain(":");
  });
});

describe("enqueueOrganizerRejectedEmail", () => {
  it("adds an 'organizer-rejected' job with one fixed id per organizer", async () => {
    const rejectedData = {
      to: "olga@acme.test",
      firstName: "Olga",
      organizationName: "Acme Events",
      reason: "Website could not be verified",
      loginUrl: "https://app.test/login",
    };
    const organizerId = "0b7c2d1e-3f4a-4b5c-8d6e-7f8091a2b3c4";

    await enqueueOrganizerRejectedEmail(rejectedData, organizerId);

    expect(mockAdd).toHaveBeenCalledWith("organizer-rejected", rejectedData, {
      jobId: `organizer-rejected-${organizerId}`,
    });
  });
});
