import { createNotificationEmailProcessor } from "../notification-email.processor";
import type { NotificationEmailRow } from "../notification.repository";

// Empty factories: the DB client, Redis, env and Resend are never loaded.
jest.mock("../notification.repository", () => ({ notificationRepository: {} }));
jest.mock("../../../email/server", () => ({
  sendNotificationEmail: jest.fn(),
}));
jest.mock("../../../../config/env", () => ({
  env: { APP_URL: "https://app.test" },
}));

const ID = "7c2e4d31-8b5f-4e2c-9d4b-2f3a4b5c6d01";
const NOW = new Date("2026-12-18T12:00:00Z");

const urgentAnnouncement: NotificationEmailRow = {
  id: ID,
  userId: "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e",
  type: "announcement",
  title: "Doors open early",
  body: "At 8:00.",
  eventId: "8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10",
  sessionId: null,
  registrationId: null,
  paymentId: null,
  refundId: null,
  pollId: null,
  isUrgent: true,
  readAt: null,
  pushSentAt: null,
  emailSentAt: null,
  createdAt: NOW,
  updatedAt: NOW,
  eventSlug: "cloud-native-day",
  recipientEmail: "olga@acme.test",
  recipientFirstName: "Olga",
};

/** `null` = the notification does not exist (the repository answers undefined). */
function setup(row: NotificationEmailRow | null = urgentAnnouncement) {
  const repository = {
    findForEmail: jest.fn().mockResolvedValue(row ?? undefined),
    markEmailSent: jest.fn().mockResolvedValue(true),
  };
  const send = jest.fn().mockResolvedValue(undefined);
  const process = createNotificationEmailProcessor({
    repository,
    send,
    appUrl: "https://app.test/",
    now: () => NOW,
  });
  return { process, repository, send };
}

describe("processNotificationEmail", () => {
  it("sends the email to the recipient with the text, the urgent flag and an absolute link", async () => {
    const { process, send } = setup();

    await expect(process(ID)).resolves.toBe("sent");

    expect(send).toHaveBeenCalledWith(
      {
        to: "olga@acme.test",
        firstName: "Olga",
        title: "Doors open early",
        body: "At 8:00.",
        isUrgent: true,
        action: {
          label: "View event",
          url: "https://app.test/events/cloud-native-day",
        },
      },
      { idempotencyKey: `notification-email/${ID}` },
    );
  });

  it("stamps email_sent_at only after the email was accepted", async () => {
    const { process, repository, send } = setup();
    const order: string[] = [];
    send.mockImplementation(async () => void order.push("send"));
    repository.markEmailSent.mockImplementation(
      async () => void order.push("stamp"),
    );

    await process(ID);

    expect(order).toEqual(["send", "stamp"]);
    expect(repository.markEmailSent).toHaveBeenCalledWith(ID, NOW);
  });

  it("does not stamp when the send fails, and lets the failure through so the job is retried", async () => {
    const { process, repository, send } = setup();
    send.mockRejectedValue(
      new Error("Resend failed (rate_limit_exceeded, HTTP 429)"),
    );

    await expect(process(ID)).rejects.toThrow("Resend failed");

    expect(repository.markEmailSent).not.toHaveBeenCalled();
  });

  it("sends exactly ONE email when the job runs twice: the second run sees the stamp", async () => {
    const { process, repository, send } = setup();

    await process(ID);
    repository.findForEmail.mockResolvedValue({
      ...urgentAnnouncement,
      emailSentAt: NOW,
    });
    await expect(process(ID)).resolves.toBe("already_sent");

    expect(send).toHaveBeenCalledTimes(1);
  });

  it("uses the same idempotency key on every run, so Resend ignores a repeat that got past the stamp", async () => {
    const { process, send } = setup();

    await process(ID);
    await process(ID);

    expect(send.mock.calls[0][1]).toEqual(send.mock.calls[1][1]);
  });

  it("finishes quietly (no email, no error) for a notification that was deleted", async () => {
    const { process, send, repository } = setup(null);

    await expect(process(ID)).resolves.toBe("not_found");

    expect(send).not.toHaveBeenCalled();
    expect(repository.markEmailSent).not.toHaveBeenCalled();
  });

  it.each([
    ["a NON-urgent announcement", { isUrgent: false }],
    ["a type that has no email", { type: "poll_opened" as const }],
    [
      "a type whose email is not built yet",
      { type: "password_changed" as const },
    ],
  ])("never sends %s, even if a job exists for it", async (_, change) => {
    const { process, send } = setup({ ...urgentAnnouncement, ...change });

    await expect(process(ID)).resolves.toBe("not_an_email_type");

    expect(send).not.toHaveBeenCalled();
  });

  it("sends no link when there is nowhere to go (the event was deleted)", async () => {
    const { process, send } = setup({
      ...urgentAnnouncement,
      eventId: null,
      eventSlug: null,
    });

    await process(ID);

    expect(send.mock.calls[0][0].action).toBeUndefined();
  });

  it("sends an announcement with no message as an empty body", async () => {
    const { process, send } = setup({ ...urgentAnnouncement, body: null });

    await process(ID);

    expect(send.mock.calls[0][0].body).toBe("");
  });

  it("turns a database failure into a fixed message: the dead letter shows it to an admin", async () => {
    const { process, repository } = setup();
    repository.findForEmail.mockRejectedValue(
      new Error(
        "Failed query: select ... where id = $1 params: 7c2e4d31 olga@acme.test",
      ),
    );

    const failure = await process(ID).catch((error: Error) => error);

    expect(failure).toEqual(
      new Error("Could not load the notification for its email"),
    );
    expect((failure as Error).message).not.toContain("olga");
  });

  it("says so when the email went out but could not be stamped (the retry is safe: same key)", async () => {
    const { process, repository } = setup();
    repository.markEmailSent.mockRejectedValue(new Error("connection lost"));

    await expect(process(ID)).rejects.toThrow(
      "The email was sent but could not be recorded",
    );
  });
});
