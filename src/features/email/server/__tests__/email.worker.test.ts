import type { Job } from "bullmq";
import { Worker } from "bullmq";
import { reportFailure } from "../../../../core/http/report-failure";
import { EMAIL_DEAD_LETTER_CLEANUP_INTERVAL_MS } from "../../constants";
import {
  cleanEmailDeadLetters,
  hasNoAttemptsLeft,
  moveToEmailDeadLetter,
} from "../email-dead-letter.queue";
import { sendEmail } from "../email.service";
import {
  processEmailJob,
  startEmailDeadLetterCleanup,
  startEmailWorker,
} from "../email.worker";

// No Redis, no BullMQ internals, no Resend: the worker's own logic is what is under test.
jest.mock("bullmq", () => ({
  Worker: jest.fn().mockImplementation(() => ({ on: jest.fn() })),
}));
jest.mock("../../../../core/redis/redis", () => ({
  queueConnection: { url: "redis://test" },
}));
jest.mock("../email.service", () => ({ sendEmail: jest.fn() }));
// The dead letter queue has its own tests: here only WHEN the worker uses it is checked.
jest.mock("../email-dead-letter.queue", () => ({
  cleanEmailDeadLetters: jest.fn(),
  hasNoAttemptsLeft: jest.fn(),
  moveToEmailDeadLetter: jest.fn(),
}));
jest.mock("../../../../core/http/report-failure", () => ({
  reportFailure: jest.fn(),
}));

const send = jest.mocked(sendEmail);

const jobData = {
  to: "olga@acme.test",
  firstName: "Olga",
  passwordSetupUrl: "https://app.test/set-password?token=abc",
  loginUrl: "https://app.test/login",
  expiresInHours: 24,
};

function fakeJob(name: string, data: unknown, id = "42") {
  return { name, id, data } as unknown as Job;
}

beforeEach(() => jest.clearAllMocks());

describe("processEmailJob", () => {
  it("sends an account-setup job to its address with the rendered email", async () => {
    await processEmailJob(fakeJob("account-setup", jobData));

    expect(send).toHaveBeenCalledTimes(1);
    const [email] = send.mock.calls[0];
    expect(email.to).toBe("olga@acme.test");
    expect(email.html).toContain(jobData.passwordSetupUrl);
  });

  it("uses job name + id as the idempotency key, so a retry never sends a duplicate", async () => {
    await processEmailJob(fakeJob("account-setup", jobData, "42"));

    expect(send.mock.calls[0][1]).toEqual({
      idempotencyKey: "account-setup/42",
    });
  });

  it("gives a manual retry (job 'retry-42') the SAME key as the first attempt (job '42'), so a send that was delivered but timed out is not delivered twice", async () => {
    await processEmailJob(fakeJob("account-setup", jobData, "42"));
    await processEmailJob(fakeJob("account-setup", jobData, "retry-42"));

    expect(send.mock.calls[1][1]).toEqual(send.mock.calls[0][1]);
    expect(send.mock.calls[1][1]).toEqual({
      idempotencyKey: "account-setup/42",
    });
  });

  it.each([
    ["cms-access", "cms-access-1"],
    ["organizer-rejected", "organizer-rejected-1"],
  ])("takes the retry prefix off for '%s' too", async (name, id) => {
    const data =
      name === "cms-access"
        ? {
            to: "olga@acme.test",
            firstName: "Olga",
            registerUrl:
              "http://cms.test/admin/auth/register?registrationToken=abc",
          }
        : {
            to: "olga@acme.test",
            firstName: "Olga",
            organizationName: "Acme Events",
            reason: "Website could not be verified",
            loginUrl: "https://app.test/login",
          };

    await processEmailJob(fakeJob(name, data, `retry-${id}`));

    expect(send.mock.calls[0][1]).toEqual({ idempotencyKey: `${name}/${id}` });
  });

  it("only takes off a PREFIX: 'retry-' inside an id is kept", async () => {
    await processEmailJob(fakeJob("account-setup", jobData, "x-retry-42"));

    expect(send.mock.calls[0][1]).toEqual({
      idempotencyKey: "account-setup/x-retry-42",
    });
  });

  it("throws for an unknown job name, so BullMQ marks it failed", async () => {
    await expect(
      processEmailJob(fakeJob("newsletter", jobData)),
    ).rejects.toThrow("Unknown email job: newsletter");
    expect(send).not.toHaveBeenCalled();
  });

  it("re-validates the job data: a bad job sends nothing", async () => {
    await expect(
      processEmailJob(
        fakeJob("account-setup", { ...jobData, to: "not-an-email" }),
      ),
    ).rejects.toThrow();
    expect(send).not.toHaveBeenCalled();
  });

  it("lets a sending failure through, so BullMQ retries the job", async () => {
    send.mockRejectedValueOnce(new Error("Resend is down"));

    await expect(
      processEmailJob(fakeJob("account-setup", jobData)),
    ).rejects.toThrow("Resend is down");
  });
});

describe("processEmailJob: cms-access", () => {
  const cmsData = {
    to: "olga@acme.test",
    firstName: "Olga",
    registerUrl: "http://cms.test/admin/auth/register?registrationToken=abc",
  };

  it("sends the content-access email with the Strapi register link", async () => {
    await processEmailJob(fakeJob("cms-access", cmsData, "cms-access-1"));

    const [email, options] = send.mock.calls[0];
    expect(email.to).toBe("olga@acme.test");
    expect(email.html).toContain(cmsData.registerUrl);
    expect(options).toEqual({ idempotencyKey: "cms-access/cms-access-1" });
  });

  it("rejects a non-URL register link: a bad job sends nothing", async () => {
    await expect(
      processEmailJob(
        fakeJob("cms-access", { ...cmsData, registerUrl: "not a url" }),
      ),
    ).rejects.toThrow();
    expect(send).not.toHaveBeenCalled();
  });
});

describe("processEmailJob: organizer-rejected", () => {
  const rejectedData = {
    to: "olga@acme.test",
    firstName: "Olga",
    organizationName: "Acme Events",
    reason: "Website could not be verified",
    loginUrl: "https://app.test/login",
  };

  it("sends the rejection email with the reason", async () => {
    await processEmailJob(
      fakeJob("organizer-rejected", rejectedData, "organizer-rejected-1"),
    );

    const [email, options] = send.mock.calls[0];
    expect(email.to).toBe("olga@acme.test");
    expect(email.html).toContain(rejectedData.reason);
    expect(options).toEqual({
      idempotencyKey: "organizer-rejected/organizer-rejected-1",
    });
  });

  it("a job without a reason sends nothing", async () => {
    await expect(
      processEmailJob(
        fakeJob("organizer-rejected", { ...rejectedData, reason: "" }),
      ),
    ).rejects.toThrow();
    expect(send).not.toHaveBeenCalled();
  });
});

const NOTIFICATION_ID = "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d01";

describe("processEmailJob: notification-email", () => {
  it("hands the notification id to the notifications handler and sends nothing itself", async () => {
    const notificationEmail = jest.fn().mockResolvedValue(undefined);

    await processEmailJob(
      fakeJob("notification-email", { notificationId: NOTIFICATION_ID }),
      { notificationEmail },
    );

    expect(notificationEmail).toHaveBeenCalledWith(NOTIFICATION_ID);
    expect(send).not.toHaveBeenCalled();
  });

  it("lets a failure of the handler through, so BullMQ retries the job", async () => {
    const notificationEmail = jest
      .fn()
      .mockRejectedValue(
        new Error("Resend failed (rate_limit_exceeded, HTTP 429)"),
      );

    await expect(
      processEmailJob(
        fakeJob("notification-email", { notificationId: NOTIFICATION_ID }),
        { notificationEmail },
      ),
    ).rejects.toThrow("Resend failed");
  });

  it("refuses a job that holds anything besides the notification id (no address, no text)", async () => {
    const notificationEmail = jest.fn();

    await expect(
      processEmailJob(
        fakeJob("notification-email", {
          notificationId: NOTIFICATION_ID,
          to: "olga@acme.test",
        }),
        { notificationEmail },
      ),
    ).rejects.toThrow();

    expect(notificationEmail).not.toHaveBeenCalled();
  });

  it("refuses an id that is not a uuid", async () => {
    await expect(
      processEmailJob(
        fakeJob("notification-email", { notificationId: "nope" }),
        {
          notificationEmail: jest.fn(),
        },
      ),
    ).rejects.toThrow();
  });

  it("fails (so the job ends in the dead letter queue) when no handler was given", async () => {
    await expect(
      processEmailJob(
        fakeJob("notification-email", { notificationId: NOTIFICATION_ID }),
      ),
    ).rejects.toThrow("No handler");
  });
});

describe("startEmailWorker", () => {
  it("listens on the email queue with the shared connection and a concurrency of 5", () => {
    startEmailWorker();

    expect(Worker).toHaveBeenCalledWith("email", expect.any(Function), {
      connection: { url: "redis://test" },
      concurrency: 5,
    });
  });

  it("hands the handlers it was given to every job it processes", async () => {
    const notificationEmail = jest.fn().mockResolvedValue(undefined);
    startEmailWorker({ notificationEmail });
    const processor = jest.mocked(Worker).mock.calls[0][1] as (
      job: Job,
    ) => Promise<void>;

    await processor(
      fakeJob("notification-email", { notificationId: NOTIFICATION_ID }),
    );

    expect(notificationEmail).toHaveBeenCalledWith(NOTIFICATION_ID);
  });

  it("logs a failure with the job name and message, never the job data", () => {
    const error = jest
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const worker = startEmailWorker();
    const onFailed = jest
      .mocked(worker.on)
      .mock.calls.find(([event]) => event === "failed")?.[1];

    (onFailed as (job: unknown, error: Error) => void)(
      { name: "account-setup", id: "42", attemptsMade: 1, data: jobData },
      new Error("Resend is down"),
    );

    const logged = JSON.stringify(error.mock.calls);
    expect(logged).toContain("account-setup");
    expect(logged).toContain("Resend is down");
    expect(logged).not.toContain(jobData.passwordSetupUrl);
    error.mockRestore();
  });
});

describe("startEmailWorker: a job that failed", () => {
  const job = {
    name: "account-setup",
    id: "42",
    attemptsMade: 3,
    data: jobData,
  };

  function failedHandler() {
    const worker = startEmailWorker();
    const onFailed = jest
      .mocked(worker.on)
      .mock.calls.find(([event]) => event === "failed")?.[1];
    return onFailed as (job: unknown, error: Error) => void;
  }

  it("moves it to the dead letter queue when it has no attempts left, and reports it", () => {
    jest.mocked(hasNoAttemptsLeft).mockReturnValueOnce(true);
    jest.mocked(moveToEmailDeadLetter).mockResolvedValue(undefined);
    const error = new Error("Resend failed (rate_limit_exceeded, HTTP 429)");

    failedHandler()(job, error);

    expect(moveToEmailDeadLetter).toHaveBeenCalledWith(job, error);
    expect(reportFailure).toHaveBeenCalledTimes(1);
    // Where is reported with the name and id only, never the job data.
    const [where] = jest.mocked(reportFailure).mock.calls[0];
    expect(where).toContain("account-setup");
    expect(where).toContain("42");
    expect(where).not.toContain(jobData.passwordSetupUrl);
  });

  it("does not use the dead letter queue while BullMQ will still retry it", () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    jest.mocked(hasNoAttemptsLeft).mockReturnValueOnce(false);

    failedHandler()({ ...job, attemptsMade: 1 }, new Error("Resend is down"));

    expect(moveToEmailDeadLetter).not.toHaveBeenCalled();
    expect(reportFailure).not.toHaveBeenCalled();
    jest.mocked(console.error).mockRestore();
  });

  it("reports it when the move to the dead letter queue fails, without crashing the worker", async () => {
    jest.mocked(hasNoAttemptsLeft).mockReturnValueOnce(true);
    jest
      .mocked(moveToEmailDeadLetter)
      .mockRejectedValueOnce(new Error("Redis down"));

    failedHandler()(job, new Error("Resend is down"));
    await new Promise(process.nextTick);

    // Once for the failed email, once for the move that failed.
    expect(reportFailure).toHaveBeenCalledTimes(2);
    expect(jest.mocked(reportFailure).mock.calls[1][0]).toContain(
      "could not be moved",
    );
  });
});

describe("startEmailDeadLetterCleanup", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.mocked(cleanEmailDeadLetters).mockResolvedValue([]);
  });
  afterEach(() => jest.useRealTimers());

  it("cleans once at start and then every hour", () => {
    const stop = startEmailDeadLetterCleanup();
    expect(cleanEmailDeadLetters).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(EMAIL_DEAD_LETTER_CLEANUP_INTERVAL_MS);
    expect(cleanEmailDeadLetters).toHaveBeenCalledTimes(2);

    jest.advanceTimersByTime(EMAIL_DEAD_LETTER_CLEANUP_INTERVAL_MS);
    expect(cleanEmailDeadLetters).toHaveBeenCalledTimes(3);
    stop();
  });

  it("stops cleaning when the returned function is called", () => {
    const stop = startEmailDeadLetterCleanup();
    stop();

    jest.advanceTimersByTime(EMAIL_DEAD_LETTER_CLEANUP_INTERVAL_MS * 3);

    expect(cleanEmailDeadLetters).toHaveBeenCalledTimes(1);
  });

  it("reports a failed cleanup and keeps running", async () => {
    jest
      .mocked(cleanEmailDeadLetters)
      .mockRejectedValueOnce(new Error("Redis down"));

    const stop = startEmailDeadLetterCleanup();
    await Promise.resolve();
    await Promise.resolve();

    expect(reportFailure).toHaveBeenCalledWith(
      "[email] dead letter cleanup failed:",
      expect.any(Error),
    );
    jest.advanceTimersByTime(EMAIL_DEAD_LETTER_CLEANUP_INTERVAL_MS);
    expect(cleanEmailDeadLetters).toHaveBeenCalledTimes(2);
    stop();
  });
});
