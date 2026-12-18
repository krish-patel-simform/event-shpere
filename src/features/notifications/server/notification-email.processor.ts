import "server-only";
import { env } from "../../../config/env";
import { sendNotificationEmail } from "../../email/server";
import { notificationAction } from "../utils/notification-action";
import { channelsFor } from "../utils/notification-registry";
import {
  notificationRepository,
  type NotificationRepository,
} from "./notification.repository";

export type NotificationEmailProcessorDeps = {
  repository: Pick<NotificationRepository, "findForEmail" | "markEmailSent">;
  send: typeof sendNotificationEmail;
  /** Where the app is, for the link in the email ("https://eventsphere.example"). */
  appUrl: string;
  now?: () => Date;
};

/** What happened to one job: an email was sent, or it was correctly left alone. */
export type NotificationEmailOutcome =
  "sent" | "not_found" | "already_sent" | "not_an_email_type";

/**
 * Sends the email of one notification: the email worker calls this for a `notification-email` job,
 * which holds only the notification id. The address, the name and the text are read from Postgres
 * here, at send time, so none of them sits in Redis, in a log or in a dead letter.
 *
 * Safe to run twice (a job can be delivered twice): an email already stamped is not sent again,
 * and if the first run sent it but could not stamp it, Resend ignores the second send (same
 * idempotency key) and the stamp is written then.
 */
export function createNotificationEmailProcessor(
  deps: NotificationEmailProcessorDeps,
) {
  const now = deps.now ?? (() => new Date());
  const appUrl = deps.appUrl.replace(/\/+$/, "");

  return async function processNotificationEmail(
    notificationId: string,
  ): Promise<NotificationEmailOutcome> {
    // A database failure is turned into a fixed message: this text is stored in the email dead
    // letter and shown to an admin, and a raw database error can repeat what was asked for.
    const row = await deps.repository.findForEmail(notificationId).catch(() => {
      throw new Error("Could not load the notification for its email");
    });

    // Deleted since it was queued (or its account was): nothing to send is not a failure.
    if (!row) return "not_found";
    if (row.emailSentAt) return "already_sent";
    // The matrix decides, not the job: a job for a type that has no email is never sent.
    if (!channelsFor(row.type, { isUrgent: row.isUrgent }).includes("email")) {
      return "not_an_email_type";
    }

    const action = notificationAction({
      type: row.type,
      eventId: row.eventId,
      eventSlug: row.eventSlug,
      paymentId: row.paymentId,
      refundId: row.refundId,
      pollId: row.pollId,
    });

    await deps.send(
      {
        to: row.recipientEmail,
        firstName: row.recipientFirstName,
        title: row.title,
        body: row.body ?? "",
        isUrgent: row.isUrgent,
        // The in-app path made absolute: only a path that starts with "/" is ever produced.
        action: action
          ? { label: action.label, url: `${appUrl}${action.href}` }
          : undefined,
      },
      { idempotencyKey: `notification-email/${notificationId}` },
    );

    await deps.repository.markEmailSent(notificationId, now()).catch(() => {
      throw new Error("The email was sent but could not be recorded");
    });
    return "sent";
  };
}

export const processNotificationEmail = createNotificationEmailProcessor({
  repository: notificationRepository,
  send: sendNotificationEmail,
  appUrl: env.APP_URL,
});
